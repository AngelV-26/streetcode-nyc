import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeRailFeed, protobufFields } from '../lib/rail/decode.js';
import { normalizeRailSnapshot, createRailService, RAIL_FEEDS } from '../lib/rail/service.js';
import { railSystems, knownRailStation } from '../lib/rail/catalog.js';

const now = 1_797_965_000;
const concat = (...xs) => Uint8Array.from(xs.flatMap(x=>Array.from(x)));
const varint = x => { let n=BigInt(x),out=[];if(n<0n)n=BigInt.asUintN(64,n);do{let b=Number(n&127n);n>>=7n;out.push(b|(n?128:0));}while(n);return Uint8Array.from(out); };
const int = (field,value) => concat(varint(field*8),varint(value));
const msg = (field,value) => concat(varint(field*8+2),varint(value.length),value);
const str = (field,value) => msg(field,new TextEncoder().encode(value));
const float = (field,value) => {const b=new Uint8Array(4);new DataView(b.buffer).setFloat32(0,value,true);return concat(varint(field*8+5),b);};
const stop = (id,time,options={}) => concat(str(4,id),int(1,options.sequence??1),msg(3,concat(int(2,time),int(1,options.delay??0))),...(options.relation!==undefined?[int(5,options.relation)]:[]),msg(1005,concat(str(1,'7'),str(2,'Boarding'))));
const trip = (id='T1',options={}) => concat(str(1,id),str(5,options.routeId ?? '1'),...(options.startDate?[str(3,options.startDate)]:[]),...(options.startTime?[str(2,options.startTime)]:[]),...(options.cancel?[int(4,3)]:[]));
const update = (id='T1',options={})=>msg(3,concat(msg(1,trip(id,options)),...(options.stops || [stop('1',now+60),stop('2',now+300,{sequence:2}),stop('3',now+600,{sequence:3})]).map(s=>msg(2,s))));
const vehicle = (id='V1',time=now,options={})=>msg(4,concat(msg(1,trip(options.tripId || 'T1',options)),msg(2,concat(float(1,options.lat??40.75),float(2,options.lon??-73.98),float(3,120))),int(5,time),msg(8,concat(str(1,id),str(2,id)))));
const entity = (id,...parts)=>msg(2,concat(str(1,id),...parts));
const feed = (entities,options={})=>concat(msg(1,concat(str(1,options.version||'2.0'),int(3,options.timestamp??now),...(options.differential?[int(2,1)]:[]))),...entities);
const catalog={stations:new Map([['1',{id:'1',name:'Origin'}],['2',{id:'2',name:'Destination'}],['3',{id:'3',name:'Terminus'}]]),routes:new Map([['1',{id:'1',name:'Hudson',color:'#009B3A'}]]),trips:new Map()};

function normalize(decoded,at=now,station=null,failed=false){return normalizeRailSnapshot('mnr',decoded,now*1000,at,station,failed,catalog);}

test('rail parser reads official coordinates, railroad track and signed delays',()=>{
  const d=decodeRailFeed(feed([entity('T1',update('T1',{stops:[stop('1',now+60,{delay:-30}),stop('2',now+300,{sequence:2})]}),vehicle())]));
  assert.equal(d.vehicles[0].positionSource,'reported');assert.equal(d.vehicles[0].lat,40.75);
  assert.ok(Math.abs(d.vehicles[0].lon+73.98)<0.001);assert.equal(d.vehicles[0].bearing,120);
  const n=normalize(d);assert.equal(n.departures[0].delaySeconds,-30);assert.equal(n.departures[0].track,'7');assert.equal(n.departures[0].destination,'Destination');
});

test('Metro-North legacy version 1 and different vehicle trip IDs are supported',()=>{
  const d=decodeRailFeed(feed([entity('1563',update('internal-id'),vehicle('1563',now,{tripId:'train-number'}))],{version:'1'}));
  assert.equal(d.vehicles[0].tripId,'internal-id');assert.equal(d.vehicles[0].routeId,'1');
});

test('deleted and canceled entities and skipped/no-data stops never become boardable',()=>{
  const d=decodeRailFeed(feed([
    entity('deleted',int(2,1),update('deleted'),vehicle('deleted',now,{tripId:'deleted'})),
    entity('cancelled',update('cancelled',{cancel:true})),
    entity('cancelled-V',vehicle('cancelled',now,{tripId:'cancelled'})),
    entity('T1',update('T1',{stops:[stop('1',now+60,{relation:1}),stop('2',now+120,{relation:2})]}))
  ]));assert.equal(d.trips.length,1);assert.deepEqual(d.trips[0].stops,[]);assert.deepEqual(d.vehicles,[]);assert.deepEqual(normalize(d).departures,[]);
});

test('stale feed and failed refresh hide all realtime values rather than claiming live',()=>{
  const d=decodeRailFeed(feed([entity('T1',update(),vehicle())]));
  for(const n of [normalize(d,now+121),normalize(d,now,null,true),normalize({...d,sourceTimestamp:now+31})]){
    assert.equal(n.status,'stale');assert.deepEqual(n.departures,[]);assert.deepEqual(n.vehicles,[]);assert.ok(n.error);
  }
});

test('stale individual vehicle coordinates are omitted even in a fresh feed',()=>{
  const d=decodeRailFeed(feed([entity('T1',update(),vehicle('fresh')),entity('old',vehicle('old',now-121)),entity('future',vehicle('future',now+31)),entity('zero',vehicle('zero',now,{lat:0,lon:0}))]));
  const n=normalize(d);assert.equal(n.status,'live');assert.equal(n.vehicles.length,1);assert.equal(n.omittedStaleVehicles,2);assert.equal(n.departures.length,2);
});

test('station filtering and departure time window apply on every read',()=>{
  const d=decodeRailFeed(feed([entity('T1',update())]));
  assert.equal(normalize(d,now,'1').departures.length,1);
  assert.equal(normalize(d,now+61,'1').departures.length,0);
  assert.equal(normalize(d,now,'2').departures[0].stationName,'Destination');
});

test('malformed, unsupported and oversized feeds fail safely',()=>{
  assert.throws(()=>decodeRailFeed(new Uint8Array(8_000_001)),/oversized/);
  assert.throws(()=>decodeRailFeed(feed([],{differential:true})),/Differential/);
  assert.throws(()=>decodeRailFeed(feed([],{version:'99'})),/header/);
  assert.throws(()=>protobufFields(Uint8Array.from([10,9,1])),/Truncated/);
  assert.throws(()=>protobufFields(Uint8Array.from([13,1,2])),/Truncated/);
  assert.throws(()=>protobufFields(Uint8Array.from([0])),/Invalid/);
});

test('production registry has both supplied URLs, separate namespaces and valid real geometry',()=>{
  assert.match(RAIL_FEEDS.lirr,/lirr%2Fgtfs-lirr$/);assert.match(RAIL_FEEDS.mnr,/mnr%2Fgtfs-mnr$/);
  assert.equal(knownRailStation('lirr','1'),true);assert.equal(knownRailStation('mnr','1'),true);
  assert.notEqual(railSystems.lirr.stations.find(s=>s.id==='1').name,railSystems.mnr.stations.find(s=>s.id==='1').name);
  for(const system of Object.values(railSystems)) {
    assert.ok(system.stations.length>100);
    for(const shape of system.shapes){assert.ok(system.routes.some(r=>r.id===shape.routeId));assert.ok(shape.coordinates.length>1);for(const [lon,lat] of shape.coordinates){assert.ok(lon>-75&&lon<-71);assert.ok(lat>40&&lat<43);}}
  }
});

test('concurrent feed requests coalesce, cached times expire, and upstream failures are truthful',async()=>{
  let calls=0,time=now*1000,fail=false;
  const bytes=feed([entity('T1',update(),vehicle())]);
  const get=createRailService({now:()=>time,catalog:{lirr:catalog,mnr:catalog},fetchImpl:async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,10));if(fail)throw Error('network');return new Response(bytes);}});
  const values=await Promise.all([get('lirr','1'),get('lirr','2'),get('lirr')]);
  assert.equal(calls,1);assert.equal(values[0].departures.length,1);assert.equal(values[1].departures.length,1);
  time+=26_000;fail=true;
  assert.equal((await get('lirr')).status,'stale');assert.equal(calls,2);
  assert.equal((await get('lirr')).vehicles.length,0);assert.equal(calls,2);
  time+=11_000;fail=false;assert.equal((await get('lirr')).status,'live');assert.equal(calls,3);
  await assert.rejects(get('other'),/Unknown/);await assert.rejects(get('lirr','missing'),/Unknown/);
});

test('initial fetch failure and response size limit return an empty unavailable state',async()=>{
  for(const fetchImpl of [async()=>{throw Error('offline');},async()=>new Response('x',{headers:{'content-length':'8000001'}})]) {
    const get=createRailService({fetchImpl,now:()=>now*1000,catalog:{lirr:catalog,mnr:catalog}});
    const result=await get('mnr');assert.equal(result.status,'unavailable');assert.equal(result.sourceTimestamp,null);assert.deepEqual(result.departures,[]);assert.deepEqual(result.vehicles,[]);
  }
});

test('Metro-North destination lookup uses an unambiguous timetable train number with matching route',()=>{
  const d=decodeRailFeed(feed([entity('1563',update('internal-id'),vehicle('1563',now,{tripId:'train-number'}))],{version:'1'}));
  const matched={...catalog,byNumber:new Map([['1563',{routeId:'1',destination:'Official terminus',trainNumber:'1563'}]])};
  const n=normalizeRailSnapshot('mnr',d,now*1000,now,null,false,matched);
  assert.equal(n.departures[0].destination,'Official terminus');assert.equal(n.departures[0].destinationSource,'static-headsign');
  assert.equal(n.vehicles[0].destination,'Official terminus');
  matched.byNumber.set('1563',{routeId:'other',destination:'Wrong line'});
  const wrong=normalizeRailSnapshot('mnr',d,now*1000,now,null,false,matched);
  assert.equal(wrong.departures[0].destination,'Terminus');assert.equal(wrong.departures[0].destinationSource,'last-predicted-stop');
});


test('terminating trains are excluded even when provider duplicates an arrival as a departure',()=>{
  const d=decodeRailFeed(feed([entity('1563',update())]));
  const n=normalize(d,now,'3');
  assert.equal(n.status,'live');assert.deepEqual(n.departures,[]);
  assert.equal(normalize(d,now,'1').departures.length,1);
});


test('a partial update does not erase a boardable intermediate station with a known terminus',()=>{
  const d=decodeRailFeed(feed([entity('T1',update('T1',{stops:[stop('1',now+60),stop('2',now+180,{sequence:2})]}))]));
  const known={...catalog,trips:new Map([['T1',{routeId:'1',destination:'Terminus',trainNumber:'17'}]])};
  const board=normalizeRailSnapshot('lirr',d,now*1000,now,'2',false,known);
  assert.equal(board.departures.length,1);assert.equal(board.departures[0].destination,'Terminus');
});

test('NO_DATA at the terminus does not turn the preceding boarding station into the terminus',()=>{
  const d=decodeRailFeed(feed([entity('T1',update('T1',{stops:[stop('1',now+60),stop('2',now+180,{sequence:2}),stop('3',now+300,{sequence:3,relation:2})]}))]));
  const board=normalize(d,now,'2');assert.equal(board.departures.length,1);assert.equal(board.departures[0].destination,'Terminus');
});

test('a cancellation is scoped to its service date instead of canceling tomorrow too',()=>{
  const d=decodeRailFeed(feed([
    entity('today-canceled',update('T1',{startDate:'20261222',cancel:true})),
    entity('tomorrow',update('T1',{startDate:'20261223'})),
    entity('today-vehicle',vehicle('today',now,{startDate:'20261222'})),
    entity('tomorrow-vehicle',vehicle('tomorrow',now,{startDate:'20261223'})),
  ]));
  assert.equal(d.trips.length,1);assert.equal(d.trips[0].startDate,'20261223');assert.deepEqual(d.vehicles.map(v=>v.id),['tomorrow']);
});

test('vehicle route joins respect service dates when trip IDs repeat',()=>{
  const d=decodeRailFeed(feed([
    entity('day-one',update('T1',{startDate:'20261222',routeId:'1'})),
    entity('day-two',update('T1',{startDate:'20261223',routeId:'2'})),
    entity('vehicle',vehicle('current',now,{startDate:'20261222',routeId:''})),
    entity('ambiguous',vehicle('unknown-day',now,{routeId:''})),
  ]));
  const board=normalize(d);assert.equal(board.vehicles.find(v=>v.id==='current').routeId,'1');assert.equal(board.vehicles.find(v=>v.id==='unknown-day').routeId,'');
});

test('an exact static trip ID with a different route does not supply the wrong destination',()=>{
  const d=decodeRailFeed(feed([entity('T1',update())]));
  const changed={...catalog,trips:new Map([['T1',{routeId:'other-line',destination:'Wrong terminal',trainNumber:'17'}]])};
  const board=normalizeRailSnapshot('lirr',d,now*1000,now,'1',false,changed);
  assert.equal(board.departures[0].destination,'Terminus');assert.equal(board.departures[0].trainNumber,null);
});

test('a synchronous transport error does not permanently poison the in-flight cache',async()=>{
  let time=now*1000,calls=0;
  const get=createRailService({now:()=>time,catalog:{lirr:catalog,mnr:catalog},fetchImpl:()=>{calls++;if(calls===1)throw Error('setup failed');return Promise.resolve(new Response(feed([entity('T1',update())])));}});
  assert.equal((await get('lirr')).status,'unavailable');time+=11_000;
  assert.equal((await get('lirr')).status,'live');assert.equal(calls,2);
});


test('separately bundled handlers share data and coalesce requests without retaining old service functions',async()=>{
  let calls=0;
  const store={cache:new Map(),pending:new Map()};
  const options={store,catalog:{lirr:catalog,mnr:catalog},now:()=>now*1000,fetchImpl:async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,5));return new Response(feed([entity('T1',update())]));}};
  const first=createRailService(options),second=createRailService(options);
  const [a,b]=await Promise.all([first('lirr','1'),second('lirr','2')]);
  assert.equal(calls,1);assert.equal(a.departures[0].stationId,'1');assert.equal(b.departures[0].stationId,'2');
});

test('reported vehicles include upcoming arrivals and the terminal without changing the boarding list',()=>{
  const first=concat(stop('1',now+90),msg(2,int(2,now+60)));
  const d=decodeRailFeed(feed([entity('T1',update('T1',{startDate:'20261222',startTime:'12:00:00',stops:[first,stop('2',now+300,{sequence:2}),stop('3',now+600,{sequence:3})]}),vehicle('V1',now,{startDate:'20261222',startTime:'12:00:00'}))]));
  const n=normalize(d),v=n.vehicles[0];
  assert.equal(v.nextStop.stationName,'Origin');assert.equal(v.nextStop.time,now+60);
  assert.equal(v.nextStop.event,'arrival');assert.equal(v.nextStop.predictionTimestamp,now);
  assert.equal(v.upcomingStops.at(-1).terminal,true);assert.equal(v.upcomingStops.at(-1).stationId,'3');
  assert.ok(!n.departures.some(s=>s.stationId==='3'));
  assert.equal(n.departures[0].startDate,'20261222');assert.equal(n.departures[0].startTime,'12:00:00');
});

test('a dwelling vehicle uses its upcoming departure instead of a past arrival countdown',()=>{
  const dwell=concat(stop('1',now+40),msg(2,int(2,now-30)));
  const d=decodeRailFeed(feed([entity('T1',update('T1',{stops:[dwell,stop('2',now+300,{sequence:2})]}),vehicle())]));
  const s=normalize(d).vehicles[0].nextStop;
  assert.equal(s.event,'departure');assert.equal(s.time,now+40);assert.equal(s.atStation,true);
  assert.equal(s.arrivalTime,now-30);
  assert.equal(normalize(d,now+41).vehicles[0].nextStop.stationId,'2');
});

test('vehicle predictions remain empty when the matching service instance is ambiguous',()=>{
  const d=decodeRailFeed(feed([
    entity('day-one',update('T1',{startDate:'20261222',stops:[stop('1',now+60),stop('2',now+300,{sequence:2})]})),
    entity('day-two',update('T1',{startDate:'20261223',stops:[stop('2',now+180),stop('3',now+600,{sequence:2})]})),
    entity('unknown',vehicle('unknown',now)),entity('today',vehicle('today',now,{startDate:'20261222'})),
  ]));
  const n=normalize(d);
  assert.equal(n.vehicles.find(v=>v.id==='unknown').nextStop,null);
  assert.deepEqual(n.vehicles.find(v=>v.id==='unknown').upcomingStops,[]);
  assert.equal(n.vehicles.find(v=>v.id==='today').nextStop.stationId,'1');
});

test('vehicle predictions exclude skipped, expired, unknown and distant stops and remain bounded',()=>{
  const stops=[stop('missing',now+10),stop('1',now-1,{sequence:2}),stop('2',now+60,{sequence:3,relation:1}),stop('3',now+7201,{sequence:4})];
  const d=decodeRailFeed(feed([entity('T1',update('T1',{stops}),vehicle())]));
  assert.deepEqual(normalize(d).vehicles[0].upcomingStops,[]);
  const many=Array.from({length:20},(_,i)=>stop('1',now+60+i*30,{sequence:i+1}));
  const bounded=decodeRailFeed(feed([entity('T1',update('T1',{stops:many}),vehicle())]));
  assert.equal(normalize(bounded).vehicles[0].upcomingStops.length,8);
  assert.deepEqual(normalize(bounded,now+121).vehicles,[]);
});
