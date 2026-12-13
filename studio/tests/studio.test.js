import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DEFAULTS,PRESETS,sampleShape,projectFromJSON } from '../src/shape.js';
import { createVariations } from '../src/variations.js';
import { exportLayout,loopAngle,materialSettings,videoType } from '../src/export-plan.js';

const project={version:2,points:PRESETS.gesture.map(([x,y])=>({x,y})),settings:{...DEFAULTS,material:'pearl',color:'#f0dfec',roughness:25,randomConnections:true},generated:true};
test('variation candidates are independent editable projects retaining points and materials',()=>{
 const before=structuredClone(project),variants=createVariations(project,611);
 assert.equal(variants.length,6);assert.deepEqual(project,before);
 for(const item of variants){
  assert.deepEqual(item.points,project.points);assert.equal(item.settings.material,'pearl');assert.equal(item.settings.color,'#f0dfec');assert.equal(item.settings.roughness,25);assert.equal(item.settings.edgeJitter,0);
  assert.deepEqual(projectFromJSON(item),item);assert.ok(sampleShape(item.points,item.settings).every(p=>Number.isFinite(p.r)&&p.r>0));
 }
 variants[0].points[0].x=99;assert.deepEqual(project,before);assert.notEqual(variants[1].points[0].x,99);
});
test('rerolling variations is reproducible, distinct and respects parameter limits',()=>{
 assert.deepEqual(createVariations(project,72),createVariations(project,72));assert.notDeepEqual(createVariations(project,72),createVariations(project,73));
 for(const original of [18,90])for(const item of createVariations({...project,settings:{...project.settings,thickness:original,edgeJitter:100}},82,24)){
  assert.ok(item.settings.thickness>=18&&item.settings.thickness<=90);
  for(const k of ['variation','wander','edgeJitter'])assert.ok(item.settings[k]>=0&&item.settings[k]<=100);
 }
});
test('turntable framing contains every vertex throughout the full rotation without changing source positions',()=>{
 const geometry=new THREE.BoxGeometry(3,.5,1);geometry.translate(4,-2,1);const before=geometry.attributes.position.array.slice();
 const orientation=new THREE.Quaternion().setFromEuler(new THREE.Euler(.3,.7,-.2)),camera=new THREE.Quaternion().setFromEuler(new THREE.Euler(.2,.4,0));
 const {center,extent}=exportLayout(geometry,orientation,camera,true),p=new THREE.Vector3(),axis=new THREE.Vector3(0,1,0);
 for(let frame=0;frame<=180;frame++){
  const rotation=new THREE.Quaternion().setFromAxisAngle(axis,loopAngle(frame,180)).multiply(orientation).premultiply(camera.clone().invert());
  for(let i=0;i<geometry.attributes.position.count;i++){p.fromBufferAttribute(geometry.attributes.position,i).sub(center).applyQuaternion(rotation);assert.ok(Math.abs(p.x)<extent&&Math.abs(p.y)<extent);}
 }
 assert.deepEqual(geometry.attributes.position.array,before);
 assert.ok(new THREE.Vector3(1,2,3).applyAxisAngle(axis,loopAngle(180,180)).distanceTo(new THREE.Vector3(1,2,3))<1e-12);
 geometry.dispose();
});
test('material packs retain custom settings for the current material and use defaults for others',()=>{
 const current=materialSettings(project.settings,'pearl');assert.deepEqual(current,project.settings);
 const other=materialSettings(project.settings,'glass');assert.equal(other.color,'#d5edf8');assert.equal(other.roughness,3);assert.equal(other.seed,current.seed);assert.equal(other.thickness,current.thickness);assert.equal(project.settings.material,'pearl');
 assert.throws(()=>materialSettings(project.settings,'unknown'));
});
test('video export chooses an available container and handles browsers without recording codecs',()=>{
 assert.equal(videoType(m=>m==='video/webm;codecs=vp8').extension,'webm');
 assert.equal(videoType(m=>m==='video/mp4').extension,'mp4');assert.equal(videoType(()=>false),null);
});
