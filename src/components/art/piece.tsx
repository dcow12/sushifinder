import Image from "next/image";
import type { CutId } from "@/lib/types";

/** The size of every file in public/sushi, so nothing jumps while one loads. */
const WIDTH = 460;
const HEIGHT = 256;

/** One painted piece for each cut, made after the drawing of the same fish in nigiri.tsx. */
export function Piece({ cut, className = "", eager }: { cut: CutId; className?: string; eager?: boolean }) {
  return <Image src={`/sushi/${cut}.webp`} alt="" width={WIDTH} height={HEIGHT} unoptimized loading={eager ? "eager" : "lazy"} draggable={false} className={`pointer-events-none select-none ${className}`} />;
}
