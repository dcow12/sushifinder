"use client";

import Link from "next/link";
import { Nigiri } from "@/components/art/nigiri";
import { Sightings } from "@/components/rare/sightings";
import { Reveal } from "@/components/reveal";
import { ayceTiers, getCut, items, restaurants } from "@/lib/catalog";
import { formatPrice } from "@/lib/format";
import { fromCatalog, timeAxis } from "@/lib/rare";
import { useToday } from "@/lib/use-today";
import drops from "../../../data/sample-drops.json";

const tracked = fromCatalog({ restaurants, items, ayceTiers }).filter((r) => r.cut === "nodoguro");
const delivery = drops.drops[0];

/** One tracked cut, and the plate an alert for it would put on the wall. */
export function RareTeaser() {
  const today = useToday();
  return (
    <section className="wrap grid gap-x-20 gap-y-16 py-24 md:py-36 lg:grid-cols-[1fr_20rem]">
      <div>
        <Reveal>
          <p className="mb-3 font-medium">Demo on sample menus</p>
          <h2 className="display text-section">Gone and back again</h2>
        </Reveal>
        <p className="mt-6 max-w-xl text-lg font-light">
          Nodoguro comes and goes. Every check of a menu leaves a dot, so you can see where it is, where it was and when
          someone last looked.
        </p>
        <div className="mt-12">
          <Sightings places={tracked[0].places} axis={timeAxis(tracked, today)} today={today} />
        </div>
        <Link href="/demo/rare" className="btn mt-10">
          Track the rare ones
        </Link>
      </div>
      <div className="self-end max-lg:max-w-xs">
        <div className="plate-slot pr-0!">
          <div className="plate min-h-0!">
            <p className="display plate-name">{getCut(delivery.cut).label}</p>
            <div className="flex min-w-0 flex-col">
              <Nigiri neta={getCut(delivery.cut).neta} simple className="w-28" />
              <p className="display tabular mt-4 text-4xl">{formatPrice(delivery.price / delivery.pieces)}</p>
              <p className="text-sm">a piece</p>
              <p className="mt-4 border-l-2 border-current pl-2.5 text-sm">{delivery.menuText}</p>
            </div>
          </div>
        </div>
        <p className="mt-8 text-lg font-light">
          Save a craving and a plate goes up on your wall when a new menu line answers it.
        </p>
        <p className="mt-3">
          <Link href="/demo/alerts" className="link font-medium">
            Set an alert
          </Link>
        </p>
      </div>
    </section>
  );
}
