"use client";
import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

type Hsv = { h: number; s: number; v: number };

function hexToHsv(hex: string): Hsv {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const max = Math.max(r, g, b),
    d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}

function hsvToHex({ h, s, v }: Hsv) {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${[f(5), f(3), f(1)]
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const percent = (n: number) => `${Math.round(n * 100)} %`;

/**
 * Sélecteur de couleur : un carré saturation × luminosité et une réglette de
 * teinte. La teinte est gardée même quand la couleur passe au gris ou au noir,
 * pour ne pas sauter au rouge en revenant vers une couleur vive.
 */
export default function ColorPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  // La valeur peut changer ailleurs (réinitialisation, autre onglet) : on
  // repart d'elle dès qu'elle ne correspond plus à la position affichée.
  const shown = hsvToHex(hsv) === value ? hsv : hexToHsv(value);
  const area = useRef<HTMLDivElement>(null);

  function commit(next: Hsv) {
    setHsv(next);
    const hex = hsvToHex(next);
    if (hex !== value) onChange(hex);
  }
  function pick(event: PointerEvent<HTMLDivElement>) {
    const rect = area.current!.getBoundingClientRect();
    commit({
      h: shown.h,
      s: clamp((event.clientX - rect.left) / rect.width),
      v: clamp(1 - (event.clientY - rect.top) / rect.height),
    });
  }
  /** Flèches : gauche/droite pour la saturation, haut/bas pour la luminosité. */
  function nudge(event: KeyboardEvent<HTMLInputElement>) {
    const step = event.shiftKey ? 0.1 : 0.01;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    commit({
      h: shown.h,
      s: clamp(shown.s + move[0]),
      v: clamp(shown.v + move[1]),
    });
  }

  return (
    <div
      className="color-picker"
      style={
        {
          "--picker-hue": `hsl(${shown.h} 100% 50%)`,
          "--picker-color": value,
        } as CSSProperties
      }
    >
      {/* Le carré se manipule à la souris ou au doigt ; au clavier et pour
          les technologies d'assistance, deux réglettes indépendantes. */}
      <div
        ref={area}
        className="color-picker-area"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          pick(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            pick(event);
        }}
      >
        <span
          className="color-picker-thumb"
          style={{ left: `${shown.s * 100}%`, top: `${(1 - shown.v) * 100}%` }}
        />
        <input
          type="range"
          className="sr-only"
          aria-label={`${label} : saturation`}
          min={0}
          max={100}
          value={Math.round(shown.s * 100)}
          aria-valuetext={percent(shown.s)}
          onKeyDown={nudge}
          onChange={(event) =>
            commit({ ...shown, s: Number(event.currentTarget.value) / 100 })
          }
        />
        <input
          type="range"
          className="sr-only"
          aria-label={`${label} : luminosité`}
          min={0}
          max={100}
          value={Math.round(shown.v * 100)}
          aria-valuetext={percent(shown.v)}
          onKeyDown={nudge}
          onChange={(event) =>
            commit({ ...shown, v: Number(event.currentTarget.value) / 100 })
          }
        />
      </div>
      <input
        type="range"
        className="color-picker-hue"
        aria-label={`${label} : teinte`}
        min={0}
        max={359}
        value={Math.round(shown.h)}
        aria-valuetext={`${Math.round(shown.h)} degrés`}
        onChange={(event) =>
          commit({ ...shown, h: Number(event.currentTarget.value) })
        }
      />
    </div>
  );
}
