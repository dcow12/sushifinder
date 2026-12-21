import type { Metadata } from "next";
import { RareView } from "@/components/rare/rare-view";

export const metadata: Metadata = {
  title: "Sample rare finds",
  description: "Where Hokkaido uni, kinmedai, nodoguro and Japanese A5 wagyu were last seen, at what price, and when they are in season.",
};

export default function SampleRarePage() {
  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <RareView />
    </div>
  );
}
