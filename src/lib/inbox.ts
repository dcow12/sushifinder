"use client";

import { useSyncExternalStore } from "react";
import type { components } from "./api-schema";
import { visitorApi } from "./visitor";

export type Inbox = components["schemas"]["Inbox"];
export type InboxEntry = components["schemas"]["InboxEntry"];

interface InboxState {
  inbox: Inbox | null;
  offline: boolean;
}

const INITIAL: InboxState = { inbox: null, offline: false };
let state = INITIAL;
const listeners = new Set<() => void>();

function set(next: InboxState) {
  state = next;
  listeners.forEach((listener) => listener());
}

export async function refreshInbox(): Promise<void> {
  try {
    set({ inbox: await visitorApi<Inbox>("/inbox"), offline: false });
  } catch {
    set({ ...state, offline: true });
  }
}

export async function markRead(ids?: string[]): Promise<void> {
  set({ inbox: await visitorApi<Inbox>("/inbox/read", "POST", { ids: ids ?? null }), offline: false });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The inbox, shared by the header count and the alerts page. */
export const useInbox = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => INITIAL,
  );
