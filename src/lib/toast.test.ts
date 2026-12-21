import { beforeEach, describe, expect, it, vi } from "vitest";

const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("messages with an undo button", () => {
  let lib: typeof import("./toast");
  const page = new EventTarget();
  beforeEach(async () => {
    vi.resetModules();
    vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
    vi.stubGlobal("removeEventListener", page.removeEventListener.bind(page));
    lib = await import("./toast");
  });

  it("removes for good only when the message goes away", async () => {
    const remove = vi.fn(async () => {});
    const show = vi.fn();
    lib.removeLater("Removed it", show, remove);
    expect(remove).not.toHaveBeenCalled();
    lib.dismiss(1);
    await settle();
    expect(remove).toHaveBeenCalledExactlyOnceWith(false);
    page.dispatchEvent(new Event("pagehide"));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(show).not.toHaveBeenCalled();
  });

  it("removes when the page is left", () => {
    const remove = vi.fn(async () => {});
    lib.removeLater("Removed it", () => {}, remove);
    page.dispatchEvent(new Event("pagehide"));
    expect(remove).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("brings the thing back when removing fails", async () => {
    const show = vi.fn();
    lib.removeLater("Removed it", show, () => Promise.reject(new Error("offline")));
    lib.dismiss(1);
    await settle();
    expect(show).toHaveBeenCalledOnce();
  });

  it("finishes the oldest removal when messages pile up", () => {
    const remove = vi.fn(async () => {});
    lib.removeLater("First", () => {}, remove);
    for (const text of ["2", "3", "4"]) lib.toast(text);
    expect(remove).toHaveBeenCalledOnce();
  });
});
