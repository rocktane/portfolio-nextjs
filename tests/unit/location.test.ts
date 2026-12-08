import { describe, expect, test } from "bun:test";
import {
  DEFAULT_LOCATION,
  parseLocationResponse,
  parseVisitorLocation,
  weatherUrl,
} from "../../src/lib/weather";

describe("visitor location", () => {
  test("reads and decodes Vercel geolocation headers", () => {
    const headers = new Headers({
      "x-vercel-ip-city": "Saint-%C3%89tienne",
      "x-vercel-ip-latitude": "45.43",
      "x-vercel-ip-longitude": "4.39",
    });
    expect(parseVisitorLocation(headers)).toEqual({
      city: "Saint-Étienne",
      latitude: 45.43,
      longitude: 4.39,
    });
  });
  test("falls back to Marseille when headers are missing or invalid", () => {
    expect(parseVisitorLocation(new Headers())).toEqual(DEFAULT_LOCATION);
    expect(
      parseVisitorLocation(
        new Headers({
          "x-vercel-ip-city": "%E0%A4%A",
          "x-vercel-ip-latitude": "45",
          "x-vercel-ip-longitude": "4",
        }),
      ),
    ).toEqual(DEFAULT_LOCATION);
    expect(
      parseVisitorLocation(
        new Headers({
          "x-vercel-ip-city": "Nowhere",
          "x-vercel-ip-latitude": "200",
          "x-vercel-ip-longitude": "4",
        }),
      ),
    ).toEqual(DEFAULT_LOCATION);
    expect(parseLocationResponse({ city: 3 })).toEqual(DEFAULT_LOCATION);
  });
  test("builds the Open-Meteo URL from coordinates", () => {
    const url = weatherUrl({ city: "Lyon", latitude: 45.76, longitude: 4.84 });
    expect(url).toContain("latitude=45.76");
    expect(url).toContain("longitude=4.84");
  });
});
