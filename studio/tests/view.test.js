import test from 'node:test';
import assert from 'node:assert/strict';
import { zoom2D,pointToScreen,screenToPoint } from '../src/view.js';
test('2D zoom keeps the point under the cursor fixed',()=>{
 const view={zoom:1.3,panX:37,panY:-18},point={x:.42,y:-.31},before=pointToScreen(point,1200,800,420,view);
 const next=zoom2D(view,1.7,before.x-600,before.y-400),after=pointToScreen(point,1200,800,420,next);
 assert.ok(Math.abs(after.x-before.x)<1e-8&&Math.abs(after.y-before.y)<1e-8);
});
test('point editing uses the inverse transform after zooming and panning',()=>{
 const view={zoom:2.4,panX:-180,panY:90},original={x:-1.2,y:.67};const screen=pointToScreen(original,1920,855,475,view),restored=screenToPoint(screen.x,screen.y,1920,855,475,view);
 assert.ok(Math.abs(restored.x-original.x)<1e-8&&Math.abs(restored.y-original.y)<1e-8);
});
test('2D zoom has stable upper and lower limits',()=>{
 const start={zoom:1,panX:0,panY:0};assert.equal(zoom2D(start,.0001).zoom,.3);assert.equal(zoom2D(start,1000).zoom,4);
 assert.deepEqual(zoom2D(zoom2D(start,2),.5),start);
});
