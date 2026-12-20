import type { Metadata } from "next";
import { RareView } from "@/components/rare/rare-view";

export const metadata: Metadata = {
  title: "Rare sushi tracker",
  description: "Where Hokkaido uni, kinmedai, nodoguro and Japanese A5 wagyu were last seen, at what price, and when they are in season.",
};

export default function RarePage() {
  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <h1 className="display max-w-[11ch] text-[clamp(3.5rem,11.5vw,11rem)]">Catch it while it lasts</h1>
      <RareView />
    </div>
  );
}
