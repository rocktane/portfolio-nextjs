import { type NextRequest } from "next/server";
import { parseVisitorLocation } from "@/lib/weather";

export const dynamic = "force-dynamic";

/** Approximate visitor location from Vercel's IP geolocation headers. */
export function GET(request: NextRequest) {
  return Response.json(parseVisitorLocation(request.headers), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
