export interface NavItem {
  href: string;
  label: string;
  note: string;
  /** Shown in the top bar on wide screens as well as in the drawer. */
  primary?: boolean;
}

export const NAV: NavItem[] = [
  { href: "/search", label: "Search", note: "Find a cut by name or by sentence", primary: true },
  { href: "/ayce", label: "AYCE or à la carte", note: "See which is cheaper for your order", primary: true },
  { href: "/ayce/optimizer", label: "AYCE optimizer", note: "Find the package that pays off" },
  { href: "/taste", label: "Taste profile", note: "Love a few plates, get picks with reasons", primary: true },
  { href: "/rare", label: "Rare finds", note: "Where the hard-to-find cuts were last seen" },
  { href: "/menu-reader", label: "Menu reader", note: "Turn a photo or a link into prices", primary: true },
  { href: "/alerts", label: "Alerts", note: "Save a craving and see when it lands" },
  { href: "/roadmap", label: "Roadmap", note: "What works and what comes next" },
];
