export interface RoadmapItem {
  title: string;
  text: string;
}

export interface WorkingItem extends RoadmapItem {
  /** Where to see it working. */
  href: string;
}

export const WORKING: WorkingItem[] = [
  { title: "Craving search", href: "/search?q=fatty+tuna", text: "A hand-written map links names, cuts and species. Sentences are read into filters you can see and remove." },
  { title: "Price per piece", href: "/search?q=otoro&sort=price", text: "Every order is divided down to one piece before it is compared." },
  { title: "AYCE or à la carte", href: "/ayce", text: "Compares an order with each package, counting caps and excluded cuts." },
  { title: "AYCE optimizer", href: "/ayce/optimizer", text: "Finds the plate worth the most inside each package's limits, and the piece that pays it off." },
  { title: "Menu citations", href: "/search?q=kinmedai", text: "Each result shows the menu line behind it and the date it was checked." },
  { title: "Search by meaning", href: "/search?q=buttery%2C+not+fishy", text: "A small language model on the server answers descriptions like “buttery, not fishy”." },
  { title: "Taste profile", href: "/taste", text: "Love or pass on a few plates and get picks by fattiness, texture, flavor, preparation and ingredients. Each pick says why." },
  { title: "Rare finds", href: "/rare", text: "Follows Hokkaido uni, kinmedai, nodoguro and Japanese A5 wagyu from menu to menu, with season, price and every check." },
  { title: "Menu reader", href: "/menu-reader", text: "Reads a menu photo, link or pasted text into cuts, prices and preparation. You check it, then it is saved." },
  { title: "Availability alerts", href: "/alerts", text: "A saved craving is checked against every new menu line. Matches appear on the site." },
];

export const PLANNED: RoadmapItem[] = [
  { title: "Scheduled checks of public menus", text: "Re-reading pages within each site's access rules, so dates stay fresh without anyone pressing a button." },
  { title: "Menus built by scripts", text: "Pages that only show their menu after JavaScript runs. The reader says so today and stops." },
  { title: "AYCE packages from a photo", text: "The reader spots a package on a menu and shows it, but does not break it into cuts yet." },
  { title: "Accounts", text: "Alerts, taste and imported menus live in one browser until there is something to sign in to." },
];
