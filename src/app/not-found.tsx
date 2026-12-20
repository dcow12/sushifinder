import Link from "next/link";
import { Nigiri } from "@/components/art/nigiri";

export default function NotFound() {
  return (
    <div className="wrap grid min-h-[70svh] items-center gap-10 py-16 md:grid-cols-2">
      <div>
        <h1 className="display text-[clamp(4rem,12vw,10rem)]">Off the menu</h1>
        <p className="quiet mt-6">There is no page at this address.</p>
        <Link href="/search" className="btn mt-8">
          Search the menus
        </Link>
      </div>
      <Nigiri neta="tamago" className="w-full" />
    </div>
  );
}
