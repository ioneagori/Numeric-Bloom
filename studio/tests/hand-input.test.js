import test from 'node:test';
import assert from 'node:assert/strict';
import { createDwellPlacer,indexIsExtended,canPlaceHandPoint } from '../src/hand-input.js';
import { randomAppearance,MATERIALS } from '../src/materials.js';

test('holding places one point, suppresses repeats and rearms only after moving away',()=>{
 const dwell=createDwellPlacer();let places=0;
 for(let time=0;time<=2000;time+=50)places+=Number(dwell.update({x:100+(time%3),y:200},time).place);
 assert.equal(places,1);
 for(let time=2050;time<=3000;time+=50)places+=Number(dwell.update({x:125,y:200},time).place);
 assert.equal(places,1);
 for(let time=3050;time<=4000;time+=50)places+=Number(dwell.update({x:250,y:300},time).place);
 assert.equal(places,2);
});
test('movement or tracking gaps reset the dwell countdown instead of placing unintended points',()=>{
 const dwell=createDwellPlacer();
 for(let time=0;time<800;time+=50)assert.equal(dwell.update({x:time,y:100},time).place,false);
 dwell.reset();for(let time=0;time<=500;time+=50)dwell.update({x:100,y:100},time);
 assert.equal(dwell.update({x:100,y:100},1500).progress,0);
 dwell.update(null,1550);assert.equal(dwell.update({x:100,y:100},1600).progress,0);
 for(let time=1650;time<2400;time+=50)assert.equal(dwell.update({x:100,y:100},time).place,false);
 assert.equal(dwell.update({x:100,y:100},2400).place,true);
});
test('3D, generation, pending 3D, export and open panels block hand point placement',()=>{
 const editing={mode:'2d',isGrowing:false,exporting:false,auto3DOnReady:false,panelOpen:false};assert.equal(canPlaceHandPoint(editing),true);
 for(const change of [{mode:'3d'},{isGrowing:true},{exporting:true},{auto3DOnReady:true},{panelOpen:true}])assert.equal(canPlaceHandPoint({...editing,...change}),false);
});
test('an extended index finger enables dwell while a folded finger does not',()=>{
 const marks=Array.from({length:21},()=>({x:0,y:0}));marks[5]={x:.5,y:.6};marks[6]={x:.5,y:.5};marks[8]={x:.5,y:.3};assert.equal(indexIsExtended(marks),true);
 marks[8]={x:.51,y:.58};assert.equal(indexIsExtended(marks),false);assert.equal(indexIsExtended(null),false);
});
test('random appearance is reproducible, valid and changes the previous material',()=>{
 const seen=new Set();for(let seed=0;seed<100;seed++){
  const settings=randomAppearance(seed,'pearl');seen.add(settings.material);assert.ok(MATERIALS[settings.material]);assert.notEqual(settings.material,'pearl');assert.match(settings.color,/^#[\da-f]{6}$/i);assert.ok(settings.roughness>=0&&settings.roughness<=100);assert.deepEqual(settings,randomAppearance(seed,'pearl'));
 }
 assert.equal(seen.size,5);
});
