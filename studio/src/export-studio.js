import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeGlassEnvironment } from './materials.js';
import { exportLayout, loopAngle, videoType, VIDEO_FPS } from './export-plan.js';

export function abortIfNeeded(signal){if(signal?.aborted)throw new DOMException('Export cancelled','AbortError');}
export function canvasBlob(canvas){return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('이미지 저장에 실패했습니다.')),'image/png'));}
export function createExportStudio({sourceRenderer,sourceScene,sourceCamera,object,mesh,size,transparent=false,turntable=false}){
 const layout=exportLayout(mesh.geometry,object.quaternion,sourceCamera.quaternion,turntable);
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
 renderer.setPixelRatio(1);renderer.setSize(size,size);renderer.setClearColor('#ffffff',0);
 renderer.toneMapping=sourceRenderer.toneMapping;renderer.toneMappingExposure=sourceRenderer.toneMappingExposure;
 const scene=sourceScene.clone(false);scene.background=transparent?null:new THREE.Color('#ffffff');
 // Render-target environment textures belong to their WebGL context. Build
 // matching lighting here instead of sharing the editor's GPU-only texture.
 const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment(),environment=pmrem.fromScene(room,.04);room.dispose();pmrem.dispose();scene.environment=environment.texture;
 let glassEnvironment=null;const materials=new Map();
 function exportMaterial(source){
  if(materials.has(source))return materials.get(source);
  const material=source.clone();material.onBeforeCompile=source.onBeforeCompile;material.customProgramCacheKey=source.customProgramCacheKey;
  if(source.envMap){glassEnvironment??=makeGlassEnvironment(renderer);material.envMap=glassEnvironment.texture;}
  materials.set(source,material);return material;
 }
 sourceScene.children.filter(child=>child.isLight).forEach(light=>scene.add(light.clone()));
 const pivot=new THREE.Group(),model=new THREE.Mesh(mesh.geometry,mesh.material);model.position.copy(layout.center).negate();pivot.add(model);scene.add(pivot);
 const baseQuaternion=object.quaternion.clone(),axis=new THREE.Vector3(0,1,0),rotation=new THREE.Quaternion();pivot.quaternion.copy(baseQuaternion);
 const distance=layout.radius*4+2,camera=new THREE.OrthographicCamera(-layout.extent,layout.extent,layout.extent,-layout.extent,.01,distance*3);
 camera.quaternion.copy(sourceCamera.quaternion);camera.position.set(0,0,distance).applyQuaternion(camera.quaternion);camera.updateMatrixWorld();
 return {canvas:renderer.domElement,
  render(angle=0,material=mesh.material){pivot.quaternion.copy(baseQuaternion).premultiply(rotation.setFromAxisAngle(axis,angle));model.material=exportMaterial(material);renderer.render(scene,camera);},
  dispose(){for(const material of materials.values())material.dispose();environment.dispose();glassEnvironment?.dispose();renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();}
 };
}

function delay(ms,signal){return new Promise((resolve,reject)=>{
 abortIfNeeded(signal);const cancelled=()=>{clearTimeout(timer);reject(new DOMException('Export cancelled','AbortError'));};
 const timer=setTimeout(()=>{signal?.removeEventListener('abort',cancelled);resolve();},Math.max(0,ms));signal?.addEventListener('abort',cancelled,{once:true});
});}

export async function recordTurntable(studio,{seconds,signal,onProgress=()=>{}}){
 const type=typeof MediaRecorder==='undefined'?null:videoType(mime=>MediaRecorder.isTypeSupported(mime));
 if(!type||!studio.canvas.captureStream)throw Error('이 브라우저는 영상 저장을 지원하지 않습니다. 최신 Chrome 또는 Edge를 사용해주세요.');
 const stream=studio.canvas.captureStream(VIDEO_FPS),chunks=[];
 let recorder,error,stopped,resolveStopped;
 try{
  recorder=new MediaRecorder(stream,{mimeType:type.mime,videoBitsPerSecond:12000000});
  stopped=new Promise(resolve=>resolveStopped=resolve);recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=resolveStopped;recorder.onerror=e=>{error=e.error||Error('영상 저장에 실패했습니다.');};
  studio.render(0);abortIfNeeded(signal);recorder.start();const start=performance.now(),frames=seconds*VIDEO_FPS;
  for(let frame=1;frame<=frames;frame++){
   await delay(start+frame*1000/VIDEO_FPS-performance.now(),signal);abortIfNeeded(signal);
   if(document.hidden)throw Error('영상 저장 중에는 이 탭을 열어두세요. 다시 시도해주세요.');
   if(error)throw error;
   // End on the frame before 2π; duplicating the first frame creates a pause.
   if(frame<frames)studio.render(loopAngle(frame,frames));
   onProgress(frame/frames);
  }
  recorder.stop();await stopped;abortIfNeeded(signal);if(error)throw error;
  let blob=new Blob(chunks,{type:recorder.mimeType});if(!blob.size)throw Error('영상 저장에 실패했습니다.');
  if(type.extension==='webm'){const {fixWebmDuration}=await import('@fix-webm-duration/fix');blob=await fixWebmDuration(blob,seconds*1000,{logger:false});}
  abortIfNeeded(signal);return {blob,extension:type.extension};
 }finally{
  if(recorder&&recorder.state!=='inactive'){recorder.stop();if(stopped)await stopped;}
  stream.getTracks().forEach(track=>track.stop());
 }
}
