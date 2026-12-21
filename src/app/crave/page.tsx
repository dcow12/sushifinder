import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CraveView } from "@/components/crave/crave-view";

export const metadata: Metadata = {
  title: "Exact craving",
  description: "Pick a fish, how it is served, a budget and a distance, and see which real menus come closest.",
};

export default function CravePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Answer />
    </Suspense>
  );
}

async function Answer() {
  await connection();
  return <CraveView />;
}
