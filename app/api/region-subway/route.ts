import stations from "../../../public/stations.json";
import mapData from "../../../public/subway-map.json";
import { arrivals, rawFeed } from "../../../lib/transit/service.js";
import { subwayBoard, createSubwayMapLoader, validateBoardRequest } from "../../../lib/regional-subway.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Map work has its own cache and endpoint mode so a slow unrelated feed cannot
// hold up a rider's station arrivals. No rider data is stored in this cache.
const loadMap = createSubwayMapLoader({ mapData, loadRawFeed: rawFeed });

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.get("map") === "only") {
    const map = await loadMap();
    return Response.json({ system: "subway", ...map }, { headers: { "Cache-Control": "no-store" } });
  }
  const stationId = params.get("station") ?? "L03";
  const direction = params.get("direction") ?? "N";
  const includeMap = params.get("map") === "1";
  let station;
  try {
    station = validateBoardRequest(stationId, direction, stations);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Invalid station." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const [board, map] = await Promise.all([
      subwayBoard({ station, direction, stations, loadFeed: arrivals }),
      includeMap ? loadMap() : null,
    ]);
    return Response.json(map ? { ...board, ...map } : board, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({
      system: "subway", stationId, direction, status: "unavailable",
      sourceTimestamp: null, fetchedAt: null, ageSeconds: null,
      departures: [], vehicles: [], missingFeeds: [],
      error: "Subway data could not be loaded. Please try again shortly.",
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
