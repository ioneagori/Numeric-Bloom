import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, PRESETS, sampleShape, visibleSamples, projectFromJSON } from '../src/shape.js';
const points=PRESETS.gesture.map(([x,y])=>({x,y}));
test('growth starts empty, follows connection order and finishes at the exact full shape',()=>{
 for(const randomConnections of [false,true]){
  const full=sampleShape(points,{...DEFAULTS,randomConnections});
  assert.deepEqual(visibleSamples(full,0),[]);assert.deepEqual(visibleSamples(full,1),full);
  const first=visibleSamples(full,.137),second=visibleSamples(full,.631);
  assert.ok(first.length<second.length&&second.length<full.length);assert.equal(first.at(-1).u,.137);assert.equal(second.at(-1).u,.631);
  assert.deepEqual(first[0],full[0]);assert.deepEqual(second.slice(0,first.length-1),first.slice(0,-1));
 }
});
test('edge irregularity changes the radius locally and remains deterministic',()=>{
 const smooth=sampleShape(points,DEFAULTS),settings={...DEFAULTS,edgeJitter:80};const textured=sampleShape(points,settings);
 assert.deepEqual(textured,sampleShape(points,settings));assert.ok(textured.some((p,i)=>Math.abs(p.r-smooth[i].r)>.0005));
 assert.ok(textured.every(p=>Number.isFinite(p.r)&&p.r>=.012));
 const closed=sampleShape(points,{...settings,closed:true});assert.ok(Math.abs(closed[0].r-closed.at(-1).r)<1e-6);
});
test('draft status and edge settings survive project round trips',()=>{
 const project={version:2,points,settings:{...DEFAULTS,edgeJitter:67},generated:false};assert.deepEqual(projectFromJSON(project),project);
 assert.equal(projectFromJSON({...project,generated:true}).generated,true);
 const legacy={...DEFAULTS};delete legacy.edgeJitter;assert.equal(projectFromJSON({version:2,points,settings:legacy}).settings.edgeJitter,0);
 assert.throws(()=>projectFromJSON({...project,settings:{...DEFAULTS,edgeJitter:101}}));
});
test('wide canvas points survive export and import without being squeezed into a square',()=>{
 const wide=[{x:-1.7,y:-.4},{x:1.7,y:.4}];const project=projectFromJSON({version:2,points:wide,settings:DEFAULTS,generated:false});
 assert.deepEqual(project.points,wide);const full=sampleShape(wide,{...DEFAULTS,randomConnections:false});assert.ok(Math.abs(full[0].x+1.7)<1e-6&&Math.abs(full.at(-1).x-1.7)<1e-6);
 assert.throws(()=>projectFromJSON({version:2,points:[{x:100,y:0}],settings:DEFAULTS}));
});
test('open textured paths retain smooth, stable caps at both ends',()=>{
 const smooth=sampleShape(points,DEFAULTS),rough=sampleShape(points,{...DEFAULTS,edgeJitter:100});
 assert.equal(rough[0].r,smooth[0].r);assert.equal(rough.at(-1).r,smooth.at(-1).r);
 assert.ok(Math.abs(rough[1].r-rough[0].r)<.0001);assert.ok(Math.abs(rough.at(-2).r-rough.at(-1).r)<.0001);
 assert.ok(rough.some((p,i)=>Math.abs(p.r-smooth[i].r)>.0005));
});
