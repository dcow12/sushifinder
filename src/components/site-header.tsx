import Link from "next/link";
import { NAV } from "@/lib/nav";
import { AlertsLink, InboxSync } from "./alerts-link";
import { Maki } from "./art/maki";
import { MenuDrawer } from "./menu-drawer";
import { NavLink } from "./nav-link";

export function SiteHeader() {
  return (
    <>
      <aside aria-label="About this demo" className="on-dark bg-soy px-4 py-2 text-center text-sm text-blush">
        Restaurants, prices and dates are sample data
      </aside>
      <header className="sticky top-0 z-40 bg-otoro">
        <div className="wrap flex h-16 items-center justify-between gap-3 md:gap-6">
          <Link href="/" className="display flex items-center gap-2.5 text-[min(1.75rem,8vw)]" aria-label="SushiFinder home">
            <Maki className="size-[1em]" spin={false} detail={false} />
            <span className="pt-0.5">SushiFinder</span>
          </Link>
          <div className="flex items-center gap-3 md:gap-8">
            <InboxSync />
            <AlertsLink onlyUnread className="min-h-11 min-w-11 lg:hidden" />
            <nav aria-label="Main" className="hidden items-center gap-8 lg:flex">
              {NAV.filter((item) => item.primary).map((item) => (
                <NavLink
                  key={item.href}
                  href={item.href}
                  className="font-medium decoration-2 underline-offset-8 transition-colors hover:text-akami data-current:text-akami data-current:underline"
                >
                  {item.label}
                </NavLink>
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
