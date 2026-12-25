import Link from "next/link";

const REAL = [
  { href: "/ayce", label: "Check an order" },
  { href: "/ayce/optimizer", label: "Find what pays off" },
];
const SAMPLE = [
  { href: "/demo/ayce", label: "Check a sample order" },
  { href: "/demo/ayce/optimizer", label: "Find the best sample package" },
];

/** The two tools. The sample pages only lead to each other, so real and invented prices stay apart. */
export function AyceTabs({ current }: { current: string }) {
  return (
    <nav aria-label="AYCE tools" className="mb-10 flex flex-wrap gap-2">
      {(current.startsWith("/demo/") ? SAMPLE : REAL).map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className="chip min-h-11"
          data-on={tab.href === current}
          aria-current={tab.href === current ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
