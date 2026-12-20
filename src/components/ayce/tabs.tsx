import Link from "next/link";

const TABS = [
  { href: "/ayce", label: "Check an order" },
  { href: "/ayce/optimizer", label: "Find the best package" },
];

export function AyceTabs({ current }: { current: "/ayce" | "/ayce/optimizer" }) {
  return (
    <nav aria-label="AYCE tools" className="mb-10 flex flex-wrap gap-2">
      {TABS.map((tab) => (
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
