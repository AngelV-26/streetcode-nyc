import stations from "../../../public/stations.json";
import { arrivals } from "../../../lib/transit/service.js";
import { subwayBoard, validateBoardRequest } from "../../../lib/regional-subway.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const stationId = params.get("station") ?? "L03";
  const direction = params.get("direction") ?? "N";
  let station;
  try {
    station = validateBoardRequest(stationId, direction, stations);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Invalid station." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const board = await subwayBoard({ station, direction, stations, loadFeed: arrivals });
    return Response.json(board, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({
      system: "subway", stationId, direction, status: "unavailable",
      sourceTimestamp: null, fetchedAt: null, ageSeconds: null,
      departures: [], vehicles: [], missingFeeds: [],
      error: "Subway data could not be loaded. Please try again shortly.",
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
