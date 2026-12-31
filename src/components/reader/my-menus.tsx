import { useRef } from "react";
import { formatAgo } from "@/lib/format";
import { countOf, type ImportSummary } from "./types";

export function MyMenus({
  menus,
  onOpen,
  onRemove,
}: {
  menus: ImportSummary[];
  onOpen: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section className="mt-24 md:mt-32">
      <h2 ref={heading} tabIndex={-1} className="display outline-none text-section">Your menus</h2>
      <ul className="mt-8 border-t border-soy">
        {menus.map((menu) => {
          const name = menu.restaurant?.name ?? menu.label;
          return (
            <li key={menu.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line py-5">
              <div className="min-w-0 flex-1 basis-60">
                <h3 className="text-2xl font-light wrap-anywhere">{name}</h3>
                <p className="mt-1 text-muted">
                  {menu.restaurant
                    ? `${countOf(menu.lines, menu.packages)}, ${menu.restaurant.distanceMi} mi, read ${formatAgo(menu.createdAt, new Date())}`
                    : `Read ${formatAgo(menu.createdAt, new Date())}, not saved yet`}
                </p>
              </div>
              {!menu.restaurant && (
                <button type="button" className="chip min-h-11" onClick={() => onOpen(menu.id)}>
                  Finish checking
                  {/* Every unsaved menu has one, so a list of buttons says which menu each is for. */}
                  <span className="sr-only">: {name}</span>
                </button>
              )}
              <button
                type="button"
                className="chip min-h-11"
                aria-label={`Remove ${name}`}
                onClick={() => {
                  heading.current?.focus({ preventScroll: true });
                  onRemove(menu.id);
                }}
              >
                Remove
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
