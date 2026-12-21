import { AS_OF } from "@/lib/catalog";
import { formatDate } from "@/lib/format";
import { NAV } from "@/lib/nav";
import { FooterCall } from "./footer-call";
import { NavLink } from "./nav-link";

export function SiteFooter() {
  return (
    <footer className="on-dark overflow-hidden bg-akami-deep text-blush">
      <div className="wrap pb-8 pt-20 md:pt-28">
        <FooterCall />
        <div className="mt-20 border-t border-blush/25 pt-6">
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-8 gap-y-2">
              {NAV.map((item) => (
                <li key={item.href}>
                  <NavLink
                    href={item.href}
                    className="inline-block py-1 font-medium underline-offset-4 transition-colors hover:text-chutoro data-current:underline"
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <p className="mt-8 text-pretty text-chutoro">
            Restaurants in search come from{" "}
            <a href="https://www.openstreetmap.org/copyright" className="underline underline-offset-4 hover:text-shari">
              OpenStreetMap contributors
            </a>{" "}
            (ODbL), the{" "}
            <a href="https://overturemaps.org" className="underline underline-offset-4 hover:text-shari">
              Overture Maps Foundation
            </a>{" "}
            and the D.C. government (CC BY 4.0). Menus are read from each restaurant’s own site. The other tools are
            demos on invented menus, last edited {formatDate(AS_OF)}.
          </p>
        </div>
      </div>
    </footer>
  );
}
