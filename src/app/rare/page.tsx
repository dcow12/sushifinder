import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { RareOnMenus } from "@/components/rare/on-menus";

export const metadata: Metadata = {
  title: "Rare finds",
  description: "Real menus in Virginia, Maryland and D.C. that list Hokkaido uni, kinmedai, nodoguro or Japanese A5 wagyu, and when each is in season.",
};

export default function RarePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Answer />
    </Suspense>
  );
}

async function Answer() {
  await connection();
  return <RareOnMenus />;
}
