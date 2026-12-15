import type { Metadata } from "next";
import { Optimizer } from "@/components/ayce/optimizer";
import { AyceTabs } from "@/components/ayce/tabs";

export const metadata: Metadata = {
  title: "AYCE optimizer",
  description: "Say how hungry you are. See which all you can eat package pays off, and what to order first.",
};

export default function OptimizerPage() {
  return (
    <div className="wrap pb-28 pt-10 md:pt-14">
      <AyceTabs current="/ayce/optimizer" />
      <h1 className="display text-[clamp(3.5rem,11vw,10.5rem)]">Beat the set price</h1>
      <Optimizer />
    </div>
  );
}
