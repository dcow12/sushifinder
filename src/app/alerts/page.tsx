import type { Metadata } from "next";
import { Suspense } from "react";
import { WatchView } from "@/components/watch/watch-view";

export const metadata: Metadata = {
  title: "Alerts",
  description: "Save a craving, a price and an area, and see when a real menu lists it or drops its price.",
};

export default function AlertsPage() {
  return (
    <Suspense fallback={<h1 className="wrap display min-h-dvh pt-16 text-page">Know when it lands</h1>}>
      <WatchView />
    </Suspense>
  );
}
