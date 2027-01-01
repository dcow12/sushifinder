"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoJSONSource, Map as MapLibre, MapGeoJSONFeature } from "maplibre-gl";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatPriceShort } from "@/lib/format";
import type { PlacePoint } from "@/lib/places";
import { useScheme } from "@/lib/theme";

/** Free vector tiles, no key. The attribution they ask for comes with the style. */
const STYLES = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};
const REGION: [number, number, number, number] = [-83.7, 36.5, -75.0, 39.75];
const FONT = ["Noto Sans Bold"];
const PATIENCE_MS = 15_000;

type Box = [south: number, north: number, west: number, east: number];

const toData = (points: PlacePoint[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: points.map((point) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [point.lng, point.lat] },
    properties: {
      id: point.id,
      kind: point.kind,
      price: point.perPiece == null ? "" : formatPriceShort(point.perPiece),
    },
  })),
});

const split = (points: PlacePoint[]) => [points.filter((p) => p.kind !== "unread"), points.filter((p) => p.kind === "unread")];

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim();

const LAYERS = ["unread-clusters", "unread", "answer-clusters", "answers"];

/** The markers. Drawn again after every change of style, which drops them. */
function draw(map: MapLibre, points: PlacePoint[]) {
  if (map.getSource("answers")) return;
  const [red, pale, ink, paper, muted] = ["akami", "chutoro", "map-ink", "map-paper", "muted"].map(token);
  const [answers, unread] = split(points);
  // Places without a menu lie underneath, so an answer is never hidden in a crowd of maybes.
  for (const [name, some] of [
    ["unread", unread],
    ["answers", answers],
  ] as const) {
    const strong = name === "answers";
    const group = strong ? "answer" : "unread";
    map.addSource(name, { type: "geojson", data: toData(some), cluster: true, clusterRadius: strong ? 38 : 52, clusterMaxZoom: 13 });
    map.addLayer({
      id: `${group}-clusters`,
      type: "circle",
      source: name,
      filter: ["has", "point_count"],
      paint: {
        "circle-color": strong ? red : paper,
        "circle-opacity": strong ? 1 : 0.8,
        "circle-stroke-color": strong ? paper : muted,
        "circle-stroke-width": strong ? 2 : 1,
        "circle-radius": strong ? ["step", ["get", "point_count"], 16, 10, 20, 50, 25] : ["step", ["get", "point_count"], 10, 20, 13, 100, 17],
      },
    });
    map.addLayer({
      id: `${group}-count`,
      type: "symbol",
      source: name,
      filter: ["has", "point_count"],
      layout: { "text-field": ["to-string", ["get", "point_count"]], "text-font": FONT, "text-size": strong ? 14 : 11, "text-allow-overlap": true },
      paint: { "text-color": strong ? paper : muted },
    });
    map.addLayer({
      id: name,
      type: "circle",
      source: name,
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": strong ? ["match", ["get", "kind"], "related", pale, red] : paper,
        "circle-stroke-color": strong ? paper : muted,
        "circle-stroke-width": strong ? 2 : 1.25,
        "circle-radius": strong ? 9 : 4.5,
      },
    });
    map.addLayer({
      id: `chosen-${name}`,
      type: "circle",
      source: name,
      filter: ["==", ["get", "id"], ""],
      paint: { "circle-color": "transparent", "circle-stroke-color": ink, "circle-stroke-width": 3, "circle-radius": 13 },
    });
  }
  map.addLayer({
    id: "prices",
    type: "symbol",
    source: "answers",
    filter: ["all", ["!", ["has", "point_count"]], ["!=", ["get", "price"], ""]],
    layout: { "text-field": ["get", "price"], "text-font": FONT, "text-size": 13, "text-offset": [0, 1], "text-anchor": "top", "text-optional": true },
    paint: { "text-color": ink, "text-halo-color": paper, "text-halo-width": 2 },
  });
}

export function PlaceMap({
  points,
  chosen,
  boxed,
  className,
  onChoose,
  onArea,
  preview,
}: {
  points: PlacePoint[];
  chosen: string | null;
  /** The search is already limited to a part of the map, so the view stays put. */
  boxed: boolean;
  className?: string;
  onChoose: (id: string | null) => void;
  onArea: (box: Box) => void;
  /** What to show about the chosen place. */
  preview?: React.ReactNode;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [moved, setMoved] = useState(false);
  const scheme = useScheme();
  // The map outlives many renders, so its handlers read the latest values from here.
  const latest = useRef({ points, onChoose, scheme });
  useEffect(() => {
    latest.current = { points, onChoose, scheme };
  });

  useEffect(() => {
    let gone = false;
    let made: MapLibre | null = null;
    void (async () => {
      try {
        const { Map, NavigationControl, setWorkerUrl } = await import("maplibre-gl");
        if (gone || !holder.current) return;
        setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
        made = new Map({
          container: holder.current,
          style: STYLES[latest.current.scheme],
          bounds: REGION,
          fitBoundsOptions: { padding: 24 },
          attributionControl: { compact: true },
          cooperativeGestures: false,
          dragRotate: false,
          pitchWithRotate: false,
          minZoom: 5,
        });
        map.current = made;
        made.touchZoomRotate.disableRotation();
        made.addControl(new NavigationControl({ showCompass: false }), "top-right");
        const current = made;
        current.on("style.load", () => draw(current, latest.current.points));
        // A missing tile is no reason to give up. A map that never finishes is.
        const patience = setTimeout(() => setState((was) => (was === "loading" ? "failed" : was)), PATIENCE_MS);
        current.once("load", () => {
          clearTimeout(patience);
          setState("ready");
        });
        current.once("remove", () => clearTimeout(patience));
        current.on("moveend", (event) => {
          if (event.originalEvent) setMoved(true);
        });
        current.on("click", async (event) => {
          const { x, y } = event.point;
          const [hit] = current.queryRenderedFeatures(
            [
              [x - 10, y - 10],
              [x + 10, y + 10],
            ],
            { layers: LAYERS },
          ) as MapGeoJSONFeature[];
          if (!hit?.properties.cluster_id) return latest.current.onChoose(hit ? String(hit.properties.id) : null);
          const source = current.getSource(hit.source) as GeoJSONSource;
          const zoom = await source.getClusterExpansionZoom(hit.properties.cluster_id);
          const center = (hit.geometry as GeoJSON.Point).coordinates as [number, number];
          // Fitting the results already skips its glide for reduced motion, and opening a cluster does too.
          const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
          current.easeTo({ center, zoom: zoom + 0.3, duration: calm ? 0 : undefined }, { originalEvent: event.originalEvent });
        });
        for (const layer of LAYERS) {
          current.on("mouseenter", layer, () => (current.getCanvas().style.cursor = "pointer"));
          current.on("mouseleave", layer, () => (current.getCanvas().style.cursor = ""));
        }
      } catch {
        // No WebGL, or the script did not arrive.
        if (!gone) setState("failed");
      }
    })();
    return () => {
      gone = true;
      made?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    if (map.current && state === "ready") map.current.setStyle(STYLES[scheme], { diff: false });
    // The first style is set when the map is made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheme]);

  useEffect(() => {
    if (state !== "ready" || !map.current) return;
    split(points).forEach((some, index) => {
      (map.current!.getSource(index ? "unread" : "answers") as GeoJSONSource | undefined)?.setData(toData(some));
    });
    if (boxed || points.length === 0) return;
    // Answers decide the view. Places without a menu only do when nothing answers.
    const shown = points.some((p) => p.kind !== "unread") ? points.filter((p) => p.kind !== "unread") : points;
    const lngs = shown.map((p) => p.lng);
    const lats = shown.map((p) => p.lat);
    map.current.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: 56, maxZoom: 14, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 500 },
    );
  }, [points, boxed, state]);

  useEffect(() => {
    if (state !== "ready") return;
    for (const layer of ["chosen-answers", "chosen-unread"])
      if (map.current?.getLayer(layer)) map.current.setFilter(layer, ["==", ["get", "id"], chosen ?? ""]);
  }, [chosen, state]);

  return (
    <div className={`place-map relative overflow-hidden rounded-md border border-line bg-blush ${className ?? ""}`}>
      <div ref={holder} role="region" aria-label="Map of the results. The list has the same places." className="size-full" />
      {state !== "ready" && (
        <p className="absolute inset-0 grid place-items-center p-8 text-center text-lg font-light" role="status">
          {state === "loading" ? "Loading the map" : "The map did not load. The list has the same places."}
        </p>
      )}
      {state === "ready" && moved && (
        <button
          type="button"
          className="btn absolute left-1/2 top-3 min-h-11 -translate-x-1/2 px-5"
          onClick={() => {
            const bounds = map.current!.getBounds();
            setMoved(false);
            onArea([bounds.getSouth(), bounds.getNorth(), bounds.getWest(), bounds.getEast()]);
          }}
        >
          Search this area
        </button>
      )}
      {preview && <div className="absolute inset-x-3 bottom-9 z-10 mx-auto max-w-md rounded-md bg-shari p-4 text-soy">{preview}</div>}
    </div>
  );
}

/** What a tapped marker says before the restaurant's page is opened. */
export function PointPreview({ point, onClose: close, children }: { point: PlacePoint; onClose: () => void; children?: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  // Closing with focus inside would drop it to the top of the page, so it goes to the place's row in the list.
  const onClose = () => {
    if (box.current?.contains(document.activeElement)) document.getElementById(`place-${point.id}`)?.focus({ preventScroll: true });
    close();
  };
  return (
    // Escape closes it from the link or the button inside, as it would any note that pops up over a map.
    <div
      ref={box}
      className="flex items-start justify-between gap-3"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className="min-w-0">
        <Link href={`/places/${point.id}`} className="link font-semibold wrap-anywhere">
          {point.name}
        </Link>
        <div className="mt-1 text-sm text-muted">{children}</div>
      </div>
      <button type="button" aria-label={`Close the note about ${point.name}`} className="-mr-2 -mt-2 grid size-11 shrink-0 place-items-center rounded text-2xl leading-none hover:bg-blush" onClick={onClose}>
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
