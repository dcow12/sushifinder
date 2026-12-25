import type { Metadata } from "next";
import Link from "next/link";
import { Optimizer } from "@/components/ayce/optimizer";
import { AyceTabs } from "@/components/ayce/tabs";

export const metadata: Metadata = {
  title: "Sample AYCE optimizer",
  description: "The plate worth the most inside each package's limits, on invented menus.",
};

export default function SampleOptimizerPage() {
  return (
    <div className="wrap pb-28 pt-10 md:pt-14">
      <AyceTabs current="/demo/ayce/optimizer" />
      <h1 className="display text-page">Beat the set price</h1>
      <p className="mt-6">
        On invented menus.{" "}
        <Link href="/ayce/optimizer" className="link">
          Try it with real set prices
        </Link>
      </p>
      <Optimizer />
    </div>
  );
}
