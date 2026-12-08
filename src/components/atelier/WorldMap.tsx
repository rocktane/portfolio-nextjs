"use client";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  countryName,
  countryShade,
  formatNumber,
  type CountryVisitors,
} from "@/lib/visitors";

type Shapes = typeof import("@/data/world-map");
// Tracés chargés à la première ouverture de la carte, puis gardés.
let shapesPromise: Promise<Shapes> | null = null;
const loadShapes = () => (shapesPromise ??= import("@/data/world-map"));

const LIST_SIZE = 8;
// Rayon des points des petits pays (même valeur que DOT_RADIUS du générateur).
const DOT_RADIUS = 3.5;

function CountryDetail({
  code,
  country,
}: {
  code: string;
  country?: CountryVisitors;
}) {
  return (
    <>
      <strong>{countryName(code)}</strong>
      {country ? (
        <>
          <span className="stats-map-total">
            {formatNumber(country.total)} visiteur
            {country.total > 1 ? "s" : ""}
          </span>
          <ul>
            {country.sites.map((site) => (
              <li key={site.id} data-slot={site.slot}>
                <span className="stats-swatch" aria-hidden="true" />
                {site.name}
                <span>{formatNumber(site.visitors)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <span className="stats-map-total">Aucun visiteur</span>
      )}
    </>
  );
}

// Pays visé par un élément de la carte (tracé ou point), s'il y en a un.
const codeAt = (target: EventTarget | null) =>
  target instanceof Element
    ? (target.closest<SVGElement>("[data-code]")?.dataset.code ?? null)
    : null;

// Pays sous le pointeur. Au doigt, Chrome peut attribuer l'appui au fond de la
// carte (correction de la zone touchée) : on cherche alors le pays sous le point.
const codeUnder = (event: PointerEvent) =>
  codeAt(event.target) ??
  codeAt(
    document
      .elementsFromPoint(event.clientX, event.clientY)
      .find((el) => el.closest(".stats-map") && codeAt(el)) ?? null,
  );

type Hover = {
  code: string;
  x: number;
  y: number;
  shift: string;
  // Touché du doigt (ou au stylet) : la bulle reste affichée jusqu'à un appui
  // sur un autre pays ou en dehors de la carte.
  pinned: boolean;
};

export default function WorldMap({
  countries,
  label,
  active,
  onReload,
}: {
  countries: CountryVisitors[] | null;
  label: string;
  // Vue affichée : les tracés ne sont chargés qu'à la première ouverture.
  active: boolean;
  // Après un échec de chargement, le navigateur garde le module en erreur :
  // seul un rechargement de la page permet de réessayer.
  onReload: () => void;
}) {
  const [wanted, setWanted] = useState(active);
  if (active && !wanted) setWanted(true);
  const [shapes, setShapes] = useState<Shapes | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    loadShapes().then(
      (s) => live && setShapes(s),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [wanted]);

  const byCode = useMemo(
    () => new Map((countries ?? []).map((c) => [c.code, c])),
    [countries],
  );
  const max = countries?.[0]?.total ?? 0;
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  // Vue masquée : plus de bulle.
  if (!active && hover) setHover(null);
  // Pays mis en avant depuis le classement.
  const [focus, setFocus] = useState<string | null>(null);
  const highlighted = hover?.code ?? focus;

  const pinned = hover?.pinned ?? false;
  useEffect(() => {
    if (!pinned) return;
    // Un appui terminé hors de la carte ferme la bulle ; sur la carte, c'est
    // onPointerUp qui choisit. Un glissement (pointercancel) ne change rien.
    const dismiss = (event: globalThis.PointerEvent) => {
      const target = event.target as Node | null;
      if (!svg.current?.contains(target)) setHover(null);
    };
    document.addEventListener("pointerup", dismiss);
    return () => document.removeEventListener("pointerup", dismiss);
  }, [pinned]);

  // Place la bulle près du point (x, y) du cadre : à côté, du côté où il reste
  // de la place ; sur une carte étroite (téléphone), au-dessous ou au-dessus.
  const place = (code: string, x: number, y: number, pinned: boolean) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return;
    const narrow = rect.width < 520;
    const dx = narrow
      ? "-50%"
      : x > rect.width * 0.6
        ? "calc(-100% - 14px)"
        : "14px";
    const dy = !narrow
      ? "-50%"
      : y < rect.height / 2
        ? "18px"
        : "calc(-100% - 18px)";
    setHover({
      code,
      x: narrow ? rect.width / 2 : x,
      y,
      shift: `${dx} ${dy}`,
      pinned,
    });
  };
  const placeAtPointer = (code: string, event: PointerEvent) => {
    const rect = box.current?.getBoundingClientRect();
    if (rect)
      place(
        code,
        event.clientX - rect.left,
        event.clientY - rect.top,
        event.pointerType !== "mouse",
      );
  };

  // Souris : la bulle suit le pointeur et disparaît hors des pays.
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType !== "mouse") return;
    const code = codeAt(event.target);
    if (code) placeAtPointer(code, event);
    else setHover(null);
  };
  // Doigt : la bulle s'ouvre à la fin d'un appui (un glissement pour faire
  // défiler la page se termine en pointercancel et ne change rien).
  const onPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === "mouse") return;
    const code = codeUnder(event);
    if (code) placeAtPointer(code, event);
    else setHover(null);
  };
  // Clavier : chaque pays ayant des visiteurs se parcourt avec Tab.
  const onFocus = (event: FocusEvent<SVGSVGElement>) => {
    const code = codeAt(event.target);
    const shape = shapes?.WORLD_COUNTRIES.find((s) => s.code === code);
    const matrix = svg.current?.getScreenCTM();
    const rect = box.current?.getBoundingClientRect();
    if (!code || !shape || !matrix || !rect) return;
    const point = new DOMPoint(shape.c[0], shape.c[1]).matrixTransform(matrix);
    place(code, point.x - rect.left, point.y - rect.top, false);
  };
  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === "Escape") setHover(null);
  };

  const loading = !countries;
  const listed = countries?.slice(0, LIST_SIZE) ?? [];
  const others = (countries?.length ?? 0) - listed.length;
  // Un seul élément focalisable par pays (Chypre a deux tracés).
  const focusable = new Set<string>();

  return (
    <>
      <div
        className="stats-map"
        ref={box}
        aria-busy={!shapes && !failed}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse" && !pinned) setHover(null);
        }}
      >
        {!shapes && !failed && (
          <span className="sr-only" role="status">
            Chargement de la carte…
          </span>
        )}
        {failed && !shapes && (
          <div className="stats-map-error" role="status">
            La carte n’a pas pu être chargée.
            <button type="button" onClick={onReload}>
              Réessayer
            </button>
          </div>
        )}
        {shapes && (
          <svg
            ref={svg}
            viewBox={`0 0 ${shapes.WORLD_WIDTH} ${shapes.WORLD_HEIGHT}`}
            preserveAspectRatio="xMidYMid meet"
            role="group"
            aria-label={label}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onFocus={onFocus}
            onBlur={() => !pinned && setHover(null)}
            onKeyDown={onKeyDown}
          >
            {shapes.WORLD_COUNTRIES.map(({ code, d }, i) => {
              if (!d) return null;
              const country = byCode.get(code);
              return (
                <path
                  key={i}
                  d={d}
                  data-code={code}
                  className={
                    (country ? "stats-map-hit" : "stats-map-land") +
                    (highlighted === code ? " is-active" : "")
                  }
                  style={
                    country
                      ? ({
                          "--shade": `${Math.round(25 + countryShade(country.total, max) * 75)}%`,
                        } as CSSProperties)
                      : undefined
                  }
                />
              );
            })}
            {/* Pays trop petits pour être visés (Singapour, Malte…) : un point
                s'ils ont des visiteurs. Les territoires sans contour propre (La
                Réunion…) gardent toujours le leur, neutre sans visiteur. */}
            {shapes.WORLD_COUNTRIES.map(({ code, c, small, d }, i) => {
              const country = byCode.get(code);
              if (!small || (!country && d)) return null;
              return (
                <circle
                  key={`dot-${i}`}
                  cx={c[0]}
                  cy={c[1]}
                  r={DOT_RADIUS}
                  data-code={code}
                  className={
                    (country ? "stats-map-hit" : "stats-map-land") +
                    " stats-map-dot" +
                    (highlighted === code ? " is-active" : "")
                  }
                  style={
                    country
                      ? ({
                          "--shade": `${Math.round(25 + countryShade(country.total, max) * 75)}%`,
                        } as CSSProperties)
                      : undefined
                  }
                />
              );
            })}
            {/* Accès clavier : un repère invisible par pays ayant des visiteurs. */}
            {shapes.WORLD_COUNTRIES.map(({ code, c }) => {
              const country = byCode.get(code);
              if (!country || focusable.has(code)) return null;
              focusable.add(code);
              return (
                <circle
                  key={`focus-${code}`}
                  cx={c[0]}
                  cy={c[1]}
                  r={0.5}
                  data-code={code}
                  className="stats-map-focus"
                  tabIndex={0}
                  role="img"
                  aria-label={`${countryName(code)} : ${formatNumber(country.total)} visiteur${country.total > 1 ? "s" : ""}`}
                />
              );
            })}
          </svg>
        )}
        {hover && countries && (
          <div
            className="stats-tooltip stats-map-tooltip"
            role="status"
            style={{
              left: hover.x,
              top: hover.y,
              translate: hover.shift,
            }}
          >
            <CountryDetail code={hover.code} country={byCode.get(hover.code)} />
          </div>
        )}
      </div>
      <div className="stats-map-footer">
        <div className="stats-map-scale" aria-hidden={!max}>
          <span>{max ? 1 : "–"}</span>
          <i />
          <span>{max ? formatNumber(max) : "–"}</span>
          <span className="sr-only"> visiteurs par pays</span>
        </div>
        <ol className="stats-countries" aria-label="Pays les plus représentés">
          {loading
            ? Array.from({ length: 4 }, (_, i) => (
                <li key={i} aria-hidden="true">
                  <span className="stats-skeleton stats-skeleton-country" />
                </li>
              ))
            : listed.map((country) => (
                <li
                  key={country.code}
                  tabIndex={0}
                  onPointerEnter={() => setFocus(country.code)}
                  onPointerLeave={() => setFocus(null)}
                  onFocus={() => setFocus(country.code)}
                  onBlur={() => setFocus(null)}
                >
                  <span className="stats-country-name">
                    {countryName(country.code)}
                  </span>
                  <span className="stats-country-value">
                    {formatNumber(country.total)}
                  </span>
                  <div className="stats-legend-card stats-country-card">
                    <CountryDetail code={country.code} country={country} />
                  </div>
                </li>
              ))}
          {!loading && others > 0 && (
            <li className="stats-countries-more">
              + {others} autre{others > 1 ? "s" : ""} pays
            </li>
          )}
          {!loading && listed.length === 0 && (
            <li className="stats-countries-more">
              Aucun pays connu sur cette période.
            </li>
          )}
        </ol>
      </div>
    </>
  );
}
