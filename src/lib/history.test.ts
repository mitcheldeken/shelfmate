import { describe, expect, it, vi } from "vitest";
import { createHistory, createIds } from "./history";

/** A counter whose entries add and take away their own amount. */
function counter() {
  const h = createHistory();
  let value = 0;
  const add = (n: number, label = "add") => {
    value += n;
    return h.push({ label, undo: () => void (value -= n), redo: () => void (value += n) });
  };
  return { h, add, value: () => value };
}

describe("history", () => {
  it("takes changes back in reverse order and makes them again", async () => {
    const c = counter();
    c.add(1);
    c.add(10);
    await c.h.undo();
    expect(c.value()).toBe(1);
    await c.h.undo();
    expect(c.value()).toBe(0);
    await c.h.redo();
    await c.h.redo();
    expect(c.value()).toBe(11);
  });

  it("does nothing when there is nothing to undo or redo", async () => {
    const c = counter();
    await c.h.undo();
    await c.h.redo();
    expect(c.value()).toBe(0);
    expect(c.h.state()).toEqual({ undo: null, redo: null });
  });

  it("drops what was undone once a new change is made", async () => {
    const c = counter();
    c.add(1);
    c.add(10);
    await c.h.undo();
    c.add(100);
    expect(c.h.state().redo).toBeNull();
    await c.h.redo();
    expect(c.value()).toBe(101);
    await c.h.undo();
    await c.h.undo();
    expect(c.value()).toBe(0);
  });

  it("reports the next undo and redo, and tells listeners when they change", async () => {
    const c = counter();
    const heard = vi.fn();
    const stop = c.h.subscribe(heard);
    const before = c.h.state();
    expect(c.h.state()).toBe(before); // stable between changes
    c.add(1, "move");
    c.add(2, "delete");
    expect(c.h.state()).toEqual({ undo: "delete", redo: null });
    await c.h.undo();
    expect(c.h.state()).toEqual({ undo: "move", redo: "delete" });
    expect(heard).toHaveBeenCalledTimes(3);
    stop();
    await c.h.undo();
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it("runs steps one at a time, in the order asked, even when a step waits", async () => {
    const h = createHistory();
    const log: string[] = [];
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    h.push({ label: "a", undo: () => void log.push("undo a"), redo: () => void log.push("redo a") });
    h.push({ label: "b", undo: () => gate.then(() => void log.push("undo b")), redo: () => void log.push("redo b") });
    void h.undo(); // b: waits at the gate
    void h.undo(); // a: must not overtake it
    const done = h.redo();
    await Promise.resolve();
    expect(log).toEqual([]);
    release();
    await done;
    expect(log).toEqual(["undo b", "undo a", "redo a"]);
  });

  it("forgets an entry whose step fails, and carries on with the rest", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const c = counter();
    c.add(1);
    c.h.push({ label: "broken", undo: () => Promise.reject(new Error("gone")), redo: () => {} });
    await c.h.undo();
    expect(c.h.state()).toEqual({ undo: "add", redo: null });
    await c.h.undo();
    expect(c.value()).toBe(0);
    quiet.mockRestore();
  });

  it("drops an entry on request, and skips its step if one was waiting", async () => {
    const c = counter();
    const first = c.add(1);
    c.add(10);
    c.h.drop(first);
    await c.h.undo();
    await c.h.undo();
    expect(c.value()).toBe(1);

    const h = createHistory();
    const undo = vi.fn();
    let release = () => {};
    const kept = h.push({ label: "kept", undo, redo: () => {} });
    h.push({ label: "slow", undo: () => new Promise<void>((r) => (release = r)), redo: () => {} });
    void h.undo(); // slow: waits for its release
    const last = h.undo(); // kept: queued behind it
    await new Promise((r) => setTimeout(r));
    h.drop(kept);
    release();
    await last;
    expect(undo).not.toHaveBeenCalled();
  });

  it("keeps only the latest entries", async () => {
    const h = createHistory(2);
    const log: string[] = [];
    for (const label of ["a", "b", "c"]) h.push({ label, undo: () => void log.push(label), redo: () => {} });
    await h.undo();
    await h.undo();
    await h.undo();
    expect(log).toEqual(["c", "b"]);
  });
});

describe("ids", () => {
  it("returns an id nobody replaced", () => {
    expect(createIds().resolve("a")).toBe("a");
  });

  it("follows a row through every id it has had", () => {
    const ids = createIds();
    ids.alias("a", "a2"); // removed and put back
    expect(ids.resolve("a")).toBe("a2");
    ids.alias("a", "a3"); // and again: entries that saw a2 must land on a3 too
    expect(ids.resolve("a")).toBe("a3");
    expect(ids.resolve("a2")).toBe("a3");
    expect(ids.resolve("a3")).toBe("a3");
  });

  it("ignores an alias that would loop", () => {
    const ids = createIds();
    ids.alias("a", "a");
    ids.alias("a", "b");
    ids.alias("b", "a");
    expect(ids.resolve("a")).toBe("b");
    expect(ids.resolve("b")).toBe("b");
  });
});
