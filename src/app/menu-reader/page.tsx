import type { Metadata } from "next";
import { MenuReader } from "@/components/reader/menu-reader";

export const metadata: Metadata = {
  title: "Menu reader",
  description: "Turn a menu photo, a link or pasted text into cuts, prices and preparation you can check and search.",
};

export default function MenuReaderPage() {
  return (
    <div className="wrap pb-28 pt-10 md:pt-16">
      <h1 className="display text-[clamp(3.5rem,11.5vw,11rem)]">Show me the menu</h1>
      <MenuReader />
    </div>
  );
}
