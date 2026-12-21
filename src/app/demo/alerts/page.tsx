import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertsView } from "@/components/alerts/alerts-view";
import { PlateWall } from "@/components/alerts/plate-wall";

export const metadata: Metadata = {
  title: "Sample alerts",
  description: "Save a craving and see when a new or seasonal menu line answers it.",
};

export default function SampleAlertsPage() {
  return (
    <>
      <div className="wrap pb-20 pt-10 md:pb-28 md:pt-16">
        <Suspense fallback={<h1 className="display min-h-dvh max-w-[12ch] text-page">Know when it lands</h1>}>
          <AlertsView />
        </Suspense>
      </div>
      <PlateWall />
    </>
  );
}
