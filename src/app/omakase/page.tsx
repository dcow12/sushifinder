import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { OmakaseView } from "@/components/omakase/omakase-view";

export const metadata: Metadata = {
  title: "Build your omakase",
  description: "Put a plate of sushi together, see what real menus charge for it by the piece, or find all you can eat for it.",
};

export default function OmakasePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Answer />
    </Suspense>
  );
}

async function Answer() {
  await connection();
  return <OmakaseView />;
}
