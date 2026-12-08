import { describe, expect, test } from "bun:test";
import {
  compareWithHome,
  distanceKm,
  HOME_LOCATION,
  parseWeather,
  SAME_CITY_KM,
  WEATHER_MAX_AGE_MS,
  weatherCondition,
} from "../../src/lib/weather";
const now = Date.UTC(2026, 10, 13, 14, 0);
const payload = {
  current: {
    temperature_2m: 17.6,
    weather_code: 61,
    is_day: 1,
    time: now / 1000,
  },
};
describe("current Marseille weather", () => {
  test("accepts a fresh complete response without changing temperature or code", () => {
    expect(parseWeather(payload, now)).toEqual({
      temperature: 17.6,
      code: 61,
      isDay: true,
      time: now,
    });
  });
  test("rejects stale data and malformed values instead of pretending it is live", () => {
    expect(parseWeather(payload, now + WEATHER_MAX_AGE_MS + 1)).toBeNull();
    for (const current of [
      null,
      {},
      { ...payload.current, temperature_2m: "17" },
      { ...payload.current, temperature_2m: NaN },
      { ...payload.current, is_day: 2 },
      { ...payload.current, time: "now" },
    ])
      expect(parseWeather({ current }, now)).toBeNull();
  });
  test("uses actual WMO conditions, and a moon for clear nights", () => {
    expect(weatherCondition(0, true).symbol).toBe("sun");
    expect(weatherCondition(0, false).symbol).toBe("moon");
    for (const [code, symbol] of [
      [2, "partly-cloudy"],
      [3, "cloud"],
      [48, "fog"],
      [65, "rain"],
      [86, "snow"],
      [95, "storm"],
    ] as const)
      expect(weatherCondition(code).symbol).toBe(symbol);
    expect(weatherCondition(999).label).toBe("Conditions inconnues");
  });
});

describe("home comparison easter egg", () => {
  const w = (temperature: number, code: number) => ({
    temperature,
    code,
    isDay: true,
    time: now,
  });
  test("a nicer sky wins whatever the temperature", () => {
    expect(compareWithHome(w(25, 61), w(14, 0))).toBe("better");
    expect(compareWithHome(w(10, 1), w(22, 3))).toBe("worse");
    expect(compareWithHome(w(10, 95), w(10, 45))).toBe("better");
  });
  test("under the same sky, temperature decides with a tie margin", () => {
    expect(compareWithHome(w(8, 61), w(16, 63))).toBe("better");
    expect(compareWithHome(w(20, 0), w(15, 2))).toBe("worse");
    expect(compareWithHome(w(15, 3), w(17, 3))).toBe("same");
  });
  test("visitors near Marseille count as neighbours", () => {
    const estaque = { city: "Marseille", latitude: 43.3606, longitude: 5.3128 };
    expect(distanceKm(HOME_LOCATION, estaque)).toBeLessThan(SAME_CITY_KM);
    const paris = { city: "Paris", latitude: 48.8566, longitude: 2.3522 };
    expect(distanceKm(HOME_LOCATION, paris)).toBeGreaterThan(SAME_CITY_KM);
  });
});
