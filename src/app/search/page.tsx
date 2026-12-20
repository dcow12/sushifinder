import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchView } from "@/components/search/search-view";

export const metadata: Metadata = {
  title: "Search",
  description: "Search sample sushi menus by cut, distance, price per piece, style and AYCE coverage.",
};

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <SearchView />
    </Suspense>
  );
}
