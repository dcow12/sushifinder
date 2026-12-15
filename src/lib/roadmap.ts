export interface RoadmapItem {
  title: string;
  text: string;
}

export const WORKING: RoadmapItem[] = [
  { title: "Craving search", text: "A hand-written map links names, cuts and species. Sentences are read into filters you can see and remove." },
  { title: "Price per piece", text: "Every order is divided down to one piece before it is compared." },
  { title: "AYCE or à la carte", text: "Compares an order with each package, counting caps and excluded cuts." },
  { title: "Menu citations", text: "Each result shows the menu line behind it and the date it was checked." },
];

export const PLANNED: RoadmapItem[] = [
  { title: "Search by meaning", text: "Embeddings beside the craving map, for descriptions like “buttery, not fishy”." },
  { title: "Menu reader", text: "Turn a menu photo or link into species, cuts, prices and preparation, with a review step." },
  { title: "Availability alerts", text: "Save a craving and see when a seasonal item lands on a menu." },
  { title: "Taste profile", text: "Picks based on fattiness, texture, flavor and preparation, each with its reason." },
  { title: "Rare finds", text: "Hokkaido uni, kinmedai, nodoguro and Japanese A5 wagyu, with season and last check." },
  { title: "A live menu pipeline", text: "Public menus collected within each site's access rules, stored and re-verified." },
];
