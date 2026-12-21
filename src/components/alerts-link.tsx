"use client";

import Link from "next/link";
import { useEffect } from "react";
import { plural } from "@/lib/format";
import { refreshInbox } from "@/lib/inbox";
import { refreshFinds, useFinds } from "@/lib/watches";

/** Loads what alerts found, once and again whenever the tab regains focus. */
export function InboxSync() {
  useEffect(() => {
    const refresh = () => {
      void refreshFinds();
      void refreshInbox();
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  return null;
}

/** The Alerts link with the number of new finds on real menus. On phones only when there are some. */
export function AlertsLink({ onlyUnread, className = "" }: { onlyUnread?: boolean; className?: string }) {
  const unread = useFinds()?.unread ?? 0;
  if (onlyUnread && !unread) return null;

  return (
    <Link
      href={unread ? "/alerts#inbox" : "/alerts"}
      className={`flex items-center justify-center gap-2 font-medium transition-colors hover:text-akami ${className}`}
    >
      <span className={onlyUnread ? "max-xs:sr-only" : undefined}>Alerts</span>
      {unread > 0 && (
        <span className="plate-count tabular">
          {unread}
          <span className="sr-only"> {plural(unread, "unread match", "unread matches").replace(/^\d+ /, "")}</span>
        </span>
      )}
    </Link>
  );
}
