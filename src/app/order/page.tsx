import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { OrderView } from "@/components/order/order-view";

export const metadata: Metadata = {
  title: "Price an order",
  description: "See what the same sushi order costs at real restaurants in Virginia, Maryland and D.C.",
};

export default function OrderPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Answer />
    </Suspense>
  );
}

async function Answer() {
  await connection();
  return <OrderView />;
}
