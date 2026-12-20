import Link from "next/link";
import { AS_OF } from "@/lib/catalog";
import { formatDate } from "@/lib/format";
import { NAV } from "@/lib/nav";
import { FooterCall } from "./footer-call";

export function SiteFooter() {
  return (
    <footer className="on-dark overflow-hidden bg-akami-deep text-blush">
      <div className="wrap pb-8 pt-20 md:pt-28">
        <FooterCall />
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
