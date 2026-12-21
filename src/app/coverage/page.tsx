import type { Metadata } from "next";
import { CoverageView } from "@/components/coverage/coverage-view";

export const metadata: Metadata = {
  title: "Coverage",
  description: "How many sushi places we know in each county and city of Virginia, Maryland and D.C., and what is missing.",
};

export default function CoveragePage() {
  return <CoverageView />;
}
