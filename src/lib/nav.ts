export interface NavItem {
  href: string;
  label: string;
  note: string;
  /** Shown in the top bar on wide screens as well as in the drawer. */
  primary?: boolean;
  /** A shorter label for the top bar. The drawer and the footer use `label`. */
  bar?: string;
}

export const NAV: NavItem[] = [
  { href: "/search", label: "Search", note: "Real restaurants, by craving, place and price", primary: true },
  { href: "/crave", label: "Exact craving", note: "One fish, your way, and who comes closest" },
  { href: "/omakase", label: "Build your omakase", note: "Fill a plate, then price it or find all you can eat", primary: true, bar: "Omakase test" },
  { href: "/order", label: "Price an order", note: "The same order at real restaurants, side by side" },
  { href: "/compare", label: "Compare", note: "Restaurants you kept, side by side" },
  { href: "/feed", label: "What’s new", note: "New places, dishes and prices on real menus" },
  { href: "/ayce", label: "AYCE or à la carte", note: "A real set price against your order by the piece", primary: true },
  { href: "/ayce/optimizer", label: "AYCE optimizer", note: "Which real set price pays off for your appetite" },
  { href: "/taste", label: "Taste profile", note: "Love a few plates, get picks from real menus", primary: true },
  { href: "/rare", label: "Rare finds", note: "Real menus with the hard-to-find cuts" },
  { href: "/menu-reader", label: "Menu reader", note: "Turn a photo or a link into prices", primary: true },
  { href: "/alerts", label: "Alerts", note: "Hear when a real menu adds it or drops its price" },
  { href: "/coverage", label: "Coverage", note: "Where we have looked, and what is missing" },
  { href: "/demo/search", label: "Sample search", note: "The search demo on invented menus" },
  { href: "/demo/alerts", label: "Sample alerts", note: "See an alert go off on invented menus" },
  { href: "/demo/ayce", label: "Sample AYCE", note: "Packages with limits, on invented menus" },
  { href: "/demo/rare", label: "Sample rare finds", note: "Sightings over time, on invented menus" },
  { href: "/roadmap", label: "Roadmap", note: "What works and what comes next" },
];
