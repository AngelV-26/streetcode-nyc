import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { knownRailStation } from '../lib/rail/catalog.js';

// Exercise the actual source GET handlers without opening a server. Next's
// bundler supports bare JSON imports; native Node requires the attribute below.
async function routeModule(relative) {
  const file = new URL(relative,import.meta.url);
  let source = stripTypeScriptTypes(await readFile(file,'utf8'),{mode:'strip'});
  source = source.replace(/from (["'])(\.[^"']+)\1/g,(_,q,path)=>`from ${q}${new URL(path,file).href}${q}`);
  source = source.replace(/from (["'])([^"']+\.json)\1\s*;/g,(_,q,path)=>`from ${q}${path}${q} with { type: 'json' };`);
  return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
}

test('invalid and explicitly empty API parameters are rejected before touching upstream feeds',async()=>{
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = () => {upstreamCalls++;throw Error('Unexpected upstream request');};
  try {
    const rail = await routeModule('../app/api/rail/route.ts');
    const subway = await routeModule('../app/api/region-subway/route.ts');
    for (const [handler,path] of [
      [rail,'/api/rail?system='],
      [rail,'/api/rail?system=toString'],
      [rail,'/api/rail?system=lirr&station='],
      [rail,'/api/rail?system=mnr&station=missing'],
      [subway,'/api/region-subway?station='],
      [subway,'/api/region-subway?station=631&direction='],
      [subway,'/api/region-subway?station=631&direction=north'],
    ]) {
      const response = await handler.GET(new Request('https://streetcode.invalid'+path));
      assert.equal(response.status,400,path);
      assert.equal(response.headers.get('cache-control'),'no-store');
      assert.equal(typeof (await response.json()).error,'string');
    }
    assert.equal(upstreamCalls,0);
  } finally {globalThis.fetch=originalFetch;}
});

test('station validation never treats object prototype names as a railroad',()=>{
  for(const system of ['__proto__','constructor','toString','not-a-system']) assert.equal(knownRailStation(system,'1'),false);
});
