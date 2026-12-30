"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

/**
 * A link that knows when it points at the page being read. It then carries
 * aria-current, so screen readers say "current page", and data-current, so the
 * page can mark it. "/ayce" is not current on "/ayce/optimizer", which has a link of its own.
 */
export function NavLink(props: Props) {
  return (
    <Suspense fallback={<Link {...props} />}>
      <Marked {...props} />
    </Suspense>
  );
}

type Props = React.ComponentProps<typeof Link> & { href: string };

function Marked({ href, className, children, onClick }: Props) {
  // A link to a part of a page, like "/alerts#inbox", is still a link to that page.
  const current = usePathname() === href.split("#")[0];
  return (
    <Link
      href={href}
      className={className}
      onClick={onClick}
      aria-current={current ? "page" : undefined}
      data-current={current || undefined}
    >
      {children}
    </Link>
  );
}
