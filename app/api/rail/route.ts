import { getRailSnapshot } from '../../../lib/rail/service.js';
import { knownRailStation, knownRailSystem } from '../../../lib/rail/catalog.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Official LIRR / Metro-North departures and reported vehicle coordinates.
 * Stations are scoped to a railroad; numeric IDs overlap between agencies.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const system = params.get('system') ?? 'lirr';
  const station = params.get('station');
  if (!knownRailSystem(system)) return Response.json({error:'Choose lirr or mnr.'},{status:400,headers:{'Cache-Control':'no-store'}});
  if (station !== null && !knownRailStation(system,station)) return Response.json({error:'Unknown station for this railroad.'},{status:400,headers:{'Cache-Control':'no-store'}});
  try {
    const result = await getRailSnapshot(system,station);
    return Response.json(result,{headers:{'Cache-Control':'no-store'}});
  } catch {
    return Response.json({system,stationId:station,status:'unavailable',sourceTimestamp:null,fetchedAt:null,ageSeconds:null,refreshSeconds:30,departures:[],vehicles:[],error:'Railroad data could not be loaded.'},{status:502,headers:{'Cache-Control':'no-store'}});
  }
}
