import * as THREE from 'three';
import { MATERIALS } from './materials.js';

export const VIDEO_FPS=30;
export function videoType(supports){
 for(const mime of ['video/webm;codecs=vp9','video/webm;codecs=vp8','video/mp4;codecs=avc1.42E01E','video/mp4'])
  if(supports(mime))return {mime,extension:mime.startsWith('video/mp4')?'mp4':'webm'};
 return null;
}
export function loopAngle(frame,frames){return frame/frames*Math.PI*2;}
export function materialSettings(settings,name){
 if(!Object.hasOwn(MATERIALS,name))throw Error('Unknown material');
 return {...settings,material:name,...(settings.material===name?{}:{color:MATERIALS[name].color,roughness:MATERIALS[name].roughness})};
}
export function exportLayout(geometry,objectQuaternion,cameraQuaternion,turntable=false){
 geometry.computeBoundingBox();const center=geometry.boundingBox.getCenter(new THREE.Vector3());
 const inverseCamera=cameraQuaternion.clone().invert(),view=objectQuaternion.clone().premultiply(inverseCamera);
 const p=new THREE.Vector3(),positions=geometry.attributes.position;let extent=.01,radius=.01;
 for(let i=0;i<positions.count;i++){
  p.fromBufferAttribute(positions,i).sub(center);radius=Math.max(radius,p.length());p.applyQuaternion(view);
  extent=Math.max(extent,Math.abs(p.x),Math.abs(p.y));
 }
 return {center,extent:(turntable?radius:extent)*1.12,radius};
}
