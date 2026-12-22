import type { Metadata } from "next";
import { Suspense } from "react";
import { Calculator } from "@/components/ayce/calculator";
import { ConfirmedAyce } from "@/components/ayce/confirmed";
import { AyceTabs } from "@/components/ayce/tabs";

export const metadata: Metadata = {
  title: "AYCE or à la carte",
  description: "Plan an order and see whether all you can eat or ordering by the piece costs less.",
};

export default function AycePage() {
  return (
    <div className="wrap pb-28 pt-10 md:pt-14">
      <AyceTabs current="/ayce" />
      <h1 className="display max-w-[17ch] text-page">All you can eat or by the piece?</h1>
      <p className="quiet mb-12 mt-6 max-w-[44ch] text-lead! md:mb-16">
        Pick what you would actually order. Packages are charged with their limits and left-out cuts included.
      </p>
      <Suspense fallback={<div className="min-h-dvh" />}>
        <Calculator />
      </Suspense>
      <ConfirmedAyce />
    </div>
  );
}
