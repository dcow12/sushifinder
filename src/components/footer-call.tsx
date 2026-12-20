"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface Call {
  href: string;
  big: string;
  small: string;
}

const START: Call = { href: "/search", big: "What are you craving?", small: "Search the sample menus" };

/** Every screen ends by offering the one that follows from it. */
const NEXT: Record<string, Call> = {
  "/search": { href: "/ayce", big: "Or all you can eat?", small: "Compare a package with paying by the piece" },
  "/ayce": { href: "/ayce/optimizer", big: "Beat the set price", small: "Find the package that pays off for you" },
  "/ayce/optimizer": { href: "/taste", big: "What do you love?", small: "Rate a few plates and get picks with reasons" },
  "/taste": { href: "/rare", big: "Catch the rare ones", small: "See where they were last on a menu" },
  "/rare": { href: "/alerts", big: "Tell me when it lands", small: "Save a craving as an alert" },
  "/alerts": { href: "/menu-reader", big: "Got a menu?", small: "Read it from a photo, a link or text" },
};

export function FooterCall() {
  const { href, big, small } = NEXT[usePathname()] ?? START;
  return (
    <Link href={href} className="sweep-row group block">
      <span className="display sweep block max-w-[11ch] text-[clamp(4.25rem,20.5vw,20rem)] [--from:var(--color-blush)] [--to:var(--color-chutoro)]">
        {big}
      </span>
      <span className="mt-6 inline-block text-xl font-light underline decoration-1 underline-offset-8 md:text-2xl">
        {small}
      </span>
    </Link>
  );
}
