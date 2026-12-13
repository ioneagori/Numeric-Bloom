const FINGERS=[[1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]];
const PALM=[0,1,2,5,9,13,17];

// This is a landmark-driven hand shape, not a camera cutout. The preview
// renderer never receives camera pixels, so neither face nor room can appear.
export function projectHand(landmarks,width,height,mirror=true){
 if(!(width>0&&height>0)||!Array.isArray(landmarks)||landmarks.length!==21)return null;
 if(landmarks.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x)>2||Math.abs(p.y)>2))return null;
 const points=landmarks.map(p=>({x:(mirror?1-p.x:p.x)*width,y:p.y*height}));
 const distance=(a,b)=>Math.hypot(points[a].x-points[b].x,points[a].y-points[b].y);
 const palmWidth=Math.max(distance(5,17),distance(0,9)*.55);
 if(palmWidth<1)return null;
 return {points,palmWidth,palm:PALM.map(i=>points[i]),fingers:FINGERS.map((indices,i)=>({points:indices.map(n=>points[n]),radius:palmWidth*.115*[1.16,1,1.04,.97,.8][i]}))};
}
function disk(ctx,p,radius){ctx.beginPath();ctx.arc(p.x,p.y,radius,0,Math.PI*2);ctx.fill();}
function taperedFinger(ctx,{points,radius}){
 const radii=[1,.92,.8,.62].map(r=>r*radius);
 for(let i=0;i<points.length-1;i++){
  const a=points[i],b=points[i+1],length=Math.hypot(b.x-a.x,b.y-a.y);if(length<.01)continue;
  const nx=-(b.y-a.y)/length,ny=(b.x-a.x)/length;
  ctx.beginPath();ctx.moveTo(a.x+nx*radii[i],a.y+ny*radii[i]);ctx.lineTo(b.x+nx*radii[i+1],b.y+ny*radii[i+1]);ctx.lineTo(b.x-nx*radii[i+1],b.y-ny*radii[i+1]);ctx.lineTo(a.x-nx*radii[i],a.y-ny*radii[i]);ctx.closePath();ctx.fill();
 }
 points.forEach((p,i)=>disk(ctx,p,radii[i]));
}
const THERMAL_STOPS=[[0,[0,0,0]],[.035,[5,3,23]],[.14,[25,15,105]],[.28,[91,23,162]],[.43,[178,25,116]],[.58,[233,55,49]],[.73,[255,137,33]],[.88,[255,225,107]],[1,[255,255,229]]];
export function thermalColor(value){
 const heat=Number.isFinite(value)?Math.max(0,Math.min(1,value)):0;
 const end=THERMAL_STOPS.findIndex(([stop])=>stop>=heat);if(end<=0)return [...THERMAL_STOPS[0][1]];
 const [lo,a]=THERMAL_STOPS[end-1],[hi,b]=THERMAL_STOPS[end],t=(heat-lo)/(hi-lo);
 return a.map((channel,i)=>Math.round(channel+(b[i]-channel)*t));
}
export function thermalIntensity(mask,hotspot,halo){
 const m=Math.max(0,Math.min(1,mask)),h=Math.max(0,Math.min(1,hotspot)),g=Math.max(0,Math.min(1,halo));
 return Math.max(0,Math.min(1,m*(.58+.42*h)+g*.13*(1-m)));
}
const THERMAL_LUT=Array.from({length:256},(_,i)=>thermalColor(i/255)).flat();
const renderSurfaces=new WeakMap();
function surfacesFor(ctx,width,height){
 // Small reusable heat maps keep the camera's native resolution from driving
 // per-frame CPU work. Only generated masks are read, never camera imagery.
 const w=Math.min(256,width),h=Math.max(1,Math.round(height*w/width));
 let surfaces=renderSurfaces.get(ctx);if(surfaces?.width===w&&surfaces.height===h)return surfaces;
 function surface(read=false){const canvas=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(w,h):Object.assign(document.createElement('canvas'),{width:w,height:h});return {canvas,ctx:canvas.getContext('2d',{willReadFrequently:read})};}
 surfaces={width:w,height:h,shape:surface(),soft:surface(true),halo:surface(true),heat:surface(true),color:surface()};
 surfaces.image=surfaces.color.ctx.createImageData(w,h);renderSurfaces.set(ctx,surfaces);return surfaces;
}
function handMask(ctx,{palm,fingers}){
 ctx.fillStyle='#ffffff';ctx.beginPath();const last=palm.at(-1),first=palm[0];ctx.moveTo((last.x+first.x)/2,(last.y+first.y)/2);
 palm.forEach((p,i)=>{const next=palm[(i+1)%palm.length];ctx.quadraticCurveTo(p.x,p.y,(p.x+next.x)/2,(p.y+next.y)/2);});ctx.closePath();ctx.fill();
 const center={x:palm.reduce((sum,p)=>sum+p.x,0)/palm.length,y:palm.reduce((sum,p)=>sum+p.y,0)/palm.length};
 fingers.forEach(finger=>{taperedFinger(ctx,{points:[center,finger.points[0]],radius:finger.radius*1.1});taperedFinger(ctx,finger);});
 return center;
}
function heatSpot(ctx,p,radius,strength){
 const gradient=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,radius);gradient.addColorStop(0,`rgba(255,255,255,${strength})`);gradient.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=gradient;ctx.fillRect(p.x-radius,p.y-radius,radius*2,radius*2);
}
export function drawTrackedHands(ctx,hands,width,height){
 ctx.fillStyle='#000000';ctx.fillRect(0,0,width,height);
 const detections=(Array.isArray(hands)?hands:[]).slice(0,2).filter(hand=>projectHand(hand,width,height));
 if(!detections.length)return 0;
 const s=surfacesFor(ctx,width,height),w=s.width,h=s.height;
 for(const layer of [s.shape,s.heat]){layer.ctx.fillStyle='#000';layer.ctx.fillRect(0,0,w,h);}
 s.heat.ctx.globalCompositeOperation='lighter';
 for(const landmarks of detections){
  const hand=projectHand(landmarks,w,h);if(!hand)continue;
  const center=handMask(s.shape.ctx,hand);heatSpot(s.heat.ctx,center,hand.palmWidth*.85,.95);
  heatSpot(s.heat.ctx,hand.points[9],hand.palmWidth*.65,.35);
  for(const finger of hand.fingers){heatSpot(s.heat.ctx,finger.points.at(-1),finger.radius*3.5,.7);heatSpot(s.heat.ctx,finger.points[1],finger.radius*4,.2);}
 }
 s.heat.ctx.globalCompositeOperation='source-over';
 for(const [layer,blur] of [[s.soft,Math.max(1.2,w*.0065)],[s.halo,Math.max(5,w*.045)]]){
  layer.ctx.fillStyle='#000';layer.ctx.fillRect(0,0,w,h);layer.ctx.filter=`blur(${blur}px)`;layer.ctx.drawImage(s.shape.canvas,0,0);layer.ctx.filter='none';
 }
 const mask=s.soft.ctx.getImageData(0,0,w,h).data,hot=s.heat.ctx.getImageData(0,0,w,h).data,halo=s.halo.ctx.getImageData(0,0,w,h).data,out=s.image.data;
 for(let i=0;i<out.length;i+=4){const at=Math.round(thermalIntensity(mask[i]/255,hot[i]/255,halo[i]/255)*255)*3;out[i]=THERMAL_LUT[at];out[i+1]=THERMAL_LUT[at+1];out[i+2]=THERMAL_LUT[at+2];out[i+3]=255;}
 s.color.ctx.putImageData(s.image,0,0);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(s.color.canvas,0,0,width,height);
 return detections.length;
}
