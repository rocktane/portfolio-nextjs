import { type NextRequest } from "next/server";
import { parseVisitorLocation, type VisitorLocation } from "@/lib/weather";

export const dynamic = "force-dynamic";

/** Approximate visitor location from Vercel's IP geolocation headers. */
/** Local testing only: `/?visiteur=paris` pretends the visitor is elsewhere. */
const DEV_VISITORS: Record<string, VisitorLocation> = {
  paris: { city: "Paris", latitude: 48.8566, longitude: 2.3522 },
  lille: { city: "Lille", latitude: 50.6292, longitude: 3.0573 },
  lyon: { city: "Lyon", latitude: 45.764, longitude: 4.8357 },
  nice: { city: "Nice", latitude: 43.7102, longitude: 7.262 },
  marseille: { city: "Marseille", latitude: 43.2965, longitude: 5.3698 },
};

export function GET(request: NextRequest) {
  const visitor = request.nextUrl.searchParams.get("visiteur") ?? "";
  const devVisitor =
    process.env.NODE_ENV === "development" &&
    Object.hasOwn(DEV_VISITORS, visitor)
      ? DEV_VISITORS[visitor]
      : undefined;
  return Response.json(devVisitor ?? parseVisitorLocation(request.headers), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
