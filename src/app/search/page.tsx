import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PlacesView } from "@/components/places/places-view";

export const metadata: Metadata = {
  title: "Search",
  description: "Search real sushi restaurants in Virginia, Maryland and Washington, D.C. by cut, place and price.",
};

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Answer />
    </Suspense>
  );
}

/** Rendered per request, because the address says what to look for. */
async function Answer() {
  await connection();
  return <PlacesView />;
}
