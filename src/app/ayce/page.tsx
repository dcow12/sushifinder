import type { Metadata } from "next";
import { Suspense } from "react";
import { ConfirmedAyce } from "@/components/ayce/confirmed";
import { RealCalculator } from "@/components/ayce/real-calculator";
import { AyceTabs } from "@/components/ayce/tabs";
import { plural } from "@/lib/format";
import { realAyce, realPriced } from "@/lib/real-ayce";

export const metadata: Metadata = {
  title: "AYCE or à la carte",
  description: "Plan an order and hold a real all you can eat price against the same fish by the piece.",
};

export default function AycePage() {
  const places = realPriced();
  const both = places.filter((place) => place.pieces > 0).length;
  return (
    <div className="wrap pb-28 pt-10 md:pt-14">
      <AyceTabs current="/ayce" />
      <h1 className="display max-w-[17ch] text-page">All you can eat or by the piece?</h1>
      <p className="quiet mt-6 max-w-[44ch] text-lead!">Pick a restaurant and what you would actually order.</p>
      <p className="mb-12 mt-4 max-w-[60ch] text-muted md:mb-16">
        We read a set price at {places.length} of {plural(realAyce().length, "restaurant")} with confirmed AYCE, and only {both} of those also {both === 1 ? "says" : "say"} what a piece costs. For the
        others we use the nearest menu that does, and name it.
      </p>
      <Suspense fallback={<div className="min-h-dvh" />}>
        <RealCalculator places={places} />
      </Suspense>
      <ConfirmedAyce />
    </div>
  );
}
