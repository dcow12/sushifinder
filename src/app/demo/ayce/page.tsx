import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Calculator } from "@/components/ayce/calculator";
import { AyceTabs } from "@/components/ayce/tabs";

export const metadata: Metadata = {
  title: "Sample AYCE or à la carte",
  description: "Packages with limits and left-out cuts, next to ordering by the piece, on invented menus.",
};

export default function SampleAycePage() {
  return (
    <div className="wrap pb-28 pt-10 md:pt-14">
      <AyceTabs current="/demo/ayce" />
      <h1 className="display max-w-[17ch] text-page">All you can eat or by the piece?</h1>
      <p className="quiet mb-12 mt-6 max-w-[48ch] text-lead! md:mb-16">
        Invented menus that spell out what each package covers, so limits and left-out cuts are charged too.{" "}
        <Link href="/ayce" className="link">
          Compare at real restaurants
        </Link>
      </p>
      <Suspense fallback={<div className="min-h-dvh" />}>
        <Calculator />
      </Suspense>
    </div>
  );
}
