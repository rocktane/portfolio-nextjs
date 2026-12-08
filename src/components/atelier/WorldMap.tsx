"use client";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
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

export default function WorldMap({
  countries,
  label,
}: {
  countries: CountryVisitors[] | null;
  label: string;
}) {
  const [shapes, setShapes] = useState<Shapes | null>(null);
  useEffect(() => {
    let live = true;
    loadShapes().then((s) => live && setShapes(s));
    return () => {
      live = false;
    };
  }, []);

  const byCode = useMemo(
    () => new Map((countries ?? []).map((c) => [c.code, c])),
    [countries],
  );
  const max = countries?.[0]?.total ?? 0;
  const box = useRef<HTMLDivElement>(null);
  // Pays survolé sur la carte, avec la position du pointeur dans le cadre.
  // `pinned` : touché du doigt (ou au stylet), la bulle reste affichée jusqu'à
  // un appui sur un autre pays ou en dehors de la carte.
  const [hover, setHover] = useState<{
    code: string;
    x: number;
    y: number;
    shift: string;
    pinned: boolean;
  } | null>(null);
  const pinned = hover?.pinned ?? false;
  useEffect(() => {
    if (!pinned) return;
    const dismiss = (event: globalThis.PointerEvent) => {
      const target = event.target as Element | null;
      const onCountry =
        target instanceof SVGPathElement &&
        target.hasAttribute("data-code") &&
        box.current?.contains(target);
      if (!onCountry) setHover(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [pinned]);
  // Pays mis en avant depuis la liste.
  const [focus, setFocus] = useState<string | null>(null);
  const highlighted = hover?.code ?? focus;

  const track = (code: string, event: PointerEvent) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    // À côté du pointeur, du côté où il reste de la place ; sur une carte
    // étroite (téléphone), au-dessous ou au-dessus pour ne pas la couvrir.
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
      pinned: event.pointerType !== "mouse",
    });
  };

  const loading = !shapes || !countries;
  const listed = countries?.slice(0, LIST_SIZE) ?? [];
  const others = (countries?.length ?? 0) - listed.length;

  return (
    <>
      <div
        className="stats-map"
        ref={box}
        aria-busy={loading}
        onPointerLeave={(event) => {
          // Au doigt, lever le doigt « quitte » aussi la carte : on garde la bulle.
          if (event.pointerType === "mouse") setHover(null);
        }}
      >
        {loading && (
          <span className="sr-only" role="status">
            Chargement de la carte…
          </span>
        )}
        {shapes && (
          <svg
            viewBox={`0 0 ${shapes.WORLD_WIDTH} ${shapes.WORLD_HEIGHT}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={label}
          >
            {shapes.WORLD_COUNTRIES.map(({ code, d }, i) => {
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
                  onPointerMove={(event) => {
                    if (event.pointerType === "mouse") track(code, event);
                  }}
                  onPointerDown={(event) => track(code, event)}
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
