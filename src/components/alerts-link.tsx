"use client";

import { useEffect } from "react";
import { plural } from "@/lib/format";
import { refreshInbox } from "@/lib/inbox";
import { refreshFinds, useFinds } from "@/lib/watches";
import { NavLink } from "./nav-link";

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
    // Marked as the current page on Alerts, like the other links in the top bar.
    <NavLink
      href={unread ? "/alerts#inbox" : "/alerts"}
      className={`group flex items-center justify-center gap-2 font-medium transition-colors hover:text-akami data-current:text-akami ${className}`}
    >
      {/* Only the word is underlined on its own page, not the count beside it. */}
      <span className={`decoration-2 underline-offset-8 group-data-current:underline ${onlyUnread ? "max-xs:sr-only" : ""}`}>Alerts</span>
      {unread > 0 && (
        <span className="plate-count tabular">
          {unread}
          <span className="sr-only"> {plural(unread, "unread match", "unread matches").replace(/^\d+ /, "")}</span>
        </span>
      )}
    </NavLink>
  );
}
