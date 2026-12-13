import test from 'node:test';
import assert from 'node:assert/strict';
import { projectHand,drawTrackedHands,thermalColor,thermalIntensity } from '../src/hand-preview.js';

const landmarks=[{x:.5,y:.88},{x:.39,y:.76},{x:.31,y:.64},{x:.24,y:.53},{x:.18,y:.44},{x:.4,y:.55},{x:.38,y:.37},{x:.37,y:.24},{x:.36,y:.13},{x:.51,y:.52},{x:.51,y:.31},{x:.51,y:.17},{x:.51,y:.07},{x:.61,y:.55},{x:.64,y:.36},{x:.66,y:.24},{x:.67,y:.15},{x:.7,y:.61},{x:.76,y:.47},{x:.8,y:.38},{x:.83,y:.3}];
test('hand preview mirrors normalized landmarks to match the camera and preserves finger order',()=>{
 const mirrored=projectHand(landmarks,640,480),plain=projectHand(landmarks,640,480,false);
 assert.equal(mirrored.fingers.length,5);assert.equal(mirrored.palm.length,7);assert.ok(Number.isFinite(mirrored.palmWidth)&&mirrored.palmWidth>0);
 for(let i=0;i<21;i++){assert.ok(Math.abs(mirrored.points[i].x+plain.points[i].x-640)<1e-9);assert.equal(mirrored.points[i].y,plain.points[i].y);}
 assert.deepEqual(mirrored.fingers[1].points.at(-1),mirrored.points[8]);assert.ok(mirrored.fingers.every(f=>f.radius>0));
});
test('hand preview rejects incomplete or invalid detection data and follows source dimensions',()=>{
 assert.equal(projectHand(null,640,480),null);assert.equal(projectHand(landmarks.slice(0,20),640,480),null);
 assert.equal(projectHand(landmarks.map((p,i)=>i===8?{x:NaN,y:.1}:p),640,480),null);assert.equal(projectHand(landmarks,0,480),null);
 const a=projectHand(landmarks,640,480),b=projectHand(landmarks,1280,960);
 for(let i=0;i<21;i++){assert.equal(b.points[i].x,a.points[i].x*2);assert.equal(b.points[i].y,a.points[i].y*2);}
});
test('hand-only preview clears old detections to black without reading any camera pixels',()=>{
 const calls=[],ctx={set fillStyle(value){calls.push(['color',value]);},fillRect(...args){calls.push(['clear',...args]);},createLinearGradient(){return {addColorStop(){}};}};
 for(const method of ['beginPath','arc','fill','moveTo','lineTo','closePath','quadraticCurveTo'])ctx[method]=(...args)=>calls.push([method,...args]);
 assert.equal(drawTrackedHands(ctx,[],640,480),0);assert.deepEqual(calls,[['color','#000000'],['clear',0,0,640,480]]);
 calls.length=0;assert.equal(drawTrackedHands(ctx,[[{x:NaN,y:0}]],640,480),0);assert.deepEqual(calls,[['color','#000000'],['clear',0,0,640,480]]);
});
test('thermal palette transitions from black through cool edges to a warm luminous core',()=>{
 assert.deepEqual(thermalColor(0),[0,0,0]);assert.deepEqual(thermalColor(NaN),[0,0,0]);
 const cool=thermalColor(.14),warm=thermalColor(.73),core=thermalColor(1);
 assert.ok(cool[2]>cool[0]);assert.ok(warm[0]>warm[1]&&warm[1]>warm[2]);assert.ok(core.every(channel=>channel>220));
 for(let i=1;i<=255;i++){const a=thermalColor((i-1)/255),b=thermalColor(i/255);assert.ok(a.every((v,c)=>Math.abs(v-b[c])<=5));}
});
test('thermal glow extends beyond the silhouette while the empty background stays black',()=>{
 assert.equal(thermalIntensity(0,0,0),0);assert.ok(thermalIntensity(0,0,.5)>0);
 const edge=thermalIntensity(.2,.2,.5),body=thermalIntensity(.9,.4,.8),core=thermalIntensity(1,1,1);
 assert.ok(edge<body&&body<core);assert.equal(core,1);assert.deepEqual(thermalColor(core),[255,255,229]);
});
