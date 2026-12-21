import type { Metadata } from "next";
import { Suspense } from "react";
import { PlaceView } from "@/components/places/place-view";

export const metadata: Metadata = {
  title: "Restaurant",
  description: "What this restaurant's own menu says, what it cost each time it was read, and where every fact comes from.",
};

export default function PlacePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Place params={params} />
    </Suspense>
  );
}

async function Place({ params }: { params: Promise<{ id: string }> }) {
  return <PlaceView id={(await params).id} />;
}
