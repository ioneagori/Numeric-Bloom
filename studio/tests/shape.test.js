import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, PRESETS, sampleShape, contourShape, buildGeometry, projectFromJSON } from '../src/shape.js';
const points=PRESETS.ribbon.map(([x,y])=>({x,y}));
test('seed reproduces a shape and another seed changes its profile',()=>{
 const ordered={...DEFAULTS,randomConnections:false};const a=sampleShape(points,ordered);assert.deepEqual(a,sampleShape(points,ordered));
 const b=sampleShape(points,{...ordered,seed:732});assert.ok(a.some((p,i)=>Math.abs(p.r-b[i].r)>.001));
});
test('unevenly spaced points and duplicates produce finite continuous samples',()=>{
 const pts=[{x:-.7,y:0},{x:-.7,y:0},{x:-.69,y:.01},{x:.6,y:.6},{x:.61,y:.59}];
 const samples=sampleShape(pts,{...DEFAULTS,variation:100});assert.ok(samples.length>100);
 for(let i=0;i<samples.length;i++){const p=samples[i];assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.r>0);if(i)assert.ok(Math.abs(p.r-samples[i-1].r)<.01);}
});
test('closed shape has matching radius and position across its seam',()=>{
 const samples=sampleShape(points,{...DEFAULTS,closed:true});const a=samples[0],b=samples.at(-1);
 assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1e-6);assert.ok(Math.abs(a.r-b.r)<1e-6);
});
test('intersecting strokes export as merged vector contours',()=>{
 const crossing=[{x:-.5,y:-.5},{x:.5,y:.5},{x:-.5,y:.5},{x:.5,y:-.5}];
 const outline=contourShape(sampleShape(crossing,DEFAULTS),260);
 assert.equal(outline.coordinates.length,1);assert.ok(outline.path.startsWith('M')&&outline.path.endsWith('Z'));assert.ok(!outline.path.includes('NaN'));
});
test('3D mesh has nonzero thickness, finite positions and unit normals',()=>{
 const g=buildGeometry(sampleShape(points,DEFAULTS),55,80);assert.ok(g.attributes.position.count>1000);
 const p=g.attributes.position,n=g.attributes.normal,t=g.attributes.tangent;let min=Infinity,max=-Infinity;
 for(let i=0;i<p.count;i++){assert.ok(Number.isFinite(p.getX(i)));min=Math.min(min,p.getZ(i));max=Math.max(max,p.getZ(i));const length=Math.hypot(n.getX(i),n.getY(i),n.getZ(i));assert.ok(Math.abs(length-1)<1e-5);assert.ok(Math.abs(Math.hypot(t.getX(i),t.getY(i),t.getZ(i))-1)<1e-5);}
 assert.ok(max-min>.03);assert.equal(p.count%3,0);g.dispose();
});
test('minimal input and extreme slider settings remain valid',()=>{
 assert.equal(sampleShape([],DEFAULTS).length,0);assert.equal(sampleShape([{x:0,y:0},{x:0,y:0}],DEFAULTS).length,0);
 const minimal=[{x:-.5,y:0},{x:.5,y:0}];
 const g=buildGeometry(sampleShape(minimal,{...DEFAULTS,thickness:18,variation:100}),12,100);assert.ok(g&&g.attributes.position.count>0);g.dispose();
});
test('project roundtrip validates untrusted imports and rejects malformed data',()=>{
 const data={version:2,points,settings:DEFAULTS};assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(data))),data);
 assert.throws(()=>projectFromJSON({...data,points:[{x:Infinity,y:0}]}));assert.throws(()=>projectFromJSON({...data,settings:{...DEFAULTS,thickness:1000}}));assert.throws(()=>projectFromJSON({...data,points:Array(101).fill({x:0,y:0})}));assert.throws(()=>projectFromJSON({version:1}));
});
test('wide forms near canvas edges retain a closed 3D surface',()=>{
 const samples=sampleShape([{x:-.8,y:.8},{x:.8,y:.8}],{...DEFAULTS,thickness:90,variation:0});
 const g=buildGeometry(samples,100,80);const edges=new Map(),p=g.attributes.position;
 const key=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*100000)).join(',');
 for(let i=0;i<p.count;i+=3){const vertices=[key(i),key(i+1),key(i+2)];if(new Set(vertices).size<3)continue;for(let j=0;j<3;j++){const pair=[vertices[j],vertices[(j+1)%3]].sort().join('|');edges.set(pair,(edges.get(pair)||0)+1);}}
 assert.ok([...edges.values()].every(count=>count===2));g.dispose();
});
