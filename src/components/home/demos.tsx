import { Nigiri } from "@/components/art/nigiri";
import { TunaMap } from "@/components/art/tuna-map";
import { ayceTiers, getCut, getRestaurant, groups, items, pricePerPiece } from "@/lib/catalog";
import { formatDate, formatPrice, formatPriceShort } from "@/lib/format";

const toro = groups.find((g) => g.id === "toro")!;

export function NamesDemo() {
  return (
    <div>
      <TunaMap className="w-full" />
      <p className="mt-6 text-lg font-light">
        &ldquo;{toro.aliases.slice(0, 3).join("”, “")}&rdquo; all lead to {toro.cuts.map((id) => getCut(id).label).join(", ")}.
      </p>
    </div>
  );
}

const ORDERS = ["a-otoro-nigiri", "l-otoro-sashimi", "f-otoro-nigiri"].map((id) => items.find((i) => i.id === id)!);

export function PiecePriceDemo() {
  return (
    <table className="w-full text-left">
      <caption className="pb-4 text-left text-lg font-light">Otoro at three sample restaurants</caption>
      <thead className="text-sm text-muted">
        <tr>
          <th scope="col" className="pb-2 font-medium">Menu says</th>
          <th scope="col" className="pb-2 text-right font-medium">One piece</th>
        </tr>
      </thead>
      <tbody>
        {ORDERS.map((item) => (
          <tr key={item.id} className="border-t border-line">
            <td className="py-5 text-xl font-light">
              {formatPriceShort(item.price)} for {item.pieces}
              <span className="block text-sm text-muted">{getRestaurant(item.restaurantId).name}</span>
            </td>
            <td className="display tabular py-5 text-right text-[min(3.75rem,18.75vw)] text-akami">{formatPrice(pricePerPiece(item))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const premium = ayceTiers.find((t) => t.id === "h-reserve")!;

export function FinePrintDemo() {
  return (
    <div>
      <p className="text-lg font-light">
        {premium.name} at {getRestaurant(premium.restaurantId).name}
      </p>
      <p className="display mt-2 text-7xl text-glaze">{formatPriceShort(premium.price)}</p>
      <ul className="mt-6">
        {premium.includes.slice(0, 5).map(({ cut, limit }) => (
          <li key={cut} className="flex flex-wrap items-center justify-between gap-x-4 border-t border-line py-2">
            <span className="flex min-w-0 flex-1 basis-36 items-center gap-4 text-lg">
              <Nigiri neta={getCut(cut).neta} simple className="w-16 shrink-0" />
              {getCut(cut).label}
            </span>
            <span className="ml-auto text-glaze">{limit ? `${limit} pieces each` : "Unlimited"}</span>
          </li>
        ))}
        {premium.excludes.map((cut) => (
          <li key={cut} className="flex flex-wrap items-center justify-between gap-x-4 border-y border-line py-2 text-muted">
            <span className="flex min-w-0 flex-1 basis-36 items-center gap-4 text-lg">
              <Nigiri neta={getCut(cut).neta} simple className="w-16 shrink-0 opacity-50 grayscale" />
              {getCut(cut).label}
            </span>
            <span>Not included</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const cited = items.find((i) => i.id === "b-chutoro-nigiri")!;

export function CitationDemo() {
  return (
    <figure className="bg-shari px-6 py-10 sm:px-10">
      <blockquote className="text-2xl font-light leading-snug sm:text-3xl">{cited.menuText}</blockquote>
      <figcaption className="mt-8 border-t border-line pt-4 text-muted">
        Sample menu, {getRestaurant(cited.restaurantId).name}
        <span className="block">Last verified {formatDate(cited.lastVerified)}</span>
      </figcaption>
    </figure>
  );
}
