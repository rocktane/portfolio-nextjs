"use client";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import {
  compareWithHome,
  DEFAULT_LOCATION,
  distanceKm,
  HOME_LOCATION,
  SAME_CITY_KM,
  type HomeVerdict,
  LOCATION_URL,
  parseLocationResponse,
  parseWeather,
  weatherUrl,
  WEATHER_REFRESH_MS,
  type VisitorLocation,
  weatherCondition,
  type CurrentWeather,
  type WeatherSymbol,
} from "@/lib/weather";
import { useSettings } from "@/lib/settings";

/** Température dans l’unité choisie dans les Réglages (Open-Meteo répond en °C). */
function useTemperature() {
  const { temperatureUnit } = useSettings();
  const fahrenheit = temperatureUnit === "fahrenheit";
  return {
    unit: fahrenheit ? "F" : "C",
    format: (celsius: number) =>
      Math.round(fahrenheit ? (celsius * 9) / 5 + 32 : celsius),
  };
}
interface WeatherState {
  weather: CurrentWeather | null;
  loading: boolean;
  city: string | null;
  location: VisitorLocation | null;
}
const WeatherContext = createContext<WeatherState>({
  weather: null,
  loading: true,
  city: null,
  location: null,
});
export function WeatherProvider({ children }: { children: ReactNode }) {
  const [value, setValue] = useState<WeatherState>({
    weather: null,
    loading: true,
    city: null,
    location: null,
  });
  useEffect(() => {
    let disposed = false,
      inFlight = false,
      lastAttempt = 0;
    let controller: AbortController | undefined;
    let location: VisitorLocation | null = null;
    async function locate(signal: AbortSignal) {
      if (location) return location;
      try {
        const visitor =
          process.env.NODE_ENV === "development"
            ? new URLSearchParams(window.location.search).get("visiteur")
            : null;
        const response = await fetch(
          visitor
            ? `${LOCATION_URL}?visiteur=${encodeURIComponent(visitor)}`
            : LOCATION_URL,
          { signal },
        );
        location = response.ok
          ? parseLocationResponse(await response.json())
          : DEFAULT_LOCATION;
      } catch {
        if (signal.aborted) throw new Error("Aborted");
        location = DEFAULT_LOCATION;
      }
      return location;
    }
    async function refresh() {
      if (inFlight || document.visibilityState === "hidden") return;
      inFlight = true;
      lastAttempt = Date.now();
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 8000);
      let city: string | null = location?.city ?? null;
      let place: VisitorLocation | null = location;
      try {
        place = await locate(controller.signal);
        city = place.city;
        // Publish the place before the weather: the easter egg waits on it.
        const located = place;
        if (!disposed)
          setValue((value) => ({ ...value, city, location: located }));
        const response = await fetch(weatherUrl(place), {
          signal: controller.signal,
          credentials: "omit",
        });
        if (!response.ok) throw new Error("Weather unavailable");
        const weather = parseWeather(await response.json());
        if (!disposed)
          setValue({ weather, loading: false, city, location: place });
      } catch {
        if (!disposed)
          setValue({ weather: null, loading: false, city, location: place });
      } finally {
        clearTimeout(timeout);
        inFlight = false;
      }
    }
    const visible = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastAttempt >= WEATHER_REFRESH_MS
      )
        void refresh();
    };
    void refresh();
    const interval = setInterval(() => void refresh(), WEATHER_REFRESH_MS);
    document.addEventListener("visibilitychange", visible);
    return () => {
      disposed = true;
      controller?.abort();
      clearInterval(interval);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  return (
    <WeatherContext.Provider value={value}>{children}</WeatherContext.Provider>
  );
}
function WeatherIcon({
  symbol,
  isDay = true,
}: {
  symbol: WeatherSymbol;
  isDay?: boolean;
}) {
  const cloud = (
    <path d="M7 18a4 4 0 1 1 .5-8 5 5 0 0 1 9.7 1.4A3.5 3.5 0 1 1 18 18Z" />
  );
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-weather-icon={symbol}
    >
      {symbol === "sun" ? (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </>
      ) : symbol === "moon" ? (
        <path d="M20 14A8.5 8.5 0 0 1 10 4a8.5 8.5 0 1 0 10 10Z" />
      ) : symbol === "fog" ? (
        <>
          <path d="M3 9h18M5 13h14M3 17h18" />
        </>
      ) : (
        <>
          {symbol === "partly-cloudy" ? (
            isDay ? (
              <>
                <path d="M4 3v2M1 8h2M8 3 7 5" />
                <circle cx="6" cy="8" r="3.5" />
              </>
            ) : (
              <path d="M8 3a4 4 0 0 0 0 8 4 4 0 0 1-2-7" />
            )
          ) : null}
          {cloud}
          {symbol === "rain" ? (
            <path d="m8 21-1 2m6-2-1 2m6-2-1 2" />
          ) : symbol === "snow" ? (
            <path d="M8 22h.1M13 21h.1M18 22h.1" />
          ) : symbol === "storm" ? (
            <path d="m13 15-3 5h4l-2 4" />
          ) : null}
        </>
      )}
    </svg>
  );
}
function LocationIcon() {
  return (
    <svg
      className="weather-location-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
      <path d="M12 2v3m0 14v3M2 12h3m14 0h3" />
    </svg>
  );
}
/** Home weather is only fetched once someone opens the easter egg. */
let homeRequest: {
  at: number;
  promise: Promise<CurrentWeather | null>;
} | null = null;
function fetchHomeWeather() {
  if (homeRequest && Date.now() - homeRequest.at < WEATHER_REFRESH_MS)
    return homeRequest.promise;
  const promise = fetch(weatherUrl(HOME_LOCATION), {
    credentials: "omit",
    signal: AbortSignal.timeout(8000),
  })
    .then((response) => (response.ok ? response.json() : null))
    .then((payload) => (payload ? parseWeather(payload) : null))
    .catch(() => null);
  homeRequest = { at: Date.now(), promise };
  void promise.then((weather) => {
    if (!weather) homeRequest = null;
  });
  return promise;
}
const stickerLabels: Record<HomeVerdict, string> = {
  better: "Il fait meilleur chez moi",
  same: "Match nul, ou presque",
  worse: "Pour une fois, il fait meilleur chez vous",
};
const stickerFills: Record<HomeVerdict, string> = {
  better: "#f3c35b",
  same: "#e9d9b6",
  worse: "#a9c0d3",
};
function WeatherSticker({ mood }: { mood: HomeVerdict }) {
  return (
    <svg
      className="weather-sticker"
      data-mood={mood}
      viewBox="0 0 40 40"
      role="img"
      aria-label={stickerLabels[mood]}
    >
      <circle cx="20" cy="20" r="19" fill="#fff" />
      <circle cx="20" cy="20" r="15.5" fill={stickerFills[mood]} />
      <g
        fill="none"
        stroke="#193e32"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {mood === "better" ? (
          <path d="M13 22a7.5 7.5 0 0 0 14 0M13.5 16.5q1.5-2 3 0M23.5 16.5q1.5-2 3 0" />
        ) : mood === "worse" ? (
          <path d="M13.5 27a7.5 7.5 0 0 1 13 0" />
        ) : (
          <path d="M14 25q3-2 6 0t6 0" />
        )}
      </g>
      {mood !== "better" && (
        <g fill="#193e32">
          <circle cx="15" cy="17" r="1.1" />
          <circle cx="25" cy="17" r="1.1" />
        </g>
      )}
      {mood === "worse" && (
        <path d="M26 20q2 3 0 4.5q-2-1.5 0-4.5z" fill="#4d84b8" />
      )}
    </svg>
  );
}
/** Only rendered once the visitor is located outside Marseille. */
function HomeCard({
  open,
  visitor,
}: {
  open: boolean;
  visitor: CurrentWeather | null;
}) {
  const needsHome = open;
  const [home, setHome] = useState<{
    weather: CurrentWeather | null;
    loading: boolean;
  }>({ weather: null, loading: true });
  useEffect(() => {
    if (!needsHome) return;
    let active = true;
    const load = () =>
      void fetchHomeWeather().then((weather) => {
        if (active) setHome({ weather, loading: false });
      });
    load();
    // The shared cache decides when to refetch; checking every minute keeps
    // an open card within a minute of the cache's 15-minute lifetime.
    const interval = setInterval(load, 60_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [needsHome]);
  const pending = home.loading;
  const weather = home.weather;
  const temperature = useTemperature();
  const condition = weather
    ? weatherCondition(weather.code, weather.isDay)
    : null;
  const mood = visitor && weather ? compareWithHome(visitor, weather) : null;
  return (
    <div className="weather-home">
      <span className="weather-symbol">
        <WeatherIcon
          symbol={condition?.symbol ?? "cloud"}
          isDay={weather?.isDay}
        />
      </span>
      <span className="weather-copy">
        <span className="weather-city">Marseille</span>
        <span className="weather-home-tag">
          {pending
            ? "Chargement…"
            : weather
              ? "chez moi"
              : "Météo indisponible"}
        </span>
        {condition && !pending ? (
          <span className="sr-only">{condition.label}</span>
        ) : null}
      </span>
      <span className="weather-home-reading">
        {mood && <WeatherSticker mood={mood} />}
        {weather ? (
          <strong>
            {temperature.format(weather.temperature)}°
            <span className="sr-only">{temperature.unit}</span>
          </strong>
        ) : null}
      </span>
    </div>
  );
}
export function MarseilleWeather() {
  const {
    weather,
    loading,
    city: detectedCity,
    location,
  } = useContext(WeatherContext);
  // Tied to the page it was opened on, so navigating closes it.
  const pathname = usePathname();
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    // Forget it on navigation, so Back then Forward doesn't reopen it.
    setLastPath(pathname);
    setOpenPath(null);
  }
  // Visitors already in Marseille have nothing to compare: no easter egg,
  // and none either until we know where the visitor is.
  const local = !location || distanceKm(location, HOME_LOCATION) < SAME_CITY_KM;
  const open = openPath === pathname && !local;
  const [opened, setOpened] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // "click", not "pointerdown": the sidebar slides back down on close, and
    // closing before the click lands would move links out from under it.
    const close = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpenPath(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenPath(null);
    };
    // Folding the sidebar hides the widget: close rather than reopen later.
    const folded = new MutationObserver(() => {
      if (document.documentElement.dataset.sidebar === "collapsed")
        setOpenPath(null);
    });
    folded.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-sidebar"],
    });
    document.addEventListener("click", close);
    document.addEventListener("keydown", escape);
    return () => {
      folded.disconnect();
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const city = detectedCity ?? "Localisation…";
  const temperature = useTemperature();
  const condition = weather
    ? weatherCondition(weather.code, weather.isDay)
    : null;
  const time = weather
    ? new Intl.DateTimeFormat("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(weather.time)
    : null;
  const label = weather
    ? `${city} : ${temperature.format(weather.temperature)} °${temperature.unit}, ${condition?.label}. Données de ${time}, Open-Meteo.`
    : loading
      ? `${city} : chargement de la météo, Open-Meteo.`
      : `${city} : météo indisponible. Open-Meteo.`;
  const state = weather ? "current" : loading ? "loading" : "unavailable";
  const reading = (
    <>
      <span className="weather-symbol">
        <WeatherIcon
          symbol={condition?.symbol ?? "cloud"}
          isDay={weather?.isDay}
        />
      </span>
      <span className="weather-copy">
        <span className="weather-city">
          <LocationIcon />
          <span className="weather-city-name">{city}</span>
        </span>
        <span className="weather-condition">
          {condition?.label ?? (loading ? "Chargement…" : "Météo indisponible")}
        </span>
      </span>
      {weather ? (
        <strong>
          {temperature.format(weather.temperature)}°
            <span className="sr-only">{temperature.unit}</span>
        </strong>
      ) : null}
    </>
  );
  if (local)
    return (
      <div className="weather-egg">
        <div
          className="marseille-weather"
          data-weather-state={state}
          role="img"
          title={label}
          aria-label={label}
        >
          {reading}
        </div>
      </div>
    );
  return (
    <div ref={root} className="weather-egg" data-open={open || undefined}>
      <button
        type="button"
        className="marseille-weather"
        data-weather-state={state}
        aria-expanded={open}
        aria-controls={panelId}
        title={label}
        aria-label={label}
        onClick={() => {
          setOpenPath(open ? null : pathname);
          setOpened(true);
        }}
      >
        {reading}
      </button>
      <div
        className="weather-egg-panel"
        id={panelId}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="weather-egg-inner">
          <div className="weather-vs" aria-hidden="true">
            <span>vs</span>
          </div>
          {opened && <HomeCard open={open} visitor={weather} />}
        </div>
      </div>
    </div>
  );
}
