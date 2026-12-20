import Link from "next/link";
import { NAV } from "@/lib/nav";
import { AlertsLink, InboxSync } from "./alerts-link";
import { Maki } from "./art/maki";
import { MenuDrawer } from "./menu-drawer";

export function SiteHeader() {
  return (
    <>
      <aside aria-label="About this demo" className="on-dark bg-soy px-4 py-2 text-center text-sm text-blush">
        Demo with sample data. Every restaurant, price and date is invented.
      </aside>
      <header className="sticky top-0 z-40 bg-otoro">
        <div className="wrap flex h-16 items-center justify-between gap-6">
          <Link href="/" className="display flex items-center gap-2.5 text-[1.75rem]" aria-label="SushiFinder home">
            <Maki className="size-7" spin={false} detail={false} />
            <span className="pt-0.5">SushiFinder</span>
          </Link>
          <div className="flex items-center gap-4 md:gap-8">
            <InboxSync />
            <AlertsLink onlyUnread className="min-h-11 md:hidden" />
            <nav aria-label="Main" className="hidden items-center gap-8 md:flex">
              {NAV.filter((item) => item.primary).map((item) => (
                <Link key={item.href} href={item.href} className="font-medium transition-colors hover:text-akami">
                  {item.label}
                </Link>
              ))}
              <AlertsLink />
            </nav>
            <MenuDrawer />
          </div>
        </div>
      </header>
    </>
  );
}
