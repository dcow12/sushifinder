import type { Metadata } from "next";
import { TasteView } from "@/components/taste/taste-view";

export const metadata: Metadata = {
  title: "Taste profile",
  description: "Say which sushi you love and see what to order next, with the reason for every pick.",
};

export default function TastePage() {
  return <TasteView />;
}
