"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_LOCATION,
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
interface WeatherState {
  weather: CurrentWeather | null;
  loading: boolean;
  city: string | null;
}
const WeatherContext = createContext<WeatherState>({
  weather: null,
  loading: true,
  city: null,
});
export function WeatherProvider({ children }: { children: ReactNode }) {
  const [value, setValue] = useState<WeatherState>({
    weather: null,
    loading: true,
    city: null,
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
        const response = await fetch(LOCATION_URL, { signal });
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
      try {
        const place = await locate(controller.signal);
        city = place.city;
        const response = await fetch(weatherUrl(place), {
          signal: controller.signal,
          credentials: "omit",
        });
        if (!response.ok) throw new Error("Weather unavailable");
        const weather = parseWeather(await response.json());
        if (!disposed) setValue({ weather, loading: false, city });
      } catch {
        if (!disposed) setValue({ weather: null, loading: false, city });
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
export function MarseilleWeather() {
  const { weather, loading, city: detectedCity } = useContext(WeatherContext);
  const city = detectedCity ?? "Localisation…";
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
    ? `${city} : ${Math.round(weather.temperature)} °C, ${condition?.label}. Données de ${time}, Open-Meteo.`
    : loading
      ? `${city} : chargement de la météo, Open-Meteo.`
      : `${city} : météo indisponible. Open-Meteo.`;
  return (
    <a
      className="marseille-weather"
      data-weather-state={
        weather ? "current" : loading ? "loading" : "unavailable"
      }
      href="https://open-meteo.com/"
      target="_blank"
      rel="noopener noreferrer"
      title={label}
      aria-label={label}
    >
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
          {Math.round(weather.temperature)}°<span className="sr-only">C</span>
        </strong>
      ) : null}
    </a>
  );
}
