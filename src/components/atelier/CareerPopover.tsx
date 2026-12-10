"use client";
import { useEffect, type ReactNode } from "react";
import { Popover, PopoverContent } from "@/components/ui/popover";

/** A nonmodal property menu anchored to either the toolbar or a view chip. */
export default function CareerPopover({
  id,
  anchor,
  title,
  children,
  onClose,
}: {
  id: string;
  anchor: HTMLElement | null;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  // Un popover rendu déjà ouvert ne prend pas le focus (UI SDK) : on le place.
  useEffect(() => {
    const content = document.getElementById(id);
    (
      content?.querySelector<HTMLElement>('input[type="search"]') ??
      content?.querySelector<HTMLElement>("input, select, button")
    )?.focus({ preventScroll: true });
  }, [id]);
  return (
    <Popover
      open
      onOpenChange={(open, details) => {
        if (open) return;
        // Le bouton d'ouverture referme lui-même le panneau : ne pas le compter
        // comme un clic extérieur, sinon il le rouvrirait aussitôt.
        const target = details.event?.target;
        if (
          details.reason === "outside-press" &&
          target instanceof Node &&
          anchor?.contains(target)
        )
          return;
        onClose();
      }}
    >
      <PopoverContent
        id={id}
        className="notion-control-panel"
        aria-label={title}
        anchor={anchor}
        side="bottom"
        align="start"
        sideOffset={8}
        collisionPadding={8}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
