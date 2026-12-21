import Link from "next/link";
import { Nigiri } from "@/components/art/nigiri";
import { formatPrice, plural } from "@/lib/format";
import type { CravingRow } from "@/lib/real-counts";

/** Nigiri only, so one piece is comparable with the next, ranked by lowest price. */
export function CravingsList({ rows }: { rows: CravingRow[] }) {
  return (
    <ol className="dim-list">
      {rows.map((row, index) => (
        <li key={row.name} className="border-b border-line">
          <Link
            href={`/search?q=${encodeURIComponent(`${row.name} nigiri`)}&sort=price`}
            className="sweep-row group grid grid-cols-[min(2rem,8vw)_1fr_auto] items-center gap-x-[min(0.75rem,3vw)] py-4 md:grid-cols-[3.5rem_1fr_auto] md:gap-x-6 md:py-3 lg:grid-cols-[4.5rem_1fr_9rem_15rem]"
          >
            <span className="display tabular self-start pt-1 text-2xl text-muted md:pt-3 md:text-3xl">{index + 1}</span>
            <span className="display sweep w-fit py-1 text-[clamp(min(2.6rem,13vw),8.6vw,7.25rem)]">{row.name}</span>
            <span className="hidden translate-y-3 opacity-0 transition-[transform,opacity] duration-300 ease-settle group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100 lg:block">
              <Nigiri neta={row.neta} simple />
            </span>
            <span className="text-right">
              <span className="display tabular block text-[min(1.75rem,8vw)] text-akami md:text-4xl">{formatPrice(row.from)}</span>
              <span className="mt-1 block text-sm text-muted">
                a piece<span className="max-md:hidden">, {plural(row.places, "menu")}</span>
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
