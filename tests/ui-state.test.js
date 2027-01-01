import test from "node:test";
import assert from "node:assert/strict";
import { panCameraUpdate, usableMapSize } from "../lib/transit/map-camera.js";
import { tripOptionKey, refreshedOptionIndex } from "../lib/transit/trip-options.js";
import { loadCommuteContext, readLocalCommutes } from "../lib/commutes/client-state.js";

test("queued map update survives pointer release and later gesture mutation", () => {
  let active = { x: 100, y: 50, cx: 680, cy: 520 };
  const point = { x: 120, y: 90 };
  const queued = panCameraUpdate(active, point);
  active.x = 999; point.y = 999; active = null;
  assert.deepEqual(queued({x:680,y:520,z:2}),{x:670,y:500,z:2});
});
test("map resize and pan never introduce invalid SVG geometry", () => {
  for (const pair of [[0,600],[400,0],[NaN,600],[400,Infinity],[-1,600]])
    assert.equal(usableMapSize(...pair),false);
  assert.equal(usableMapSize(390,440),true);
  const camera={x:680,y:520,z:0};
  assert.equal(panCameraUpdate({x:0,y:0,cx:680,cy:520},{x:10,y:5})(camera),camera);
});
test("refreshed alternatives retain the chosen route when ranking changes", () => {
  const a={legs:[{kind:'ride',route:'A',from:'1',to:'2',departure:100}]};
  const d={legs:[{kind:'ride',route:'D',from:'1',to:'2',departure:100}]};
  assert.equal(refreshedOptionIndex([d,a],tripOptionKey(d)),0);
  assert.equal(refreshedOptionIndex([a,d],tripOptionKey(d)),1);
  assert.equal(refreshedOptionIndex([{legs:[{...d.legs[0],departure:200}]}],tripOptionKey(d)),0);
  assert.equal(refreshedOptionIndex([a],tripOptionKey(d)),0);
});
const network={stations:[{id:'A'},{id:'B'}],complexes:[]};
const valid={id:'commute_123',name:'Work',from:'A',to:'B',days:[1],departureTime:'08:30',readyIn:3,preferredRoutes:['D'],enabled:true};
test("one corrupt or duplicate saved commute does not hide valid trips", () => {
  const result=readLocalCommutes(JSON.stringify([{...valid,from:'missing'},valid,valid,{...valid,id:'commute_456',name:'Home'}]),network);
  assert.deepEqual(result.commutes.map(c=>c.name),['Work','Home']);
  assert.equal(result.hadInvalid,true);
  assert.equal(readLocalCommutes('not-json',network).hadInvalid,true);
});
test("optional notification-service failure preserves local route checks but marks settings unknown", async () => {
  const result=await loadCommuteContext(async(path)=>{
    if(path==='/subway-map.json')return network;
    throw Error('Service unavailable');
  });
  assert.equal(result.network,network);
  assert.equal(result.deviceReady,false);
  assert.equal(result.config.available,false);
  assert.deepEqual(result.device.commutes,[]);
});
test("unconfigured notifications remain a known editable local-only state", async () => {
  const result=await loadCommuteContext(async(path)=>path==='/subway-map.json'?network:path.endsWith('/device')?{subscribed:false,commutes:[]}:{available:false});
  assert.equal(result.deviceReady,true);
  assert.equal(result.device.subscribed,false);
});
test("missing station reference remains a genuine commute-loading failure", async () => {
  await assert.rejects(loadCommuteContext(async()=>{throw Error('offline');}),/offline/);
});

test("malformed successful device payload stays read-only and cannot replace local commutes", async () => {
  for (const malformed of [null, {}, {subscribed:true,commutes:null}, {subscribed:true,commutes:[{...valid,from:'missing'}]}]) {
    const result = await loadCommuteContext(async path => path === '/subway-map.json' ? network : path.endsWith('/device') ? malformed : {available:true});
    assert.equal(result.deviceReady, false);
    assert.deepEqual(result.device.commutes, []);
  }
});
