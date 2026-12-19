"use client";

import Image from "next/image";
import Link from "next/link";
import { Reveal } from "@/components/reveal";
import { useState } from "react";
import { getCut } from "@/lib/catalog";
import { formatPrice } from "@/lib/format";
import read from "../../../data/sample-sources/menu-photo.json";
import photo from "../../../data/sample-sources/menu-photo.jpg";

const SHOWN = ["Salmon Belly Aburi", "Hamachi", "Ikura", "Kinmedai", "Bluefin Toro"];
const LINES = SHOWN.map((name) => read.items.find((item) => item.name === name)!);

/** A menu photo next to what the reader made of it. Both are the real thing, not a picture of it. */
export function ReaderTeaser() {
  const [active, setActive] = useState<string | null>(null);
  return (
    <section className="wrap grid items-center gap-x-20 gap-y-14 py-24 md:py-36 lg:grid-cols-[1.05fr_1fr]">
      <div className="relative">
        <Image
          src={photo}
          alt="A printed sample menu photographed at an angle, with each line that was read underlined"
          sizes="(min-width: 64rem) 46vw, 92vw"
          placeholder="blur"
          className="w-full"
        />
        {LINES.map(({ name, box: [left, top, width, height] }) => (
          <span
            key={name}
            className="photo-box"
            data-keep="true"
            data-active={name === active}
            style={{ left: `${left * 100}%`, top: `${top * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` }}
          />
        ))}
      </div>
      <div>
        <Reveal>
          <h2 className="display text-section">Bring your own menu</h2>
        </Reveal>
        <p className="mt-6 max-w-md text-lg font-light">
          A photo, a link or pasted text. It picks out the fish, the price and how it is made. You check every line
          before it counts.
        </p>
        <ul className="dim-list mt-10 border-t border-soy" onPointerLeave={() => setActive(null)}>
          {LINES.map((line) => {
            const how = [line.preparation, ...line.ingredients, line.seasonal && "seasonal"].filter(Boolean).join(", ");
            return (
              <li
                key={line.name}
                onPointerEnter={() => setActive(line.name)}
                className="flex items-baseline justify-between gap-6 border-b border-line py-3.5"
              >
                <span>
                  <span className="text-xl font-light">{line.name}</span>
                  <span className="block text-muted">
                    {line.cut ? getCut(line.cut).species : ""}
                    {how && `, ${how}`}
                  </span>
                </span>
                <span className="whitespace-nowrap text-right">
                  <span className="display tabular text-3xl text-akami">{formatPrice(line.price! / line.pieces)}</span>
                  <span className="block text-sm text-muted">a piece</span>
                </span>
              </li>
            );
          })}
        </ul>
        <Link href="/menu-reader" className="btn mt-8">
          Read a menu
        </Link>
      </div>
    </section>
  );
}
