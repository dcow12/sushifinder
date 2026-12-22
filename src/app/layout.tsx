import type { Metadata, Viewport } from "next";
import { Albert_Sans } from "next/font/google";
import localFont from "next/font/local";
import { Intro } from "@/components/intro";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ThemeColor } from "@/components/theme-color";
import { Toasts } from "@/components/toasts";
import { themeScript } from "@/lib/theme-script";
import "./globals.css";

/**
 * Truculenta cut down to the one width (75%) and weight (900) used here, which
 * takes it from 190 KB to 36 KB. See fonts/OFL.txt for its license.
 */
const truculenta = localFont({
  src: "./fonts/truculenta-display.woff2",
  weight: "900",
  variable: "--font-truculenta",
  display: "swap",
});

const albert = Albert_Sans({
  subsets: ["latin"],
  variable: "--font-albert",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "SushiFinder: find exactly what you're craving", template: "%s | SushiFinder" },
  description:
    "Search sushi by craving. Compare the price of one piece, check what an all-you-can-eat package leaves out, and read the menu line behind every result.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7d9d4" },
    { media: "(prefers-color-scheme: dark)", color: "#1a090e" },
  ],
};

/** Runs before paint so the opening animation plays once per browser session. */
const bootScript = `(function(d){d.classList.add("js");try{if(!sessionStorage.getItem("sf-intro")){sessionStorage.setItem("sf-intro","1");if(!matchMedia("(prefers-reduced-motion: reduce)").matches)d.classList.add("first-visit")}}catch(e){}})(document.documentElement)`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${truculenta.variable} ${albert.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript + bootScript }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="btn fixed left-4 top-2 z-50 -translate-y-24 focus:translate-y-0">
          Skip to content
        </a>
        <Intro />
        <SiteHeader />
        <main id="main" className="flex-1" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter />
        <Toasts />
        <ThemeColor />
      </body>
    </html>
  );
}
