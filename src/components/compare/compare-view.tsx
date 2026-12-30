"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { OrderingLine } from "@/components/places/ordering";
import { ApiError } from "@/lib/api";
import { getCut } from "@/lib/catalog";
import { best, cheapest, sharedCuts } from "@/lib/compare";
import { formatDate, formatPrice, formatPriceShort, isStale, plural } from "@/lib/format";
import { easternNow, openNow, readableHours, todaysLines } from "@/lib/hours";
import { MOST_COMPARED, toggleKept, useKept } from "@/lib/kept";
import { countDishes, formatPhone, linePrice, MENU_GAPS, townOf, type PlacePage } from "@/lib/places";
import { toast } from "@/lib/toast";
import type { CutId } from "@/lib/types";
import { useMinute } from "@/lib/use-minute";
import { useToday } from "@/lib/use-today";
import { visitorApi } from "@/lib/visitor";

export function CompareView() {
  const params = useSearchParams();
  const kept = useKept();
  const given = (params.get("ids") ?? "").split(",").filter(Boolean);
  // Without a choice in the address the first few kept places are compared.
  const ids = (params.has("ids") ? given : kept.map((k) => k.id)).slice(0, MOST_COMPARED);
  const key = ids.join(",");
  const [answer, setAnswer] = useState<{ key: string; pages: PlacePage[]; offline: boolean } | null>(null);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    void Promise.allSettled(key.split(",").map((id) => visitorApi<PlacePage>(`/places/${encodeURIComponent(id)}`, "GET", undefined, controller.signal))).then((found) => {
      if (controller.signal.aborted) return;
      setAnswer({
        key,
        pages: found.flatMap((f) => (f.status === "fulfilled" ? [f.value] : [])),
        offline: found.some((f) => f.status === "rejected" && f.reason instanceof ApiError && f.reason.offline),
      });
    });
    return () => controller.abort();
  }, [key]);

  const choose = (next: string[]) => window.history.replaceState(null, "", `/compare?ids=${next.map(encodeURIComponent).join(",")}`);
  const pages = key && answer?.key === key ? answer.pages : [];
  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <h1 className="display max-w-[12ch] text-page">Side by side</h1>
      {kept.length > 0 ? (
        <section aria-labelledby="kept" className="mt-10">
          <h2 id="kept" className="text-xl font-light">
            Your list
          </h2>
          <p className="mt-1 text-muted">Pick up to {MOST_COMPARED}. The list is kept in this browser only.</p>
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
            {kept.map((place) => {
              const on = ids.includes(place.id);
              const full = !on && ids.length >= MOST_COMPARED;
              return (
                <li key={place.id} className="flex">
                  {/* Not disabled when the table is full: a disabled button would drop out of the tab order and say nothing. */}
                  <button
                    type="button"
                    className={`chip min-h-11 rounded-r-none ${full ? "opacity-60" : ""}`}
                    data-on={on}
                    aria-pressed={on}
                    onClick={() =>
                      full
                        ? toast(`Up to ${MOST_COMPARED} fit side by side. Take one off to add ${place.name}.`)
                        : choose(on ? ids.filter((id) => id !== place.id) : [...ids, place.id])
                    }
                  >
                    {place.name}
                  </button>
                  <button
                    type="button"
                    className="chip -ml-px min-h-11 rounded-l-none"
                    aria-label={`Remove ${place.name} from your list`}
                    onClick={() => {
                      if (on && params.has("ids")) choose(ids.filter((id) => id !== place.id));
                      toggleKept(place);
                    }}
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        ids.length === 0 && (
          <div className="mt-8">
            <p className="quiet max-w-[40ch] text-lead!">Keep a few restaurants from the search, and their menus, prices and hours line up here.</p>
            <Link href="/search" className="btn mt-8">
              Search restaurants
            </Link>
          </div>
        )
      )}
      {key && (
        <div className="mt-14">
          {pages.length > 0 ? (
            <Table pages={pages} />
          ) : (
            <p role="status" className="text-lg font-light">
              {answer?.key !== key ? "Laying them out" : answer.offline ? "The service is not running, so these cannot be compared right now." : "These restaurants are not on the list anymore."}
            </p>
          )}
        </div>
      )}
      {ids.length === 1 && pages.length === 1 && <p className="mt-6 text-muted">Add another one to compare.</p>}
      {/* The list lives in this browser, so a link with the places in it is the way to show someone else. */}
      {pages.length > 1 && (
        <button
          type="button"
          className="chip mt-8"
          onClick={async () => {
            const link = `${location.origin}/compare?ids=${pages.map(({ place }) => encodeURIComponent(place.id)).join(",")}`;
            try {
              await navigator.clipboard.writeText(link);
              toast("Link copied. It opens these places side by side.");
            } catch {
              toast(`Copying is blocked here. The link is ${link}`);
            }
          }}
        >
          Copy link to this comparison
        </button>
      )}
    </div>
  );
}

function Table({ pages }: { pages: PlacePage[] }) {
  const today = useToday();
  const now = useMinute();
  const cuts = sharedCuts(pages);
  // Keyboard users need a tab stop to scroll a wide table sideways, but only when it is wider than the screen.
  const frame = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const measure = () => setScrolls(node.scrollWidth > node.clientWidth + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    return () => observer.disconnect();
  }, []);
  const row = (label: string, cell: (page: PlacePage, index: number) => React.ReactNode) => (
    <tr key={label} className="border-b border-line align-top">
      <th scope="row" className="sticky left-0 z-10 bg-otoro py-3 pr-4 text-left font-normal text-muted">
        {label}
      </th>
      {pages.map((page, index) => (
        <td key={page.place.id} className="px-3 py-3 wrap-anywhere">
          {cell(page, index)}
        </td>
      ))}
    </tr>
  );
  return (
    <div
      ref={frame}
      className="-mx-[var(--gutter)] overflow-x-auto px-[var(--gutter)] focus-visible:outline-2"
      role="region"
      aria-label="Comparison"
      tabIndex={scrolls ? 0 : undefined}
    >
      <table className="w-full table-fixed border-collapse" style={{ minWidth: `${7 + pages.length * 10}rem` }}>
        {/* Screen readers announce a table by its caption when they enter it, so it says what is compared. */}
        <caption className="sr-only">{pages.map(({ place }) => place.name).join(", ")}, side by side</caption>
        <colgroup>
          <col className="w-28 sm:w-44" />
        </colgroup>
        <thead>
          <tr className="border-b border-soy align-bottom">
            <td className="sticky left-0 z-10 bg-otoro" />
            {pages.map(({ place }) => (
              <th key={place.id} scope="col" className="px-3 pb-3 text-left font-normal">
                <Link href={`/places/${place.id}`} className="display sweep inline-block text-2xl leading-none wrap-anywhere">
                  {place.name}
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {row("Where", ({ place }) => townOf(place))}
          {row("Ordering", ({ place }) => <OrderingLine formats={place.formats} />)}
          {row(
            "All you can eat",
            ({ menu }) => (menu.packages?.length ? <span className="font-medium text-glaze">{formatPriceShort(Math.min(...menu.packages.map((p) => p.price)))}</span> : <Unknown>None found</Unknown>),
          )}
          {cuts.map((cut) => {
            const lines = pages.map((page) => cheapest(page, cut));
            const low = best(lines);
            return row(
              getCut(cut as CutId).label,
              (page, index) => {
                const line = lines[index];
                if (!line) return <Unknown>{page.menu.lines?.length ? "Not listed" : "Menu not read"}</Unknown>;
                if (line.price == null) return <Unknown>Listed, no price</Unknown>;
                return line.pieces ? (
                  <>
                    <span className={`tabular font-medium ${low === index ? "text-akami" : ""}`}>{formatPrice(line.price / line.pieces)} a piece</span>
                    {low === index && <span className="block text-sm text-muted">Lowest here</span>}
                  </>
                ) : (
                  <span className="tabular">
                    {linePrice(line)} <span className="text-sm text-muted">an order</span>
                  </span>
                );
              },
            );
          })}
          {row(
            "Menu",
            ({ menu }) =>
              menu.status === "read" ? (
                <>
                  {plural(countDishes(menu.lines ?? []), "dish", "dishes")}
                  <span className="block text-sm text-muted">
                    Read {menu.readOn && formatDate(menu.readOn)}
                    {menu.readOn && isStale(menu.readOn, today) && ", may be out of date"}
                  </span>
                </>
              ) : (
                <Unknown>{MENU_GAPS[menu.status]}</Unknown>
              ),
          )}
          {row("Hours", ({ place }) =>
            place.hours ? (
              <>
                {now && openNow(place.hours, now) && <p className="font-medium">{openNow(place.hours, now)}</p>}
                <ul>
                  {readableHours(place.hours).map((line, index) => {
                    const today = now && todaysLines(place.hours!, easternNow(now).day)[index];
                    return (
                      <li key={index} className={today ? "font-medium" : undefined}>
                        {line}
                        {today && <span className="sr-only">, today</span>}
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <Unknown>Not known</Unknown>
            ),
          )}
          {row(
            "Phone",
            ({ place }) =>
              place.phone ? (
                <a href={`tel:${place.phone}`} className="link">
                  {formatPhone(place.phone)}
                </a>
              ) : (
                <Unknown>Not known</Unknown>
              ),
          )}
          {row("Listed by", ({ place }) => plural(new Set(place.sources.map((s) => s.source)).size, "source"))}
        </tbody>
      </table>
      <p className="mt-4 max-w-2xl text-sm text-muted">Prices were read by software from each restaurant’s own menu. An order without a number of pieces cannot be compared by the piece, so it never counts as the lowest.</p>
    </div>
  );
}

const Unknown = ({ children }: { children: React.ReactNode }) => <span className="text-sm text-muted">{children}</span>;
