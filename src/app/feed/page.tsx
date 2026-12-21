import type { Metadata } from "next";
import { FeedView } from "@/components/feed/feed-view";

export const metadata: Metadata = {
  title: "What’s new",
  description: "Rare cuts, price changes and new places on real sushi menus in Virginia, Maryland and D.C.",
};

export default function FeedPage() {
  return <FeedView />;
}
