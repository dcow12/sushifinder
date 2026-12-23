"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";

const REAL = ["/search", "/places", "/coverage", "/feed", "/compare", "/order", "/omakase", "/crave", "/rare", "/taste", "/alerts", "/admin"];

const REAL_TEXT = "Real restaurants in Virginia, Maryland and D.C., from open data";

/** Says on every page whether it shows real restaurants or invented ones. The two never share a list. */
export function DataStrip() {
  return (
    <aside aria-label="About the data on this page" className="on-dark bg-soy px-4 py-2 text-center text-sm text-blush">
      {/* Only addresses with a restaurant in them have to wait, and those are real. */}
      <Suspense fallback={REAL_TEXT}>
        <Text />
      </Suspense>
    </aside>
  );
}

function Text() {
  const path = usePathname();
  const real = REAL.some((start) => path === start || path.startsWith(`${start}/`));
  if (real) return REAL_TEXT;
  if (path === "/roadmap") return "Working features and next steps; demos are marked";
  if (path === "/ayce" || path.startsWith("/ayce/")) return "The tool runs on sample menus. The list of real restaurants below it is marked";
  return path === "/"
    ? "Search and prices are real. The demos further down use sample data"
    : "Demo page: restaurants, prices and dates here are sample data";
}
