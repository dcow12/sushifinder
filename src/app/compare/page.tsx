import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CompareView } from "@/components/compare/compare-view";

export const metadata: Metadata = {
  title: "Compare",
  description: "Real sushi restaurants side by side: prices by the piece, all you can eat, hours and how fresh the menu is.",
};

export default function ComparePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Answer />
    </Suspense>
  );
}

async function Answer() {
  await connection();
  return <CompareView />;
}
