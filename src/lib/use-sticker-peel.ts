"use client";

import { useCallback, useEffect, useRef, type PointerEvent } from "react";
import type { PeelArt, StickerPeel } from "@/lib/sticker-peel";
import { prefersReducedMotion } from "@/lib/settings-schema";

/**
 * Turns a floating tile into a sticker: hovering peels the sticker where the
 * pointer is, the fold following it around, holding peels the sticker off from that corner. Three.js loads on
 * the first hover; at rest the regular DOM tile shows and nothing renders.
 */
// Stacking order of the stickers, last picked on top. It stays within
// z-index 46–51, above the untouched ones (45) and under the overlays of the interface (55 and above).
const stack: HTMLElement[] = [];
function bringToTop(anchor: HTMLElement) {
  const index = stack.indexOf(anchor);
  if (index !== -1) stack.splice(index, 1);
  stack.push(anchor);
  stack.splice(0, Math.max(0, stack.length - 6));
  stack.forEach((element, order) => {
    element.style.zIndex = String(46 + order);
  });
}

export function useStickerPeel(held: boolean, enabled: boolean) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tile = useRef<HTMLSpanElement>(null);
  const peel = useRef<StickerPeel | null>(null);
  const loading = useRef<Promise<StickerPeel | null> | null>(null);
  const disposed = useRef(false);

  const ensure = useCallback(() => {
    if (peel.current) return Promise.resolve(peel.current);
    if (loading.current) return loading.current;
    if (prefersReducedMotion()) return Promise.resolve(null);
    loading.current = import("@/lib/sticker-peel").then(({ StickerPeel }) => {
      const element = canvas.current;
      const face = tile.current;
      if (!element || !face || disposed.current) return null;
      const anchor = element.closest("a");
      peel.current = new StickerPeel(element, face.offsetWidth, (idle) => {
        if (!anchor) return;
        if (idle) delete anchor.dataset.peeling;
        else anchor.dataset.peeling = "";
      });
      return peel.current;
    });
    return loading.current;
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
    const tilt = (parseFloat(getComputedStyle(face).rotate) || 0) * (Math.PI / 180);
    const x = dx * Math.cos(tilt) + dy * Math.sin(tilt);
    const y = -dx * Math.sin(tilt) + dy * Math.cos(tilt);
    const clamp = (value: number) => Math.max(-0.5, Math.min(0.5, value));
    return { x: clamp(x / side), y: clamp(-y / side) };
  }, []);

  const enter = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (!enabled) return;
      const point = locate(event);
      void ensure().then((sticker) => {
        if (!sticker || !point) return;
        capture(sticker);
        sticker.hover(point.x, point.y);
      });
    },
    [capture, enabled, ensure, locate],
  );

  const move = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (!enabled || !peel.current) return;
      const point = locate(event);
      if (point) peel.current.hover(point.x, point.y);
    },
    [enabled, locate],
  );

  const leave = useCallback(() => peel.current?.leave(), []);

  useEffect(() => {
    if (!enabled) return;
    // A sticker picked up is stuck back on top of the others.
    if (held) {
      const anchor = canvas.current?.closest("a");
      if (anchor) bringToTop(anchor);
    }
    if (held) void ensure().then((sticker) => sticker?.press());
    else peel.current?.release();
  }, [held, enabled, ensure]);

  // Fetch Three.js while the page is idle so the first hover answers at once.
  useEffect(() => {
    if (!enabled) return;
    const preload = () => void import("@/lib/sticker-peel");
    if (typeof window.requestIdleCallback === "function") {
      const id = requestIdleCallback(preload, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    const id = window.setTimeout(preload, 1500);
    return () => clearTimeout(id);
  }, [enabled]);

  // Back to floating icons (or unmounted): the sticker engine goes away.
  useEffect(() => {
    disposed.current = false;
    const anchor = tile.current?.closest("a");
    return () => {
      disposed.current = true;
      peel.current?.dispose();
      peel.current = null;
      loading.current = null;
      if (anchor) delete anchor.dataset.peeling;
    };
  }, [enabled]);

  return { canvas, tile, enter, move, leave };
}
