import { CatmullRomCurve3, Vector3, BufferGeometry, Float32BufferAttribute, MeshBasicMaterial } from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { contours } from 'd3-contour';
import { createNoise2D } from 'simplex-noise';

export const DEFAULTS = {thickness:46,variation:60,depth:55,wander:30,edgeJitter:0,closed:false,randomConnections:true,seed:731,material:'chrome',color:'#add8e6',roughness:18};
export const PRESETS = {
 ribbon:[[-.52,-.53],[-.62,.16],[-.24,.53],[.35,.48],[.5,.07],[.17,-.08],[-.22,.12],[-.07,-.46],[.49,-.46]],
 bloom:[[-.5,-.5],[-.63,.12],[-.27,.54],[.29,.5],[.52,.2],[.2,-.15],[-.15,-.04],[-.07,.28],[.49,-.48]],
 gesture:[[-.57,-.57],[-.38,-.06],[-.42,.37],[-.14,-.13],[.15,-.34],[.27,.11],[.34,.48],[.61,.61]]
};
export function random(seed){return ()=>{seed|=0;seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
export function connectionOrder(points,settings){
 const ordered=points.slice();if(!settings.randomConnections)return ordered;
 // Shuffle references, never the user's editable point list. A separate random
 // stream keeps the order stable while sliders or individual points move.
 const rng=random(settings.seed^0x26d8e4b1);
 for(let i=ordered.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[ordered[i],ordered[j]]=[ordered[j],ordered[i]];}
 return ordered;
}
export function cleanPoints(points){
 const out=[];for(const p of points){const v=new Vector3(p.x,p.y,0);if(!out.length||out.at(-1).distanceTo(v)>.006)out.push(v);}return out;
}
// One arc-length domain drives both the path and its radius. Randomness never
// switches abruptly at a control point, and the closed profile is periodic.
export function sampleShape(points, settings, spacing=.007){
 const pts=cleanPoints(connectionOrder(points,settings));if(pts.length<2)return [];
 const closed=settings.closed&&pts.length>2;
 if(closed&&pts[0].distanceTo(pts.at(-1))<.006)pts.pop();
 const curve=new CatmullRomCurve3(pts,closed,'centripetal');curve.arcLengthDivisions=1600;curve.updateArcLengths();
 const length=curve.getLength();const count=Math.min(1500,Math.max(100,Math.ceil(length/spacing)));
 const noise=createNoise2D(random(settings.seed));const samples=[];const base=settings.thickness/800;const variation=settings.variation/100;
 const capStart=base*(1+variation*.8*noise(0,9)),capEnd=base*(1+variation*.8*noise(length*1.25,9));
 const capLength=Math.min(length*.24,Math.max(base*3.5,.08));
 for(let i=0;i<=count;i++){
  const u=i/count;const p=curve.getPointAt(u);const tangent=curve.getTangentAt(u);const nx=-tangent.y,ny=tangent.x;
  const angle=u*Math.PI*2;const n=closed?noise(Math.cos(angle)*1.3+5,Math.sin(angle)*1.3+9):noise(u*length*1.25,9);
  const flow=closed?noise(Math.cos(angle)*1.1+24,Math.sin(angle)*1.1):noise(u*length*.8,32);
  // Flow modulation vanishes at every anchor, so user-placed points stay on
  // the centerline. A squared sine also gives zero endpoint derivative.
  const t=curve.getUtoTmapping(u);const anchorFade=Math.sin(t*(closed?pts.length:pts.length-1)*Math.PI)**2;
  const offset=flow*.04*(settings.wander/100)*anchorFade;
  const grain=closed?(noise(Math.cos(angle)*length*2.7+61,Math.sin(angle)*length*2.7)+.45*noise(Math.cos(angle)*length*4.8+77,Math.sin(angle)*length*4.8))/1.45:(noise(u*length*17,61)+.45*noise(u*length*31,77))/1.45;
  const endDistance=Math.min(u,1-u)*length,capT=Math.min(1,endDistance/Math.max(1e-6,capLength));
  const envelope=closed?1:capT*capT*(3-2*capT),capRadius=u<.5?capStart:capEnd;
  const smoothRadius=closed?base*(1+variation*.8*n):capRadius+(base*(1+variation*.8*n)-capRadius)*envelope;
  const radius=smoothRadius*(1+(settings.edgeJitter||0)/100*.3*grain*envelope);
  samples.push({x:p.x+nx*offset,y:p.y+ny*offset,z:0,r:Math.max(.012,radius),u});
 }
 return samples;
}

// Reveal the same arc-length sampled path in both 2D and 3D. Interpolating
// the moving tip avoids jumps between samples and keeps its cap rounded.
export function visibleSamples(samples,progress=1){
 if(!samples.length||progress<=0)return [];
 if(progress>=1)return samples.slice();
 const result=[];let previous=samples[0];
 for(const point of samples){
  if(point.u<=progress){result.push(point);previous=point;continue;}
  const amount=(progress-previous.u)/Math.max(1e-9,point.u-previous.u);
  if(amount>0)result.push({x:previous.x+(point.x-previous.x)*amount,y:previous.y+(point.y-previous.y)*amount,z:0,r:previous.r+(point.r-previous.r)*amount,u:progress});
  break;
 }
 return result;
}

// Rasterise variable-radius capsules, then extract one merged outline. This
// removes seams at crossings and gives SVG real editable paths, including holes.
export function contourShape(samples, size=420){
 if(samples.length<2)return {path:'',coordinates:[]};
 const domain=Math.max(1,...samples.map(p=>(Math.max(Math.abs(p.x),Math.abs(p.y))+p.r)/.94));
 samples=samples.map(p=>({...p,x:p.x/domain,y:p.y/domain,r:p.r/domain}));
 const field=new Float32Array(size*size);field.fill(-1);
 const scale=size/2;const toGrid=v=>(v+1)*scale;
 for(let k=0;k<samples.length-1;k++){
  const a=samples[k],b=samples[k+1],ax=toGrid(a.x),ay=toGrid(a.y),bx=toGrid(b.x),by=toGrid(b.y);
  const radius=Math.max(a.r,b.r)*scale+2;const dx=bx-ax,dy=by-ay,dd=dx*dx+dy*dy;
  const minX=Math.max(1,Math.floor(Math.min(ax,bx)-radius)),maxX=Math.min(size-2,Math.ceil(Math.max(ax,bx)+radius));
  const minY=Math.max(1,Math.floor(Math.min(ay,by)-radius)),maxY=Math.min(size-2,Math.ceil(Math.max(ay,by)+radius));
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
   const t=dd?Math.max(0,Math.min(1,((x+.5-ax)*dx+(y+.5-ay)*dy)/dd)):0;
   const d=(a.r+(b.r-a.r)*t)*scale-Math.hypot(x+.5-ax-t*dx,y+.5-ay-t*dy);
   const idx=y*size+x;if(d>field[idx])field[idx]=d;
  }
 }
 const coordinates=contours().size([size,size]).thresholds([0])(field)[0].coordinates;
 const path=coordinates.map(poly=>poly.map(ring=>ring.map((p,i)=>`${i?'L':'M'}${((p[0]/scale-1)*domain).toFixed(5)},${((p[1]/scale-1)*domain).toFixed(5)}`).join('')+'Z').join('')).join('');
 return {path,coordinates};
}

// A narrow-band signed distance field unions nearby strokes into a single
// surface. MarchingCubes + a gentle field blur produces smooth merged joints.
export function buildGeometry(samples, depth=55, resolution=100){
 if(samples.length<2)return null;
 const domain=Math.max(1,...samples.map(p=>(Math.max(Math.abs(p.x),Math.abs(p.y))+p.r)/.88));
 samples=samples.map(p=>({...p,x:p.x/domain,y:p.y/domain,r:p.r/domain}));
 const tempMaterial=new MeshBasicMaterial();const mc=new MarchingCubes(resolution,tempMaterial,false,false,180000);
 mc.isolation=0;mc.field.fill(-.08);
 const n=resolution,n2=n*n;const zScale=.22+depth/100*1.3;
 const stride=Math.max(1,Math.floor(samples.length/360));
 for(let k=0;k<samples.length-1;k+=stride){
  const a=samples[k],b=samples[Math.min(k+stride,samples.length-1)];const r=Math.max(a.r,b.r)+.045;
  const dx=b.x-a.x,dy=b.y-a.y,dd=dx*dx+dy*dy;
  const x0=Math.max(1,Math.floor((Math.min(a.x,b.x)-r+1)*n/2)),x1=Math.min(n-2,Math.ceil((Math.max(a.x,b.x)+r+1)*n/2));
  const y0=Math.max(1,Math.floor((Math.min(a.y,b.y)-r+1)*n/2)),y1=Math.min(n-2,Math.ceil((Math.max(a.y,b.y)+r+1)*n/2));
  // Sample the volume before flattening it. Scaling Z after extraction keeps
  // very shallow shapes from falling between voxel slices.
  const z0=Math.max(1,Math.floor((1-r)*n/2)),z1=Math.min(n-2,Math.ceil((1+r)*n/2));
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const wx=x/n*2-1,wy=y/n*2-1,t=dd?Math.max(0,Math.min(1,((wx-a.x)*dx+(wy-a.y)*dy)/dd)):0;
   const dist2=(wx-a.x-t*dx)**2+(wy-a.y-t*dy)**2;const radius=a.r+(b.r-a.r)*t;
   for(let z=z0;z<=z1;z++){
    const d=radius-Math.sqrt(dist2+(z/n*2-1)**2);const idx=x+y*n+z*n2;
    if(d>mc.field[idx])mc.field[idx]=d;
   }
  }
 }
 mc.blur(.2);mc.update();
 const count=mc.geometry.drawRange.count;if(!count){mc.geometry.dispose();tempMaterial.dispose();return null;}
 const geometry=new BufferGeometry();
 geometry.setAttribute('position',new Float32BufferAttribute(mc.geometry.attributes.position.array.slice(0,count*3),3));
 geometry.setAttribute('normal',new Float32BufferAttribute(mc.geometry.attributes.normal.array.slice(0,count*3),3));
 // Planar UVs make procedurally authored microtexture portable in GLB.
 const pos=geometry.attributes.position;const uv=new Float32Array(count*2);
 for(let i=0;i<count;i++){uv[i*2]=(pos.getX(i)+1)*2;uv[i*2+1]=(pos.getY(i)+1)*2;}
 geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));geometry.scale(domain,domain,domain*zScale);geometry.normalizeNormals();geometry.computeBoundingSphere();
 geometry.setIndex(Array.from({length:count},(_,i)=>i));geometry.computeTangents();geometry.setIndex(null);
 const tangents=geometry.attributes.tangent,normal=geometry.attributes.normal;const tangent=new Vector3(),axis=new Vector3(),nv=new Vector3();
 for(let i=0;i<count;i++){
  tangent.fromBufferAttribute(tangents,i);
  if(tangent.lengthSq()<.01){nv.fromBufferAttribute(normal,i);axis.set(Math.abs(nv.x)<.9?1:0,Math.abs(nv.x)<.9?0:1,0);tangent.copy(axis).addScaledVector(nv,-axis.dot(nv)).normalize();tangents.setXYZW(i,tangent.x,tangent.y,tangent.z,nv.z<0?-1:1);}
 }
 mc.geometry.dispose();tempMaterial.dispose();return geometry;
}

export function projectFromJSON(data){
 if(!data||data.version!==2||!Array.isArray(data.points)||data.points.length>100)throw Error('Numeric Bloom 프로젝트 파일을 선택해주세요.');
 const points=data.points.map(p=>{
  if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x)>8||Math.abs(p.y)>8)throw Error('점 좌표가 올바르지 않습니다.');
  return {x:p.x,y:p.y};
 });
 const settings={...DEFAULTS};const source=data.settings||{};
 for(const [key,min,max] of [['thickness',18,90],['variation',0,100],['depth',12,100],['wander',0,100],['edgeJitter',0,100],['roughness',0,100]]){
  if(source[key]!==undefined){if(!Number.isFinite(source[key])||source[key]<min||source[key]>max)throw Error('형태 설정값이 올바르지 않습니다.');settings[key]=source[key];}
 }
 if(!Number.isInteger(source.seed)||source.seed<0||source.seed>2147483647)throw Error('시드 값이 올바르지 않습니다.');
 settings.seed=source.seed;settings.closed=source.closed===true;
 if(source.randomConnections!==undefined&&typeof source.randomConnections!=='boolean')throw Error('형태 설정값이 올바르지 않습니다.');
 settings.randomConnections=source.randomConnections===true;
 if(['chrome','clay','glass','pearl','grain','ink'].includes(source.material))settings.material=source.material;
 if(/^#[0-9a-f]{6}$/i.test(source.color))settings.color=source.color;
 const project={version:2,points,settings};
 if(data.generated!==undefined){if(typeof data.generated!=='boolean')throw Error('형태 설정값이 올바르지 않습니다.');project.generated=data.generated;}
 return project;
}
