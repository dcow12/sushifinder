export interface RoadmapItem {
  title: string;
  text: string;
}

export interface WorkingItem extends RoadmapItem {
  /** Where to see it working. */
  href: string;
}

export const WORKING: WorkingItem[] = [
  { title: "Real restaurants", href: "/coverage", text: "Sushi places in Virginia, Maryland and D.C. from open data, with counts by county and what is missing." },
  { title: "Build your omakase", href: "/omakase", text: "Fill a plate with the fish you want, then see its price by the piece or where all you can eat has it." },
  { title: "Price an order", href: "/order", text: "The same order at every real restaurant whose menu prices it by the piece." },
  { title: "Compare", href: "/compare", text: "Restaurants you kept, side by side: prices, all you can eat, hours and the age of the menu." },
  { title: "What’s new", href: "/feed", text: "Rare cuts on real menus, and what changed since they were last read." },
  { title: "Craving search", href: "/search?q=fatty+tuna", text: "A hand-written map links names, cuts and species. Sentences are read into filters you can see and remove." },
  { title: "Price per piece", href: "/search?q=otoro&sort=price", text: "Orders with explicit portion counts can be compared by the piece. Unknown or approximate counts stay as serving prices." },
  { title: "AYCE or à la carte", href: "/ayce", text: "Holds a real set price against your order by the piece, at that restaurant or the nearest one that prints piece prices." },
  { title: "AYCE optimizer", href: "/ayce/optimizer", text: "Finds the plate worth the most inside each package's limits, and the piece that pays it off." },
  { title: "Menu citations", href: "/search?q=kinmedai", text: "Each result shows the menu line behind it and the date it was checked." },
  { title: "Search by meaning", href: "/search?q=buttery%2C+not+fishy", text: "A small language model on the server answers descriptions like “buttery, not fishy”." },
  { title: "Taste profile", href: "/taste", text: "Love or pass on a few plates and get picks by fattiness, texture, flavor, preparation and ingredients. Each pick says why, and which real menu has it." },
  { title: "Rare finds", href: "/rare", text: "Which real menus list Hokkaido uni, kinmedai, nodoguro or Japanese A5 wagyu, with season and price. A sample tracker shows sightings over time." },
  { title: "Menu reader", href: "/menu-reader", text: "Reads a menu photo, link or pasted text into cuts, prices and AYCE packages. You check it, then it is saved." },
  { title: "Availability alerts", href: "/alerts", text: "A craving, a price and an area, held against real menus each time they are read. New dishes and lower prices appear on the site." },
];

export const PLANNED: RoadmapItem[] = [
  { title: "AYCE optimizer on real menus", text: "It runs on invented menus today. The calculator already uses real ones." },
  { title: "Scheduled menu checks", text: "Reading menus again within each site's rules, so dates stay fresh without anyone pressing a button." },
  { title: "Menus checked by people", text: "Real menus are read by software. Checking them needs people who know the restaurants." },
  { title: "Accounts", text: "Alerts, taste and imported menus live in one browser until there is something to sign in to." },
];
