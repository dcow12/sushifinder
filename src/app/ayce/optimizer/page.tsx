import type { Metadata } from "next";
import { Optimizer } from "@/components/ayce/optimizer";
import { ConfirmedAyce } from "@/components/ayce/confirmed";
import { AyceTabs } from "@/components/ayce/tabs";

export const metadata: Metadata = {
  title: "AYCE optimizer",
  description: "Say how hungry you are. See which all you can eat package pays off, and what to order first.",
};

export default function OptimizerPage() {
  return (
    <div className="wrap pb-28 pt-10 md:pt-14">
      <AyceTabs current="/ayce/optimizer" />
      <h1 className="display text-page">Beat the set price</h1>
      <Optimizer />
      <ConfirmedAyce />
    </div>
  );
}
