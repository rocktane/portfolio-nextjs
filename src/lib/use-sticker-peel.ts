"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type PointerEvent,
} from "react";
import type { PeelArt, StickerPeel } from "@/lib/sticker-peel";
import { useSettings } from "@/lib/settings";

/**
 * Turns a floating tile into a sticker: hovering peels the sticker where the
 * pointer is, the fold following it around; holding peels it off from there,
 * and dragging lifts it off whole. Three.js loads only in sticker mode; at
 * rest the regular DOM tile shows and nothing renders.
 */

// Stacking order of the stickers, last picked on top. It stays within
// z-index 46–51, above the untouched ones (45) and under the overlays of the
// interface (55 and above).
const stack: HTMLElement[] = [];
function restack() {
  stack.splice(0, Math.max(0, stack.length - 6));
  stack.forEach((element, order) => {
    element.style.zIndex = String(46 + order);
  });
}
function bringToTop(anchor: HTMLElement) {
  unstack(anchor);
  stack.push(anchor);
  restack();
}
function unstack(anchor: HTMLElement) {
  const index = stack.indexOf(anchor);
  if (index === -1) return;
  stack.splice(index, 1);
  anchor.style.removeProperty("z-index");
  restack();
}

const REDUCE = "(prefers-reduced-motion: reduce)";
function subscribeReduce(listener: () => void) {
  const media = matchMedia(REDUCE);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

/** Sticker mode, unless motion is reduced (setting or system). */
export function useStickerMode() {
  const settings = useSettings();
  const systemReduce = useSyncExternalStore(
    subscribeReduce,
    () => matchMedia(REDUCE).matches,
    () => false,
  );
  return (
    settings.homeIcons === "stickers" && !settings.reduceMotion && !systemReduce
  );
}

type Point = { x: number; y: number };

export function useStickerPeel(held: boolean, enabled: boolean) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tile = useRef<HTMLSpanElement>(null);
  const peel = useRef<StickerPeel | null>(null);
  const loading = useRef<Promise<StickerPeel | null> | null>(null);
  const failed = useRef(false);
  // Latest gesture, kept while Three.js loads so a late engine follows it.
  const pointer = useRef<Point | null>(null);
  const holding = useRef(false);
  const pressedAt = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  // The link lives in a portal: found at first use, not at mount.
  const anchorRef = useRef<HTMLAnchorElement | null>(null);
  holding.current = held;

  const ensure = useCallback(() => {
    if (peel.current) return Promise.resolve(peel.current);
    if (loading.current) return loading.current;
    if (failed.current) return Promise.resolve(null);
    const pending = import("@/lib/sticker-peel")
      .then(({ StickerPeel }) => {
        const element = canvas.current;
        const face = tile.current;
        // Turned off (or unmounted) while loading.
        if (!element || !face || loading.current !== pending) return null;
        const anchor = element.closest("a");
        anchorRef.current = anchor;
        peel.current = new StickerPeel(element, face.offsetWidth, (idle) => {
          if (!anchor) return;
          if (idle) delete anchor.dataset.peeling;
          else anchor.dataset.peeling = "";
        });
        return peel.current;
      })
      .catch(() => {
        // No WebGL: the regular tile stays, for this visit.
        failed.current = true;
        return null;
      })
      .finally(() => {
        if (loading.current === pending) loading.current = null;
      });
    loading.current = pending;
    return pending;
  }, []);

  /** Copies the live tile (colours, logo, theme) onto the sticker. */
  const capture = useCallback((sticker: StickerPeel) => {
    const face = tile.current;
    if (!face) return;
    const style = getComputedStyle(face);
    const logo =
      Array.from(face.querySelectorAll("img")).find(
        (img) => getComputedStyle(img).display !== "none",
      ) ?? null;
    const side = face.offsetWidth;
    const dark = document.documentElement.dataset.theme === "dark";
    const art: PeelArt = {
      face: style.backgroundColor,
      border: style.borderTopColor,
      back: dark ? "#e4e8e4" : "#e6e5df",
      shadow: dark ? "#000000" : "#10291f",
      logo,
      logoBox: logo
        ? {
            x: logo.offsetLeft / side,
            y: logo.offsetTop / side,
            width: logo.offsetWidth / side,
            height: logo.offsetHeight / side,
          }
        : { x: 0, y: 0, width: 0, height: 0 },
    };
    sticker.resize(side);
    sticker.setTilt(parseFloat(style.rotate) || 0);
    sticker.setArt(art);
  }, []);

  /** Pointer in sticker space (-0.5…0.5, y up), undoing the tile's tilt. */
  const locate = useCallback((event: PointerEvent<HTMLElement>) => {
    const face = tile.current;
    const box = face?.parentElement?.getBoundingClientRect();
    if (!face || !box) return null;
    const side = face.offsetWidth;
    const dx = event.clientX - (box.left + box.width / 2);
    const dy = event.clientY - (box.top + box.height / 2);
    const tilt =
      (parseFloat(getComputedStyle(face).rotate) || 0) * (Math.PI / 180);
    const x = dx * Math.cos(tilt) + dy * Math.sin(tilt);
    const y = -dx * Math.sin(tilt) + dy * Math.cos(tilt);
    const clamp = (value: number) => Math.max(-0.5, Math.min(0.5, value));
    return { x: clamp(x / side), y: clamp(-y / side) };
  }, []);

  /** Starts the engine, then follows the gesture as it is by then. */
  const start = useCallback(() => {
    void ensure().then((sticker) => {
      if (!sticker) return;
      capture(sticker);
      // Follow where the pointer is now, if it is still over the sticker.
      if (pointer.current) sticker.hover(pointer.current.x, pointer.current.y);
    });
  }, [capture, ensure]);

  const enter = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (!enabled) return;
      pointer.current = locate(event);
      start();
    },
    [enabled, locate, start],
  );

  const down = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (!enabled) return;
      pressedAt.current = { x: event.clientX, y: event.clientY };
      dragged.current = false;
    },
    [enabled],
  );

  const move = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (!enabled) return;
      const point = locate(event);
      pointer.current = point;
      // Same threshold as the drag: moving it lifts it off whole at once.
      const from = pressedAt.current;
      if (
        holding.current &&
        from &&
        Math.hypot(event.clientX - from.x, event.clientY - from.y) >= 5
      )
        dragged.current = true;
      const sticker = peel.current;
      // Sticker mode turned back on under the pointer: start it here.
      if (!sticker) {
        if (point && !loading.current) start();
        return;
      }
      if (point) sticker.hover(point.x, point.y);
      if (dragged.current) sticker.detach();
    },
    [enabled, locate, start],
  );

  const leave = useCallback(() => {
    pointer.current = null;
    peel.current?.leave();
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const anchor = canvas.current?.closest("a");
    if (anchor) anchorRef.current = anchor;
    // A sticker picked up is stuck back on top of the others.
    if (held && anchor) bringToTop(anchor);
    if (held) {
      void ensure().then((sticker) => {
        // Released before Three.js was ready: nothing to peel.
        if (!sticker || !holding.current) return;
        // Held before any hover drew it: copy the tile first.
        capture(sticker);
        sticker.press();
        // Already dragged while it loaded: off whole at once.
        if (dragged.current) sticker.detach();
      });
    } else {
      pressedAt.current = null;
      dragged.current = false;
      peel.current?.release();
    }
  }, [capture, held, enabled, ensure]);

  // Fetch Three.js while the page is idle so the first hover answers at once.
  useEffect(() => {
    if (!enabled) return;
    // A failed preload is retried, and handled, by the first hover.
    const preload = () => void import("@/lib/sticker-peel").catch(() => {});
    if (typeof window.requestIdleCallback === "function") {
      const id = requestIdleCallback(preload, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    const id = window.setTimeout(preload, 1500);
    return () => clearTimeout(id);
  }, [enabled]);

  // Back to floating icons (or unmounted): the sticker engine goes away, and
  // the tile leaves the stickers' stacking order.
  useEffect(() => {
    if (!enabled) return;
    const session = anchorRef;
    return () => {
      peel.current?.dispose();
      peel.current = null;
      loading.current = null;
      const anchor = session.current;
      if (anchor) {
        delete anchor.dataset.peeling;
        unstack(anchor);
      }
    };
  }, [enabled]);

  return { canvas, tile, enter, down, move, leave };
}
