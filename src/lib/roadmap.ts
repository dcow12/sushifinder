export interface RoadmapItem {
  title: string;
  text: string;
}

export const WORKING: RoadmapItem[] = [
  { title: "Craving search", text: "A hand-written map links names, cuts and species. Sentences are read into filters you can see and remove." },
  { title: "Price per piece", text: "Every order is divided down to one piece before it is compared." },
  { title: "AYCE or à la carte", text: "Compares an order with each package, counting caps and excluded cuts." },
  { title: "AYCE optimizer", text: "Finds the plate worth the most inside each package's limits, and the piece that pays it off." },
  { title: "Menu citations", text: "Each result shows the menu line behind it and the date it was checked." },
  { title: "Search by meaning", text: "A small language model on the server answers descriptions like “buttery, not fishy”." },
  { title: "Taste profile", text: "Love or pass on a few plates and get picks by fattiness, texture, flavor, preparation and ingredients. Each pick says why." },
  { title: "Rare finds", text: "Follows Hokkaido uni, kinmedai, nodoguro and Japanese A5 wagyu from menu to menu, with season, price and every check." },
  { title: "Menu reader", text: "Reads a menu photo, link or pasted text into cuts, prices and preparation. You check it, then it is saved." },
  { title: "Availability alerts", text: "A saved craving is checked against every new menu line. Matches appear on the site." },
];

export const PLANNED: RoadmapItem[] = [
  { title: "A live menu pipeline", text: "Public menus collected within each site's access rules, stored and re-verified." },
];
