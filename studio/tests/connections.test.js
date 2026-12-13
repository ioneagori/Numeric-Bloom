import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, PRESETS, connectionOrder, sampleShape, projectFromJSON } from '../src/shape.js';
const points=PRESETS.gesture.map(([x,y],id)=>({x,y,id}));
test('random connections visit every point without mutating the editable list',()=>{
 const before=structuredClone(points),settings={...DEFAULTS,randomConnections:true};
 const ordered=connectionOrder(points,settings);
 assert.deepEqual(points,before);assert.equal(ordered.length,points.length);assert.equal(new Set(ordered).size,points.length);
 assert.deepEqual(ordered.map(p=>p.id).sort((a,b)=>a-b),points.map(p=>p.id));
 assert.notDeepEqual(ordered,points);assert.equal(DEFAULTS.randomConnections,true);assert.deepEqual(connectionOrder(points,{...DEFAULTS,randomConnections:false}),points);
});
test('a shuffle is stable under shape adjustments and changes with its seed',()=>{
 const settings={...DEFAULTS,randomConnections:true};
 const ids=s=>connectionOrder(points,s).map(p=>p.id);
 assert.deepEqual(ids(settings),ids({...settings,thickness:82,depth:90}));
 assert.notDeepEqual(ids(settings),ids({...settings,seed:732}));
 const samples=sampleShape(points,settings);assert.deepEqual(samples,sampleShape(points,settings));assert.ok(samples.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));
});
test('project import preserves random connections and accepts older projects',()=>{
 const clean=points.map(({x,y})=>({x,y}));
 const settings={...DEFAULTS,randomConnections:true};assert.equal(projectFromJSON({version:2,points:clean,settings}).settings.randomConnections,true);
 const legacy={...DEFAULTS};delete legacy.randomConnections;assert.equal(projectFromJSON({version:2,points:clean,settings:legacy}).settings.randomConnections,false);
 assert.throws(()=>projectFromJSON({version:2,points:clean,settings:{...DEFAULTS,randomConnections:'yes'}}));
});
