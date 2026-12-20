import Link from "next/link";
import { AS_OF } from "@/lib/catalog";
import { formatDate } from "@/lib/format";
import { NAV } from "@/lib/nav";

export function SiteFooter() {
  return (
    <footer className="on-dark overflow-hidden bg-akami-deep text-blush">
      <div className="wrap pb-8 pt-20 md:pt-28">
        <Link href="/search" className="sweep-row group block">
          <span className="display sweep block text-[clamp(4.25rem,20.5vw,20rem)] [--from:var(--color-blush)] [--to:var(--color-chutoro)]">
            What are you craving?
          </span>
          <span className="mt-6 inline-block text-xl font-light underline decoration-1 underline-offset-8 md:text-2xl">
            Search the sample menus
          </span>
        </Link>
        <div className="mt-20 grid gap-8 border-t border-blush/25 pt-6 md:grid-cols-[1fr_auto] md:items-end">
          <p className="max-w-xl text-chutoro">
            SushiFinder is a demo. Restaurants are placeholders, and menus, prices and dates were written for testing.
            The sample set was last edited {formatDate(AS_OF)}.
          </p>
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-8 gap-y-2">
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="inline-block py-1 font-medium transition-colors hover:text-chutoro">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </footer>
  );
}
