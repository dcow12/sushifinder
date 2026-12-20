from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, Response, UploadFile
from pydantic import Field, StringConstraints, model_validator

from .. import imports
from ..reader import Draft
from ..reader.photo import UnreadableImage, prepare
from ..schemas import Model, Restaurant, Style
from ..services import Services, ServicesDep
from ..store.base import StoredImport
from .visitor import VisitorDep

router = APIRouter(prefix="/imports", tags=["menu reader"])

MAX_UPLOAD = 10_000_000
MAX_IMPORTS = 20

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class Started(Model):
    id: str
    job_id: str


class PageIn(Model):
    url: str = Field(min_length=4, max_length=2000)


class TextIn(Model):
    text: str = Field(min_length=3, max_length=40_000)


class SampleIn(Model):
    sample: Literal["photo", "board", "page"]


class ImportSummary(Model):
    id: str
    kind: Literal["photo", "page", "text"]
    label: str
    url: str | None
    created_at: str
    #: Set once the menu was reviewed and saved.
    restaurant: Restaurant | None
    lines: int
    packages: int


class ImportDetail(ImportSummary):
    draft: Draft | None


class ReviewedItem(Model):
    #: The draft line this came from, or null for one added by hand.
    draft_id: str | None = None
    name: Text
    cut: str
    style: Style
    price: float = Field(gt=0, le=1000)
    pieces: int = Field(gt=0, le=50)
    preparation: Annotated[str, StringConstraints(max_length=40)] | None = None
    ingredients: list[Annotated[str, StringConstraints(max_length=40)]] = Field(
        default_factory=list, max_length=20
    )
    seasonal: bool = False


class ReviewedInclusion(Model):
    cut: str
    limit: int | None = Field(default=None, ge=1, le=50)


class ReviewedTier(Model):
    #: The package in the draft. Its menu text and house rules come from there.
    draft_id: str
    name: Text
    price: float = Field(gt=0, le=1000)
    minutes: int | None = Field(default=None, ge=1, le=600)
    includes: list[ReviewedInclusion] = Field(min_length=1, max_length=60)
    excludes: list[str] = Field(default_factory=list, max_length=60)


class SaveIn(Model):
    name: Text
    distance_mi: float = Field(ge=0, le=100)
    items: list[ReviewedItem] = Field(default_factory=list, max_length=150)
    tiers: list[ReviewedTier] = Field(default_factory=list, max_length=12)

    @model_validator(mode="after")
    def _something(self) -> SaveIn:
        if not self.items and not self.tiers:
            raise ValueError("Keep at least one line or package.")
        return self


class Saved(Model):
    restaurant: Restaurant
    lines: int
    packages: int
    #: The check of saved alerts against the new lines.
    job_id: str | None


def _start(
    services: Services, visitor: str, kind: str, label: str, url: str | None, content: bytes | None
) -> Started:
    long_ago = datetime.now(UTC) - timedelta(hours=1)
    kept = []
    for earlier in services.store.imports(visitor):
        if earlier.draft is None and datetime.fromisoformat(earlier.created_at) < long_ago:
            # The service stopped while reading it.
            services.store.delete_import(earlier.id)
        else:
            kept.append(earlier)
    if len(kept) >= MAX_IMPORTS:
        raise HTTPException(409, f"You can keep up to {MAX_IMPORTS} menus. Remove one first.")
    import_id = services.store.add_import(visitor, kind, label, url, content)
    job_id = services.jobs.submit(services, "read_menu", {"import_id": import_id})
    return Started(id=import_id, job_id=job_id)


def _mine(services: Services, visitor: str, import_id: str) -> StoredImport:
    found = services.store.find_import(import_id, visitor)
    if not found:
        raise HTTPException(404, "This menu is not in your imports.")
    return found


def _detail(services: Services, found: StoredImport) -> ImportDetail:
    origin = services.store.origin()
    nearby = services.store.restaurants_near(origin.lat, origin.lng, None, found.visitor)
    saved = next((r for r in nearby if r.id == found.restaurant_id), None)
    return ImportDetail(
        id=found.id,
        kind=found.kind,
        label=found.label,
        url=found.url,
        created_at=found.created_at,
        restaurant=saved,
        lines=len(services.store.items(restaurant_ids=[saved.id])) if saved else 0,
        packages=len(services.store.tiers([saved.id])) if saved else 0,
        draft=Draft.model_validate(found.draft) if found.draft else None,
    )


@router.post("/photo", status_code=202)
def read_photo(services: ServicesDep, visitor: VisitorDep, file: UploadFile) -> Started:
    """Upload a JPEG, PNG or WebP photo of a menu. It is read on this server."""
    data = file.file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "This photo is larger than 10 MB.")
    try:
        image = prepare(data)
    except UnreadableImage as error:
        raise HTTPException(422, str(error)) from error
    return _start(services, visitor, "photo", imports.label_for_upload(file.filename), None, image)


@router.post("/page", status_code=202)
def read_page(services: ServicesDep, visitor: VisitorDep, body: PageIn) -> Started:
    """Read one public web page. Obeys robots.txt and refuses internal addresses."""
    url = body.url.strip()
    if "://" not in url:
        url = f"https://{url}"
    host = urlsplit(url).hostname or "Web page"
    return _start(services, visitor, "page", host, url, None)


@router.post("/text", status_code=202)
def read_text(services: ServicesDep, visitor: VisitorDep, body: TextIn) -> Started:
    return _start(services, visitor, "text", "Pasted text", None, body.text.encode())


@router.post("/sample", status_code=202)
def read_sample(services: ServicesDep, visitor: VisitorDep, body: SampleIn) -> Started:
    """Menus made for trying this out. They go through the same reader."""
    folder = services.settings.data_dir / "sample-sources"
    if body.sample == "page":
        html = (folder / "menu-page.html").read_bytes()
        return _start(services, visitor, "page", "Sample web page", None, html)
    name = "menu-photo.jpg" if body.sample == "photo" else "menu-board.jpg"
    return _start(services, visitor, "photo", "Sample photo", None, (folder / name).read_bytes())


@router.get("")
def list_imports(services: ServicesDep, visitor: VisitorDep) -> list[ImportSummary]:
    return [
        ImportSummary.model_validate(_detail(services, i).model_dump(exclude={"draft"}))
        for i in services.store.imports(visitor)
        if i.draft
    ]


@router.get("/{import_id}")
def get_import(services: ServicesDep, visitor: VisitorDep, import_id: str) -> ImportDetail:
    return _detail(services, _mine(services, visitor, import_id))


@router.get("/{import_id}/image", response_class=Response)
def get_image(services: ServicesDep, visitor: VisitorDep, import_id: str) -> Response:
    found = _mine(services, visitor, import_id)
    content = services.store.import_content(import_id) if found.kind == "photo" else None
    if not content:
        raise HTTPException(404, "This import has no photo.")
    # Not kept by the browser, because reading a photo can turn it upright.
    headers = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}
    return Response(content, media_type="image/jpeg", headers=headers)


@router.post("/{import_id}/save")
def save_import(services: ServicesDep, visitor: VisitorDep, import_id: str, body: SaveIn) -> Saved:
    """Save the reviewed lines. Saving again replaces the earlier version."""
    found = _mine(services, visitor, import_id)
    if found.draft is None:
        raise HTTPException(409, "This menu has not been read yet.")
    covered = {c for t in body.tiers for c in [*(i.cut for i in t.includes), *t.excludes]}
    unknown = ({i.cut for i in body.items} | covered) - set(services.ontology.by_id)
    if unknown:
        raise HTTPException(422, "Every line needs a cut from the craving map.")
    items = imports.reviewed_items(found, [i.model_dump() for i in body.items])
    try:
        tiers = imports.reviewed_tiers(found, [t.model_dump() for t in body.tiers])
    except KeyError as error:
        raise HTTPException(422, "This package is not on the menu that was read.") from error
    restaurant, job_id = imports.save(services, found, body.name, body.distance_mi, items, tiers)
    return Saved(restaurant=restaurant, lines=len(items), packages=len(tiers), job_id=job_id)


@router.delete("/{import_id}", status_code=204)
def delete_import(services: ServicesDep, visitor: VisitorDep, import_id: str) -> None:
    """Remove the import, its photo and the menu saved from it."""
    found = _mine(services, visitor, import_id)
    if found.restaurant_id:
        services.store.remove_restaurant(found.restaurant_id)
    services.store.delete_import(import_id)
