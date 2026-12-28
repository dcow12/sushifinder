"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

interface Call {
  href: string;
  big: string;
  small: string;
}

const START: Call = { href: "/search", big: "What are you craving?", small: "Search real restaurants" };

/** Every screen ends by offering the one that follows from it. */
const NEXT: Record<string, Call> = {
  "/search": { href: "/ayce", big: "Or all you can eat?", small: "Compare a package with paying by the piece" },
  "/demo/search": { href: "/search", big: "Now the real ones", small: "Search real restaurants" },
  "/demo/ayce": { href: "/ayce", big: "Now the real ones", small: "Hold a real set price against your order" },
  "/demo/ayce/optimizer": { href: "/ayce/optimizer", big: "Now the real ones", small: "See which real set price pays off" },
  "/ayce": { href: "/ayce/optimizer", big: "Beat the set price", small: "See which real set price pays off for you" },
  "/ayce/optimizer": { href: "/taste", big: "What do you love?", small: "Rate a few plates and get picks with reasons" },
  "/taste": { href: "/rare", big: "Catch the rare ones", small: "See where they were last on a menu" },
  "/rare": { href: "/alerts", big: "Tell me when it lands", small: "Save a craving as an alert" },
  "/alerts": { href: "/menu-reader", big: "Got a menu?", small: "Read it from a photo, a link or text" },
  "/crave": { href: "/alerts", big: "Tell me when it lands", small: "Save this craving as an alert" },
  "/order": { href: "/omakase", big: "Build a plate", small: "Pick the pieces by eye and see what they cost" },
  "/omakase": { href: "/crave", big: "Exactly that bite", small: "Find who serves one fish the way you want it" },
  "/compare": { href: "/search", big: "One more place?", small: "Search real restaurants" },
  "/feed": { href: "/alerts", big: "Tell me when it lands", small: "Save a craving as an alert" },
  "/coverage": { href: "/search", big: "What is here?", small: "Search the restaurants we have" },
};

/** A restaurant's own page leads on to lining it up against others. */
const PLACE: Call = { href: "/compare", big: "Side by side", small: "Compare the places you kept" };

/** Some addresses are only known when the page is asked for. Until then the footer starts over. */
export function FooterCall() {
  return (
    <Suspense fallback={<Offer {...START} />}>
      <Next />
    </Suspense>
  );
}

function Next() {
  const path = usePathname();
  return <Offer {...(NEXT[path] ?? (path.startsWith("/places/") ? PLACE : START))} />;
}

function Offer({ href, big, small }: Call) {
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
