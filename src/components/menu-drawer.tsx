"use client";

import { useRef, useState } from "react";
import { NAV } from "@/lib/nav";
import { NavLink } from "./nav-link";

const LINKS = [{ href: "/", label: "Home", note: "Start with a craving" }, ...NAV];

export function MenuDrawer() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => dialog.current?.close();

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
        className="group flex h-11 items-center gap-[min(0.75rem,3vw)] rounded-md bg-soy px-[min(1rem,4vw)] font-medium text-blush transition-colors hover:bg-akami"
      >
        Menu
        <span aria-hidden="true" className="flex w-4 flex-col gap-1">
          <span className="h-0.5 w-full bg-current transition-transform group-hover:translate-x-1" />
          <span className="h-0.5 w-full bg-current transition-transform group-hover:-translate-x-1" />
        </span>
      </button>

      <dialog
        ref={dialog}
        className="drawer on-dark"
        aria-label="Menu"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className="flex min-h-full flex-col justify-between gap-12 px-6 pb-8 pt-4 sm:px-10">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={close}
              className="h-11 rounded-md bg-blush px-4 font-medium text-soy transition-colors hover:bg-chutoro"
            >
              Close
            </button>
          </div>
          <nav aria-label="All pages">
            <ul className="dim-list flex flex-col gap-5">
              {LINKS.map((item) => (
                <li key={item.href}>
                  <NavLink href={item.href} onClick={close} className="group block">
                    <span className="display block text-[2.75rem] decoration-[0.06em] underline-offset-[0.14em] transition-colors group-hover:text-chutoro group-data-current:underline">
                      {item.label}
                    </span>
                    <span className="mt-1 block text-chutoro">
                      {item.note}
                      <span aria-hidden="true" className="hidden group-data-current:inline">. You are here</span>
                    </span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <p className="max-w-xs text-sm text-chutoro">
            Restaurants, prices and dates on this site are sample data.
          </p>
        </div>
      </dialog>
    </>
  );
}
