import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertsView } from "@/components/alerts/alerts-view";
import { PlateWall } from "@/components/alerts/plate-wall";

export const metadata: Metadata = {
  title: "Alerts",
  description: "Save a craving and see when a new or seasonal menu line answers it.",
};

export default function AlertsPage() {
  return (
    <>
      <div className="wrap pb-20 pt-10 md:pb-28 md:pt-16">
        <h1 className="display max-w-[12ch] text-page">Know when it lands</h1>
        <Suspense fallback={<div className="min-h-dvh" />}>
          <AlertsView />
        </Suspense>
      </div>
      <PlateWall />
    </>
  );
}
