import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Reads the palettes from the stylesheet itself, so a new color cannot skip the check. */
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

type Palette = Record<string, string>;

function block(opening: string, base: Palette = {}): Palette {
  const start = css.indexOf(opening);
  if (start < 0) throw new Error(`No block ${opening}`);
  const text = css.slice(start, css.indexOf("\n}", start));
  return { ...base, ...Object.fromEntries([...text.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})\b/g)].map((m) => [m[1], m[2]])) };
}

const light = block("@theme {");
const dark = block(':root[data-theme="dark"] {', light);
const kept = block(':root[data-theme="dark"] :is(.on-dark', dark);
const onDark = block(':root[data-theme="dark"] .on-dark {', kept);

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/** Text and what it lies on, for pages and cards. */
const PAGE = [
  ["soy", "otoro"], ["soy", "blush"], ["soy", "shari"], ["soy", "chutoro"],
  ["muted", "otoro"], ["muted", "blush"], ["muted", "shari"],
  ["akami", "otoro"], ["akami", "blush"], ["akami", "shari"],
  ["glaze", "otoro"], ["glaze", "blush"], ["glaze", "shari"],
  ["shari", "soy"], ["blush", "soy"],
]; // prettier-ignore

/** The same for blocks that stay dark, and for buttons. */
const DARK_BLOCK = [
  ["blush", "soy"], ["chutoro", "soy"], ["shari", "soy"],
  ["blush", "akami-deep"], ["chutoro", "akami-deep"],
  ["shari", "akami"], ["blush", "glaze"],
]; // prettier-ignore

describe.each([
  ["light page", light, PAGE],
  ["dark page", dark, PAGE],
  ["dark block on a light page", light, DARK_BLOCK],
  ["dark block on a dark page", onDark, DARK_BLOCK],
  ["button on a dark page", kept, [["shari", "akami"], ["shari", "soy"], ["soy", "shari"]]],
] as const)("%s", (_, palette, pairs) => {
  it.each(pairs as readonly (readonly [string, string])[])("%s on %s is easy to read", (text, ground) => {
    expect(contrast(palette[text], palette[ground])).toBeGreaterThanOrEqual(4.5);
  });
});

it("example text and marks stay visible", () => {
  for (const palette of [light, dark]) {
    expect(contrast(palette.example, palette.otoro)).toBeGreaterThanOrEqual(3);
    expect(contrast(palette.akami, palette.otoro)).toBeGreaterThanOrEqual(3);
  }
});
