/** Verify the running regional app against real endpoint contracts.
 * node scripts/regional-smoke.mjs [http://127.0.0.1:4173] [--require-live]
 * node scripts/regional-smoke.mjs --direct --require-live
 * Direct mode runs the actual route GET handlers using Node's TypeScript
 * stripper. It is useful when the managed preview's loopback is isolated.
 * This does not start or stop the managed preview and never writes production data.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { createRailService, RAIL_FEEDS } from '../lib/rail/service.js';
import { decodeRailFeed } from '../lib/rail/decode.js';
import { readSubwayMap } from '../lib/client/regional-data.js';

const base = process.argv.find(arg => /^https?:\/\//.test(arg)) || process.env.REGIONAL_SMOKE_URL || 'http://127.0.0.1:4173';
const requireLive = process.argv.includes('--require-live');
const direct = process.argv.includes('--direct');
const directHandlers = new Map();
async function loadHandler(relative) {
  const file = new URL(relative,import.meta.url);
  const source = await readFile(file,'utf8');
  // Node executes the same GET handler after removing only TypeScript syntax.
  // Resolve its relative imports from the original file, then supply JSON
  // attributes required by native Node (Next's bundler adds that support).
  let javascript = stripTypeScriptTypes(source,{mode:'strip'});
  javascript = javascript.replace(/from (["'])(\.[^"']+)\1/g,(_match,quote,path)=>`from ${quote}${new URL(path,file).href}${quote}`);
  javascript = javascript.replace(/from (["'])([^"']+\.json)\1\s*;/g,(_match,quote,path)=>`from ${quote}${path}${quote} with { type: 'json' };`);
  return import('data:text/javascript;base64,'+Buffer.from(javascript).toString('base64'));
}
async function directRequest(path) {
  const url = new URL(path,base);
  if(url.pathname==='/rail-data.json') return new Response(await readFile(new URL('../public/rail-data.json',import.meta.url)),{headers:{'content-type':'application/json'}});
  const route = url.pathname==='/api/rail' ? '../app/api/rail/route.ts' : url.pathname==='/api/region-subway' ? '../app/api/region-subway/route.ts' : null;
  assert.ok(route,`No direct route mapping: ${url.pathname}`);
  if(!directHandlers.has(route)) directHandlers.set(route,await loadHandler(route));
  return directHandlers.get(route).GET(new Request(url));
}
const results = [];
async function request(path, expected=200) {
  const response = direct ? await directRequest(path) : await fetch(new URL(path,base),{signal:AbortSignal.timeout(45_000),cache:'no-store'});
  assert.equal(response.status,expected,path);
  const body = await response.json();
  return {response,body};
}
function success(name, detail={}) {const result={check:name,...detail};results.push(result);console.log('PASS',JSON.stringify(result));}
function validateBoard(board, system, station, response) {
  assert.equal(board.system,system);assert.equal(board.stationId,station);
  assert.ok(['live','partial','stale','unavailable'].includes(board.status));
  assert.ok(Array.isArray(board.departures));assert.ok(Array.isArray(board.vehicles));
  assert.match(response.headers.get('cache-control')||'',/no-store/);
  const now = Date.now()/1000, ageLimit=system==='subway'?90:120;
  if(board.status==='live'||board.status==='partial') {
    assert.ok(Number.isFinite(board.sourceTimestamp));
    assert.ok(now-board.sourceTimestamp<=ageLimit+5,'fresh feed timestamp');
    assert.ok(board.sourceTimestamp-now<=35,'future feed timestamp');
    let previous=0;
    for(const departure of board.departures) {
      assert.equal(departure.stationId,station);assert.equal(typeof departure.tripId,'string');
      assert.equal(typeof departure.destination,'string');assert.ok(departure.destination.length);
      assert.ok(Number.isFinite(departure.time));assert.ok((departure.departure??departure.time)>=now-5,'expired departure');
      assert.ok(departure.time>=previous,'departure order');previous=departure.time;
      if(system==='subway') assert.ok(departure.stopId.endsWith(board.direction));
      else {
        assert.equal(typeof departure.routeName,'string');
        assert.ok(departure.trainNumber===null||typeof departure.trainNumber==='string');
        assert.ok(departure.delaySeconds===null||Number.isFinite(departure.delaySeconds));
      }
    }
    for(const vehicle of board.vehicles) {
      assert.equal(vehicle.positionSource,'reported');assert.ok(vehicle.lat>40&&vehicle.lat<43);
      assert.ok(vehicle.lon>-75&&vehicle.lon<-71);assert.ok(Number.isFinite(vehicle.timestamp));
      assert.ok(now-vehicle.timestamp<=125,'stale individual position');assert.ok(vehicle.timestamp-now<=35);
      assert.ok(['vehicle','feed'].includes(vehicle.timestampSource));
    }
  } else {
    assert.deepEqual(board.departures,[],'no stale countdowns');assert.deepEqual(board.vehicles,[],'no stale vehicles');
    assert.equal(typeof board.error,'string');assert.ok(board.error.length);
  }
  if(system==='subway') assert.deepEqual(board.vehicles,[],'subway predictions are not GPS positions');
  if(requireLive) assert.ok(board.status==='live'||board.status==='partial',`${system} feed is not live`);
}

try {
  const {body:catalog}=await request('/rail-data.json');
  assert.ok(catalog.systems.lirr.stations.length>100);assert.ok(catalog.systems.mnr.stations.length>100);
  assert.notEqual(catalog.systems.lirr.stations.find(s=>s.id==='1').name,catalog.systems.mnr.stations.find(s=>s.id==='1').name,'rail IDs must remain namespaced');
  success('official station catalogue and separate agency IDs');
  const cases=[['subway','631','/api/region-subway?station=631&direction=N'],['lirr','237','/api/rail?system=lirr&station=237'],['mnr','1','/api/rail?system=mnr&station=1']];
  for(const [system,station,path] of cases) {
    const {body,response}=await request(path);validateBoard(body,system,station,response);
    success(`${system} departure and location contract`,{status:body.status,departures:body.departures.length,vehicles:body.vehicles.length,sourceTimestamp:body.sourceTimestamp});
  }
  const {body:map,response:mapResponse}=await request('/api/region-subway?map=only');
  readSubwayMap(map);
  assert.match(mapResponse.headers.get('cache-control')||'',/no-store/);
  assert.equal(map.stationId,undefined,'map loading must not depend on a station');
  if(requireLive) assert.ok(['live','partial'].includes(map.mapStatus),'subway map is not live');
  const mapNow=Date.now()/1000;
  for(const vehicle of map.vehicles) {
    assert.equal(vehicle.positionSource,'estimated','subway locations must not be presented as GPS');
    assert.ok(mapNow-vehicle.timestamp<=95,'expired subway estimate');
    assert.ok(vehicle.timestamp<=mapNow+35,'future subway source timestamp');
    if(vehicle.motion) assert.ok(vehicle.motion.expiresAt>mapNow-5,'expired movement');
  }
  success('independent subway map validates and expires estimates',{
    status:map.mapStatus,vehicles:map.vehicles.length,
    movingEstimates:map.vehicles.filter(v=>v.motion).length,
    routes:[...new Set(map.vehicles.map(v=>v.routeId))].sort(),
    missingFeeds:map.mapMissingFeeds,
  });
  for(const path of ['/api/rail?system=amtrak','/api/rail?system=mnr&station=not-a-station','/api/rail?system=lirr&station=','/api/region-subway?station=nope','/api/region-subway?station=631&direction=E']) {
    const {body}=await request(path,400);assert.equal(typeof body.error,'string');success('invalid input rejected',{path});
  }
  // Test stale behavior with the actual provider payload, but an isolated clock
  // and fetch dependency. Never alter a running app cache or use a fake live URL.
  for(const system of ['lirr','mnr']) {
    let bytes;
    try {const r=await fetch(RAIL_FEEDS[system],{signal:AbortSignal.timeout(15_000)});assert.ok(r.ok);bytes=new Uint8Array(await r.arrayBuffer());}
    catch(error) {if(requireLive)throw error;console.log('SKIP',system,'raw feed unavailable for recorded-payload age test');continue;}
    const decoded=decodeRailFeed(bytes);let clock=decoded.sourceTimestamp*1000,fail=false;
    const get=createRailService({now:()=>clock,fetchImpl:async()=>{if(fail)throw Error('isolated network failure');return new Response(bytes);}});
    const first=await get(system);assert.equal(first.status,'live');
    clock+=121_000;const old=await get(system);assert.equal(old.status,'stale');assert.deepEqual(old.departures,[]);assert.deepEqual(old.vehicles,[]);
    clock+=26_000;fail=true;const failed=await get(system);assert.equal(failed.status,'stale');assert.deepEqual(failed.departures,[]);assert.deepEqual(failed.vehicles,[]);
    success(`${system} recorded official payload expires safely and refresh failure hides live values`);
  }
  console.log(JSON.stringify({ok:true,checks:results.length,mode:direct?'direct route handlers':'HTTP',base:direct?null:base,requireLive},null,2));
} catch(error) {
  console.error('FAIL',error instanceof Error?error.message:error);process.exitCode=1;
}
