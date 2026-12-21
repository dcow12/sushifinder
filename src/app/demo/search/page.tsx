import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { SearchView } from "@/components/search/search-view";

export const metadata: Metadata = {
  title: "Sample search",
  description: "Search sample sushi menus by cut, distance, price per piece, style and AYCE coverage.",
};

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Answer />
    </Suspense>
  );
}

/** Rendered per request, so the first results arrive with the page instead of after its scripts. */
async function Answer() {
  await connection();
  return <SearchView />;
}
