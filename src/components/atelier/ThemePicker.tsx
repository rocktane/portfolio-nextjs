"use client";
import {
  effectiveSettings,
  effectiveTheme,
  prefersReducedMotion,
  useEffectiveTheme,
} from "@/lib/settings";
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { usePathname } from "next/navigation";
import {
  applyTheme,
  readThemePreference,
  saveThemePreference,
  subscribeTheme,
  type ThemePreference,
} from "@/lib/theme";
import { Button } from "@/components/ui/button";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import Icon, { type IconName } from "./Icon";
const options: { value: ThemePreference; label: string; icon: IconName }[] = [
  { value: "light", label: "Clair", icon: "sun" },
  { value: "system", label: "Système", icon: "monitor" },
  { value: "dark", label: "Sombre", icon: "moon" },
];
export default function ThemePicker() {
  // Le thème en vigueur, aperçu de la page Réglages compris ; un choix ici
  // reste enregistré directement et remplace cet aperçu.
  const preference = useEffectiveTheme();
  // Suit le mode du système et les autres onglets.
  useEffect(() => subscribeTheme(() => {}), []);
  const transition = useRef<ViewTransition | null>(null);
  const generation = useRef(0);
  const pathname = usePathname();
  useEffect(() => {
    applyTheme(effectiveTheme());
  }, [pathname]);
  function choose(next: ThemePreference, origin: HTMLElement) {
    const version = ++generation.current;
    const root = document.documentElement;
    const rect = origin.getBoundingClientRect();
    const apply = () => {
      if (version === generation.current)
        flushSync(() => saveThemePreference(next));
    };
    transition.current?.skipTransition();
    // Same radial View Transition as Exo; no animation for reduced-motion
    // users or when the visitor turned it off in the settings.
    if (
      !document.startViewTransition ||
      !effectiveSettings().radialThemeTransition ||
      prefersReducedMotion() ||
      !rect
    ) {
      apply();
      return;
    }
    const x = rect.left + rect.width / 2,
      y = rect.top + rect.height / 2;
    const radius = Math.hypot(
      Math.max(x, innerWidth - x),
      Math.max(y, innerHeight - y),
    );
    const previous = root.dataset.theme;
    const resolved =
      next === "dark" ||
      (next === "system" && matchMedia("(prefers-color-scheme: dark)").matches)
        ? "dark"
        : "light";
    if (previous === resolved) {
      apply();
      return;
    }
    const view = document.startViewTransition(apply);
    transition.current = view;
    void view.ready
      .then(() => {
        root.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${radius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 450,
            easing: "ease-in-out",
            pseudoElement: "::view-transition-new(root)",
          },
        );
      })
      .catch(() => {
        applyTheme(effectiveTheme());
      });
    void view.finished
      .catch(() => {})
      .finally(() => {
        if (transition.current === view) transition.current = null;
      });
  }
  const selected = options.findIndex((option) => option.value === preference);
  const current = options[selected] ?? options[1];
  const next = options[(selected + 1) % options.length];
  return (
    <>
      <Button
        variant="plain"
        className="theme-cycle"
        aria-label={`Thème : ${current.label}. Passer au thème ${next.label.toLowerCase()}`}
        title={`Thème : ${current.label}`}
        onClick={(event) => choose(next.value, event.currentTarget)}
      >
        <Icon name={current.icon} />
      </Button>
      <SegmentedControl
        className="theme-toggle"
        aria-label="Thème"
        loop
        value={preference}
        onKeyDown={(event) => {
          // UI SDK ne gère pas Début et Fin dans un groupe radio : on les garde.
          if (event.key !== "Home" && event.key !== "End") return;
          event.preventDefault();
          const option = options[event.key === "Home" ? 0 : options.length - 1];
          const item = event.currentTarget.querySelector<HTMLElement>(
            `[data-value="${option.value}"]`,
          );
          if (!item) return;
          item.focus();
          choose(option.value, item);
        }}
        onValueChange={(value, details) => {
          if (!value) return;
          const origin =
            (details.event?.target as Element | null)?.closest<HTMLElement>(
              '[data-slot="segmented-control-item"]',
            ) ??
            document.querySelector<HTMLElement>(
              `.theme-toggle [data-value="${value}"]`,
            );
          if (origin) choose(value as ThemePreference, origin);
        }}
      >
        <SegmentedControlIndicator />
        {options.map((option) => (
          <SegmentedControlItem
            key={option.value}
            value={option.value}
            data-value={option.value}
            aria-label={option.label}
            title={option.label}
            onClick={(event) => {
              // Déjà affiché en aperçu (page Réglages) mais pas enregistré :
              // le groupe ne signale aucun changement, on enregistre ici.
              if (
                option.value === preference &&
                option.value !== readThemePreference()
              )
                choose(option.value, event.currentTarget);
            }}
          >
            <Icon name={option.icon} />
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </>
  );
}
