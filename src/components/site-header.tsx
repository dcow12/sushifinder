import Link from "next/link";
import { NAV } from "@/lib/nav";
import { AlertsLink, InboxSync } from "./alerts-link";
import { DataStrip } from "./data-strip";
import { Maki } from "./art/maki";
import { MenuDrawer } from "./menu-drawer";
import { NavLink } from "./nav-link";

export function SiteHeader() {
  return (
    <>
      <DataStrip />
      <header className="sticky top-0 z-40 bg-otoro">
        <div className="wrap flex h-16 items-center justify-between gap-3 md:gap-6">
          <Link href="/" className="display flex items-center gap-2.5 text-[min(1.75rem,8vw)]" aria-label="SushiFinder home">
            <Maki className="size-[1em]" spin={false} detail={false} />
            <span className="pt-0.5">SushiFinder</span>
          </Link>
          <div className="flex items-center gap-3 md:gap-8">
            <InboxSync />
            <AlertsLink onlyUnread className="min-h-11 min-w-11 lg:hidden" />
            <nav aria-label="Main" className="hidden items-center gap-5 whitespace-nowrap lg:flex xl:gap-8">
              {NAV.filter((item) => item.primary).map((item) => (
                <NavLink
                  key={item.href}
                  href={item.href}
                  className="font-medium decoration-2 underline-offset-8 transition-colors hover:text-akami data-current:text-akami data-current:underline"
                >
                  {item.bar ?? item.label}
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
