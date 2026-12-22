"use client";

import { useEffect } from "react";
import { useScheme } from "@/lib/theme";

/** The page colour, as layout.tsx gives it to the browser for each scheme. */
const BAR = { light: "#f7d9d4", dark: "#1a090e" };

/**
 * The browser's own bar follows the device's scheme by itself. Someone who picks
 * dark on a light phone, or the other way round, should get a bar that matches the page.
 */
export function ThemeColor() {
  const scheme = useScheme();
  useEffect(() => {
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = BAR[scheme];
  }, [scheme]);
  return null;
}
