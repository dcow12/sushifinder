import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ConfirmedAyce } from "@/components/ayce/confirmed";
import { RealOptimizer } from "@/components/ayce/real-optimizer";
import { AyceTabs } from "@/components/ayce/tabs";

export const metadata: Metadata = {
  title: "AYCE optimizer",
  description: "Say how hungry you are. See how many pieces it takes to pay off each real all you can eat price.",
};

export default function OptimizerPage() {
  return (
    <div className="wrap pb-28 pt-10 md:pt-14">
      <AyceTabs current="/ayce/optimizer" />
      <h1 className="display text-page">Beat the set price</h1>
      <Suspense fallback={<div className="min-h-dvh" />}>
        <RealOptimizer />
      </Suspense>
      <p className="mt-6 max-w-2xl text-muted">
        No real menu we read states piece limits or left-out cuts.{" "}
        <Link href="/demo/ayce/optimizer" className="link">
          See the optimizer handle those
        </Link>
        , on sample menus.
      </p>
      <ConfirmedAyce />
    </div>
  );
}
