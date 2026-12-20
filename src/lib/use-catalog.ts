"use client";

import { ayceTiers, items, restaurants } from "./catalog";
import type { Catalog } from "./types";
import { useApi } from "./use-api";

const BUNDLED: Catalog = { restaurants, items, ayceTiers };

/** Menus from the service, which include imported ones. The bundled samples until then. */
export function useCatalog(): Catalog {
  return useApi<Catalog>("/catalog").data ?? BUNDLED;
}
