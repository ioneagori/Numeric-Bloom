import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { DEFAULTS, PRESETS, sampleShape, visibleSamples, contourShape, projectFromJSON } from './shape.js';
import { MATERIALS, makeMaterial, makeMicrotexture, makeGlassEnvironment, randomAppearance } from './materials.js';
import { t, initLanguage, onLanguageChange } from './i18n.js';
import { initDropdowns } from './dropdown.js';
import { LINE_COLOR, zoom2D, pointToScreen, screenToPoint } from './view.js';
import { createVariations } from './variations.js';
import { materialSettings, videoType } from './export-plan.js';
import { createExportStudio, canvasBlob, recordTurntable, abortIfNeeded } from './export-studio.js';
import { createDwellPlacer, indexIsExtended, canPlaceHandPoint } from './hand-input.js';
import { drawTrackedHands } from './hand-preview.js';

const $=id=>document.getElementById(id);
let state={version:2,points:[],settings:{...DEFAULTS},generated:false};
let mode='2d',showNodes=false,samples=[],outline='',history=[],future=[],figure=1,mesh=null,workerId=0,readyId=0;
let width=1,height=1,scale=1,toastTimer,buildTimer,drag=null,exporting=false;
let workerBusy=false,pendingJob=null,activeJob=null,geometryEpoch=0,shapeFrame=0,visualSettings={...DEFAULTS};
let fullSamples=[],isGrowing=false,growthFrame=0,growthProgress=0;
let flatView={zoom:1,panX:0,panY:0},autoRotateEnabled=true;
let variationBase=null,variationCandidates=[],variationSelected=-1,exportAbort=null;
let auto3DOnReady=false;
const stage=$('stage'),canvas=$('flat'),ctx=canvas.getContext('2d');
const copy=()=>structuredClone(state);
function toast(message){$('toast').dataset.message=message;$('toast').textContent=t(message);$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3500);}
function checkpoint(){history.push(copy());if(history.length>60)history.shift();future=[];updateHistory();}
function updateHistory(){$('undo').disabled=!history.length;$('redo').disabled=!future.length;}
function undo(){if(!history.length)return;future.push(copy());state=history.pop();syncControls();rebuild();updateHistory();}
function redo(){if(!future.length)return;history.push(copy());state=future.pop();syncControls();rebuild();updateHistory();}

let renderer,scene,camera,controls,object,texture,environment,webgl=true;
try{
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
 renderer.setClearColor('#ffffff',0);renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
 $('three-view').appendChild(renderer.domElement);scene=new THREE.Scene();
 camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,20);camera.position.set(0,0,4);
 controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.enablePan=true;controls.screenSpacePanning=true;controls.minZoom=.15;controls.maxZoom=4;controls.autoRotateSpeed=.75;
 controls.addEventListener('change',updateZoomReadout);
 object=new THREE.Group();object.rotation.set(-.16,-.22,-.32);scene.add(object);
 const pmrem=new THREE.PMREMGenerator(renderer);const room=new RoomEnvironment();environment=pmrem.fromScene(room,.04);scene.environment=environment.texture;room.dispose();pmrem.dispose();
 scene.add(new THREE.HemisphereLight('#ffffff','#676f50',2));
 const key=new THREE.DirectionalLight('#fff5e3',3);key.position.set(-3,4,5);scene.add(key);
 const rim=new THREE.DirectionalLight('#e3eaff',2);rim.position.set(3,-1,-2);scene.add(rim);
 texture=makeMicrotexture();
 texture.glassEnvironment=makeGlassEnvironment(renderer).texture;
 renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();webgl=false;setMode('2d');toast('3D 연결이 중단되었습니다. 페이지를 새로고침하면 복구할 수 있어요.');});
}catch(error){webgl=false;mode='2d';toast('이 브라우저에서는 2D 모드로 이용할 수 있어요. 3D는 WebGL 2 지원이 필요합니다.');}

const worker=new Worker(new URL('./geometry.worker.js',import.meta.url),{type:'module'});
worker.onmessage=({data})=>{
 workerBusy=false;
 const relevant=activeJob?.epoch===geometryEpoch;
 if(relevant&&data.error){$('stage-hint').textContent=t('3D 생성 오류 · 2D 편집은 계속할 수 있어요');toast('3D 표면을 만들지 못했습니다. 굵기나 점 위치를 조절해보세요.');}
 if(relevant&&!data.error){
  if(data.empty&&mesh){object.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();mesh=null;}
  if(!data.empty&&webgl){
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(data.position,3));g.setAttribute('normal',new THREE.BufferAttribute(data.normal,3));g.setAttribute('uv',new THREE.BufferAttribute(data.uv,2));g.setAttribute('tangent',new THREE.BufferAttribute(data.tangent,4));g.computeBoundingSphere();
   if(mesh){const previous=mesh.geometry;mesh.geometry=g;previous.dispose();}else{mesh=new THREE.Mesh(g,currentMaterial());mesh.name='Numeric Bloom';object.add(mesh);}
   const materialKey=currentMaterialKey();
   if(mesh.userData.materialKey!==materialKey){mesh.material.dispose();mesh.material=currentMaterial();mesh.userData.materialKey=materialKey;}
  }
  readyId=data.id;
  if(auto3DOnReady&&data.id===workerId&&!isGrowing&&state.generated&&mesh){auto3DOnReady=false;setMode('3d');}
  updateHint();updateNodes();
 }
 activeJob=null;sendPendingGeometry();updateWorkflowUI();
};
worker.onerror=()=>{toast('3D 생성기를 불러오지 못했습니다. 새로고침해주세요.');};

function sendPendingGeometry(){if(workerBusy||!pendingJob)return;workerBusy=true;activeJob=pendingJob;pendingJob=null;worker.postMessage(activeJob);}
function requestGeometry(settings=state.settings,resolution=100,progress=1){const id=++workerId;if(settings.edgeJitter>0)resolution=resolution===100?128:Math.max(80,resolution);const span=Math.max(1,...state.points.map(p=>Math.max(Math.abs(p.x),Math.abs(p.y))));resolution=Math.min(180,Math.ceil(resolution*Math.sqrt(span)));pendingJob={id,epoch:geometryEpoch,points:structuredClone(state.points),settings:{...settings},resolution,progress};if(webgl)sendPendingGeometry();else readyId=id;}
function updateHint(){$('stage-hint').textContent=t(isGrowing?'점을 따라 연결하는 중…':!state.generated?'점을 배치한 뒤 생성 버튼을 누르세요.':mode==='2d'?'휠로 확대·축소 · 점 드래그로 수정 · Shift+드래그로 화면 이동':'드래그로 회전 · 우클릭 드래그로 이동 · 휠로 확대·축소');}
function currentMaterialKey(){return isGrowing?'skyblue-growth':[state.settings.material,state.settings.color,state.settings.roughness].join(':');}
function currentMaterial(){return isGrowing?new THREE.MeshBasicMaterial({color:LINE_COLOR,toneMapped:false}):makeMaterial(state.settings,texture);}
function setAutoRotation(enabled){autoRotateEnabled=enabled;if(controls)controls.autoRotate=enabled&&mode==='3d'&&!!state.generated&&!isGrowing;$('auto-rotate').checked=enabled;}
function updateZoomReadout(){$('zoom-label').textContent=Math.round((mode==='2d'?flatView.zoom:camera?.zoom||1)*100)+'%';}
function changeZoom(factor,anchorX=0,anchorY=0){
 if(mode==='2d'){flatView=zoom2D(flatView,factor,anchorX,anchorY);drawFlat();updateNodes();}
 else if(webgl){camera.zoom=Math.max(controls.minZoom,Math.min(controls.maxZoom,camera.zoom*factor));camera.updateProjectionMatrix();controls.update();updateNodes();}
 updateZoomReadout();
}
function updateWorkflowUI(){
 const ready=!!state.generated&&!isGrowing&&!shapeFrame&&(!webgl||readyId===workerId);
 $('regenerate').disabled=exporting||state.points.length<2||isGrowing;$('save').disabled=exporting||!ready;$('export').disabled=exporting||!ready;
 $('variations-toggle').disabled=exporting||!ready;
 $('view-3d').disabled=!state.generated&&!isGrowing;stage.dataset.phase=isGrowing?'growing':state.generated?'formed':'points';
 $('point-count').textContent=t('점 {n}개',{n:state.points.length});$('empty-state').hidden=state.points.length>0;updateHint();
}
function cancelGrowth(){auto3DOnReady=false;cancelAnimationFrame(growthFrame);growthFrame=0;isGrowing=false;growthProgress=state.generated?1:0;}
function clearMesh(){if(mesh){object.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();mesh=null;}}
function fitShapeToView(){
 if(!webgl||!fullSamples.length)return;
 const bounds=new THREE.Box3(),depthScale=.22+state.settings.depth/100*1.3;
 for(const p of fullSamples){bounds.expandByPoint(new THREE.Vector3(p.x-p.r,p.y-p.r,-p.r*depthScale));bounds.expandByPoint(new THREE.Vector3(p.x+p.r,p.y+p.r,p.r*depthScale));}
 object.updateMatrixWorld();camera.updateMatrixWorld();bounds.applyMatrix4(new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse,object.matrixWorld));
 const fitZoom=Math.min(camera.right/Math.max(Math.abs(bounds.min.x),Math.abs(bounds.max.x),.1),camera.top/Math.max(Math.abs(bounds.min.y),Math.abs(bounds.max.y),.1))*.94;
 camera.zoom=Math.min(camera.zoom,fitZoom);camera.updateProjectionMatrix();
}
function updateGlassPreview(){stage.classList.toggle('glass-preview',mode==='3d'&&state.settings.material==='glass'&&state.points.length>1);}
function rangeProgress(){for(const input of document.querySelectorAll('input[type=range]'))input.style.setProperty('--progress',((Number(input.value)-Number(input.min))/(Number(input.max)-Number(input.min))*100)+'%');}
function syncControls(){
 for(const key of ['thickness','variation','depth','wander','edgeJitter','roughness']){$(key).value=state.settings[key];$(key+'-value').value=state.settings[key];}
 $('closed').checked=state.settings.closed;$('random-connections').checked=state.settings.randomConnections;$('random-hint').hidden=!state.settings.randomConnections;$('color').value=state.settings.color;
 document.querySelectorAll('[data-material]').forEach(b=>{const selected=b.dataset.material===state.settings.material;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',selected);});
 $('material-caption').textContent=MATERIALS[state.settings.material].caption;
 $('show-nodes').checked=showNodes;$('auto-rotate').checked=autoRotateEnabled;
 rangeProgress();updateGlassPreview();
}
function rebuild(defer=false,keepVariations=false){
 if(!keepVariations)closeVariations();
 cancelGrowth();
 cancelAnimationFrame(shapeFrame);shapeFrame=0;visualSettings={...state.settings};if(!defer)geometryEpoch++;
 if(state.points.length<2)state.generated=false;
 fullSamples=sampleShape(state.points,state.settings);samples=state.generated?fullSamples:[];outline=contourShape(samples).path;drawFlat();updateNodes();
 $('figure-no').textContent=String(figure).padStart(3,'0');$('export').disabled=true;
 clearTimeout(buildTimer);updateGlassPreview();
 if(!state.generated){pendingJob=null;readyId=++workerId;clearMesh();setMode('2d');updateWorkflowUI();return;}
 requestGeometry(state.settings,defer?72:100);
 if(defer)buildTimer=setTimeout(()=>requestGeometry(state.settings,100),140);
 updateWorkflowUI();
}
// Keep the current mesh on screen. A latest-only worker queue feeds an eased
// parameter animation, then replaces the preview with the full-quality mesh.
function animateShapeSettings(){
 closeVariations();
 if(isGrowing){state.generated=true;cancelGrowth();geometryEpoch++;pendingJob=null;}
 if(!state.generated){visualSettings={...state.settings};updateWorkflowUI();return;}
 clearTimeout(buildTimer);if(shapeFrame)return;$('export').disabled=true;
 let last=performance.now(),lastMesh=0;
 function frame(now){
  const amount=1-Math.exp(-Math.min(50,now-last)/55);last=now;let settled=true;
  for(const key of ['thickness','variation','depth','wander','edgeJitter']){const delta=state.settings[key]-visualSettings[key];if(Math.abs(delta)>.06)settled=false;visualSettings[key]+=delta*amount;}
  samples=sampleShape(state.points,visualSettings);outline=contourShape(samples,settled?420:260).path;drawFlat();
  if(now-lastMesh>34&&!settled){requestGeometry(visualSettings,72);lastMesh=now;}
  if(settled){visualSettings={...state.settings};shapeFrame=0;fullSamples=sampleShape(state.points,state.settings);samples=fullSamples;outline=contourShape(samples).path;drawFlat();requestGeometry(state.settings,100);updateWorkflowUI();return;}
  shapeFrame=requestAnimationFrame(frame);
 }
 shapeFrame=requestAnimationFrame(frame);
}
function generateShape(){
 if(state.points.length<2||isGrowing||exporting)return;closeVariations();checkpoint();cancelGrowth();cancelAnimationFrame(shapeFrame);shapeFrame=0;clearTimeout(buildTimer);
 state.settings.seed=Math.floor(Math.random()*2147483647);Object.assign(state.settings,randomAppearance(state.settings.seed,state.settings.material));syncControls();state.generated=false;figure++;geometryEpoch++;pendingJob=null;workerId++;clearMesh();
 fullSamples=sampleShape(state.points,state.settings);samples=[];outline='';isGrowing=true;growthProgress=0;visualSettings={...state.settings};
 if(mode==='3d')fitShapeToView();
 const duration=Math.min(6500,Math.max(1800,1400+state.points.length*140));const started=performance.now();let lastMesh=-Infinity;
 updateWorkflowUI();updateNodes();$('figure-no').textContent=String(figure).padStart(3,'0');
 function grow(now){
  growthProgress=Math.min(1,(now-started)/duration);samples=visibleSamples(fullSamples,growthProgress);outline=contourShape(samples,260).path;drawFlat();
  if(mode==='3d'&&now-lastMesh>75&&growthProgress<1){requestGeometry(state.settings,72,growthProgress);lastMesh=now;}
  if(growthProgress>=1){isGrowing=false;growthFrame=0;state.generated=true;auto3DOnReady=webgl;samples=fullSamples;outline=contourShape(samples).path;drawFlat();requestGeometry(state.settings,100);updateWorkflowUI();updateNodes();return;}
  growthFrame=requestAnimationFrame(grow);
 }
 growthFrame=requestAnimationFrame(grow);
}
function extentOf(values){return Math.max(.1,...values.map(p=>Math.max(Math.abs(p.x),Math.abs(p.y))+p.r))+.07;}
function drawFlat(target=ctx,size=null,background=false){
 const w=size||width,h=size||height,s=size?w/(extentOf(samples)*2):scale*flatView.zoom;
 if(!size){target.setTransform(window.devicePixelRatio||1,0,0,window.devicePixelRatio||1,0,0);target.clearRect(0,0,w,h);}else target.clearRect(0,0,w,h);
 if(background){target.fillStyle='#ffffff';target.fillRect(0,0,w,h);}
 if(!outline)return;target.save();target.translate(w/2+(size?0:flatView.panX),h/2+(size?0:flatView.panY));target.scale(s,-s);target.fillStyle=LINE_COLOR;target.fill(new Path2D(outline),'evenodd');target.restore();
}
function updateNodes(){
 const layer=$('nodes');layer.replaceChildren();if(mode==='3d'&&!showNodes&&!isGrowing)return;
 state.points.forEach((p,i)=>{
  const el=document.createElement('span');el.className='node';el.textContent=String(i+1).padStart(2,'0');
  let {x,y}=pointToScreen(p,width,height,scale,flatView);
  if(mode==='3d'&&webgl){const v=new THREE.Vector3(p.x,p.y,0);object.updateMatrixWorld();v.applyMatrix4(object.matrixWorld).project(camera);x=(v.x+1)*width/2;y=(1-v.y)*height/2;}
  el.style.left=x+'px';el.style.top=y+'px';layer.appendChild(el);
 });
}
function resize(){
 const r=stage.getBoundingClientRect();width=r.width;height=r.height;scale=Math.min(width,height)/1.8;
 const dpr=window.devicePixelRatio||1;canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);drawFlat();
 if(webgl){renderer.setSize(width,height);const min=Math.min(width,height);camera.left=-.9*width/min;camera.right=.9*width/min;camera.top=.9*height/min;camera.bottom=-.9*height/min;camera.updateProjectionMatrix();}
 if(mode==='3d')fitShapeToView();
 updateNodes();updateZoomReadout();
}
function setMode(next){
 if(next==='3d'&&!state.generated&&!isGrowing)return;
 if(next==='3d'&&!webgl){toast('3D는 WebGL 2 지원 브라우저에서 사용할 수 있어요.');return;}
 const previousMode=mode;mode=next;$('three-view').hidden=mode!=='3d';canvas.hidden=mode!=='2d';if(mode==='3d'&&previousMode!=='3d')fitShapeToView();
 for(const m of ['2d','3d']){$('view-'+m).classList.toggle('selected',mode===m);$('view-'+m).setAttribute('aria-pressed',mode===m);}
 if(controls)controls.enabled=mode==='3d';if(mode==='3d'&&isGrowing)requestGeometry(state.settings,72,growthProgress);updateHint();updateNodes();updateExportOptions();updateGlassPreview();updateZoomReadout();
}
function position(event){const r=canvas.getBoundingClientRect(),point=screenToPoint(event.clientX-r.left,event.clientY-r.top,width,height,scale,flatView);return {x:Math.max(-7.9,Math.min(7.9,point.x)),y:Math.max(-7.9,Math.min(7.9,point.y))};}
function nearest(p){return state.points.findIndex(q=>Math.hypot(q.x-p.x,q.y-p.y)<24/(scale*flatView.zoom));}
function addPoint(p){if(state.points.length>=100){toast('한 형태에 점을 최대 100개까지 사용할 수 있어요.');return;}if(state.points.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<.025)){toast('조금 떨어진 곳에 점을 찍어주세요.');return;}checkpoint();state.points.push(p);state.generated=false;rebuild();}
canvas.addEventListener('pointerdown',event=>{
 if(exporting)return;
 if(event.button===1||event.shiftKey){event.preventDefault();drag={kind:'pan',x:event.clientX,y:event.clientY,panX:flatView.panX,panY:flatView.panY};canvas.setPointerCapture(event.pointerId);return;}
 if(event.button!==0)return;const p=position(event),idx=nearest(p);
 if(idx>=0){checkpoint();drag={kind:'point',index:idx};canvas.setPointerCapture(event.pointerId);}else if(event.detail<2)addPoint(p);
});
canvas.addEventListener('pointermove',event=>{if(!drag)return;if(drag.kind==='pan'){flatView={...flatView,panX:drag.panX+event.clientX-drag.x,panY:drag.panY+event.clientY-drag.y};drawFlat();updateNodes();return;}state.points[drag.index]=position(event);rebuild(true);});
canvas.addEventListener('pointerup',()=>{if(drag){const pointEdit=drag.kind==='point';drag=null;if(pointEdit)rebuild();}});canvas.addEventListener('pointercancel',()=>{const pointEdit=drag?.kind==='point';drag=null;if(pointEdit)rebuild();});
canvas.addEventListener('wheel',event=>{event.preventDefault();const r=canvas.getBoundingClientRect(),unit=event.deltaMode===1?16:event.deltaMode===2?height:1;changeZoom(Math.exp(-event.deltaY*unit*.0015),event.clientX-r.left-width/2,event.clientY-r.top-height/2);},{passive:false});
function removePoint(event){event.preventDefault();const idx=nearest(position(event));if(idx<0)return;checkpoint();state.points.splice(idx,1);state.generated=false;rebuild();}
canvas.addEventListener('dblclick',removePoint);canvas.addEventListener('contextmenu',removePoint);
$('view-2d').onclick=()=>{auto3DOnReady=false;setMode('2d');};$('view-3d').onclick=()=>setMode('3d');
$('show-nodes').onchange=()=>{showNodes=$('show-nodes').checked;updateNodes();};
$('auto-rotate').onchange=()=>setAutoRotation($('auto-rotate').checked);
$('zoom-in').onclick=()=>changeZoom(1.2);$('zoom-out').onclick=()=>changeZoom(1/1.2);
$('fit').onclick=()=>{setAutoRotation(false);flatView={zoom:1,panX:0,panY:0};if(webgl){camera.position.set(0,0,4);camera.zoom=1;controls.target.set(0,0,0);camera.updateProjectionMatrix();object.rotation.set(-.16,-.22,-.32);controls.update();fitShapeToView();}drawFlat();updateNodes();updateZoomReadout();};
$('new').onclick=()=>{checkpoint();state.points=[];state.generated=false;flatView={zoom:1,panX:0,panY:0};setMode('2d');rebuild();};
document.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{checkpoint();state.points=PRESETS[b.dataset.preset].map(([x,y])=>({x,y}));state.generated=false;state.settings.closed=false;figure++;syncControls();rebuild();});
$('regenerate').onclick=generateShape;
$('undo').onclick=undo;$('redo').onclick=redo;
document.addEventListener('keydown',event=>{if(exporting||event.target.matches('input,select,textarea')||$('help-dialog').open)return;if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){event.preventDefault();event.shiftKey?redo():undo();}});
for(const key of ['thickness','variation','depth','wander','edgeJitter']){
 $(key).addEventListener('pointerdown',checkpoint);$(key).addEventListener('keydown',e=>{if(e.key.startsWith('Arrow'))checkpoint();});
 $(key).oninput=()=>{state.settings[key]=Number($(key).value);$(key+'-value').value=state.settings[key];rangeProgress();animateShapeSettings();};
}
$('closed').onchange=()=>{checkpoint();state.settings.closed=$('closed').checked;rebuild();};
$('random-connections').onchange=()=>{checkpoint();state.settings.randomConnections=$('random-connections').checked;state.generated=false;$('random-hint').hidden=!state.settings.randomConnections;rebuild();};
function updateMaterial(){closeVariations();if(mesh){mesh.material.dispose();mesh.material=currentMaterial();mesh.userData.materialKey=currentMaterialKey();}drawFlat();syncControls();}
document.querySelectorAll('[data-material]').forEach(b=>b.onclick=()=>{checkpoint();const name=b.dataset.material;state.settings.material=name;state.settings.color=MATERIALS[name].color;state.settings.roughness=MATERIALS[name].roughness;updateMaterial();if(state.generated||isGrowing)setMode('3d');});
$('color').addEventListener('pointerdown',checkpoint);$('color').oninput=()=>{state.settings.color=$('color').value;updateMaterial();};
$('roughness').addEventListener('pointerdown',checkpoint);$('roughness').addEventListener('keydown',e=>{if(e.key.startsWith('Arrow'))checkpoint();});$('roughness').oninput=()=>{state.settings.roughness=Number($('roughness').value);updateMaterial();};

const STORAGE='numeric-bloom-collection-v2';let collection=[];
try{const raw=JSON.parse(localStorage.getItem(STORAGE)||'[]');if(Array.isArray(raw))collection=raw.slice(0,18).flatMap(entry=>{try{return [projectFromJSON(entry)];}catch{return [];}});}catch{toast('브라우저 보관함을 읽을 수 없습니다. 프로젝트 파일로 저장할 수 있어요.');}
function svgText(path=outline,color=LINE_COLOR,extent=extentOf(samples)){return `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="${-extent} ${-extent} ${extent*2} ${extent*2}"><title>Numeric Bloom</title><g transform="scale(1,-1)"><path fill="${color}" fill-rule="evenodd" d="${path}"/></g></svg>`;}
function renderCollection(){
 const parent=$('collection');if(!collection.length)return;parent.replaceChildren();
 collection.forEach((entry,i)=>{const button=document.createElement('button');button.className='collection-item';button.title=t('보관한 형태 {n} 불러오기',{n:i+1});const img=document.createElement('img');img.alt=t('보관한 형태 {n}',{n:i+1});const entrySamples=sampleShape(entry.points,entry.settings);const path=contourShape(entrySamples,200).path;img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svgText(path,LINE_COLOR,extentOf(entrySamples)));const label=document.createElement('span');label.textContent=String(i+1).padStart(2,'0')+' / '+entry.settings.material;button.append(img,label);button.onclick=()=>{checkpoint();state=structuredClone(entry);state.generated=entry.generated??true;syncControls();rebuild();toast('보관한 형태를 불러왔어요.');};parent.appendChild(button);});
}
$('save').onclick=()=>{if(state.points.length<2)return;const next=[copy(),...collection].slice(0,18);try{localStorage.setItem(STORAGE,JSON.stringify(next));collection=next;renderCollection();toast('형태와 재질을 이 브라우저에 보관했어요.');}catch{toast('보관 공간이 부족합니다. BLOOM 프로젝트 파일로 저장해주세요.');}};

let variationRenderToken=0;
function closeVariations(){variationRenderToken++;$('variations-panel').hidden=true;$('variations-toggle').setAttribute('aria-expanded','false');variationBase=null;variationCandidates=[];}
function selectVariation(index){
 if(exporting)return;const next=index<0?variationBase:variationCandidates[index];if(!next)return;
 checkpoint();state=structuredClone(next);variationSelected=index;syncControls();rebuild(false,true);
 $('variation-original').setAttribute('aria-pressed',index<0);document.querySelectorAll('.variation-card').forEach((button,i)=>button.setAttribute('aria-pressed',i===index));
}
async function refreshVariations(){
 if(!variationBase)return;const token=++variationRenderToken;$('variation-grid').replaceChildren();$('variation-refresh').disabled=true;$('variation-grid').setAttribute('aria-busy','true');variationSelected=-2;
 variationCandidates=createVariations(variationBase,Math.floor(Math.random()*2147483647));
 const candidates=variationCandidates.map(project=>({project,samples:sampleShape(project.points,project.settings)})),extent=Math.max(...candidates.map(item=>extentOf(item.samples)));
 try{
  for(let i=0;i<candidates.length;i++){
   await new Promise(resolve=>setTimeout(resolve,0));if(token!==variationRenderToken)return;
   const button=document.createElement('button');button.className='variation-card';button.setAttribute('aria-label',t('변주 {n} 적용',{n:i+1}));button.setAttribute('aria-pressed','false');
   const image=document.createElement('img');image.alt='';image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svgText(contourShape(candidates[i].samples,180).path,LINE_COLOR,extent));
   const number=document.createElement('span');number.textContent=String(i+1).padStart(2,'0');button.append(image,number);button.onclick=()=>selectVariation(i);$('variation-grid').appendChild(button);
  }
 }finally{if(token===variationRenderToken){$('variation-refresh').disabled=false;$('variation-grid').setAttribute('aria-busy','false');}}
}
$('variations-toggle').onclick=()=>{if(exporting||!state.generated)return;if(!$('variations-panel').hidden){closeVariations();return;}toggleSettings(false);variationBase=copy();$('variations-panel').hidden=false;$('variations-toggle').setAttribute('aria-expanded','true');$('variation-original').setAttribute('aria-pressed','true');refreshVariations();};
$('variation-close').onclick=()=>{closeVariations();$('variations-toggle').focus();};$('variation-refresh').onclick=refreshVariations;$('variation-original').onclick=()=>selectVariation(-1);

function exportStudio(size,transparent,turntable=false){return createExportStudio({sourceRenderer:renderer,sourceScene:scene,sourceCamera:camera,object,mesh,size,transparent,turntable});}
function openExportProgress(title){$('export-progress-title').textContent=t(title);$('export-progress-value').value=0;$('export-progress-label').textContent=t('준비 중…');$('export-progress').showModal();}
function exportProgress(value,label){$('export-progress-value').value=value;$('export-progress-label').textContent=label;}
$('export-cancel').onclick=()=>exportAbort?.abort();$('export-progress').addEventListener('cancel',event=>{event.preventDefault();exportAbort?.abort();});
async function exportMaterialPack(signal){
 openExportProgress('재질 모음 저장');const names=[...document.querySelectorAll('#batch-options input:checked')].map(input=>input.value),files={};
 const studio=exportStudio(Number($('resolution').value),$('transparent').checked);
 try{
  for(let i=0;i<names.length;i++){
   abortIfNeeded(signal);const name=names[i],material=makeMaterial(materialSettings(state.settings,name),texture);
   try{exportProgress(i/names.length,t('재질 저장 중… {n}/{total}',{n:i+1,total:names.length}));studio.render(0,material);files[`Numeric-Bloom-${name}.png`]=new Uint8Array(await (await canvasBlob(studio.canvas)).arrayBuffer());}
   finally{material.dispose();}
   await new Promise(resolve=>setTimeout(resolve,0));
  }
  abortIfNeeded(signal);files['Numeric-Bloom.json']=new TextEncoder().encode(JSON.stringify(state,null,2));
  files['README.txt']=new TextEncoder().encode('Numeric Bloom material pack\nSame geometry, camera angle and framing. PNG files retain the selected background option.\nThe current material keeps its custom color/roughness; other materials use their defaults.\nImport Numeric-Bloom.json to edit the original shape.\n');
  exportProgress(1,t('ZIP 묶는 중…'));await new Promise(resolve=>setTimeout(resolve,0));abortIfNeeded(signal);
  const {zipSync}=await import('fflate');const zipped=zipSync(files,{level:0});abortIfNeeded(signal);download(new Blob([zipped],{type:'application/zip'}),'zip');
 }finally{studio.dispose();}
}

function updateExportOptions(){const format=$('format').value;$('resolution').disabled=!['png','pack'].includes(format);$('transparent').disabled=!['png','pack'].includes(format);$('video-options').hidden=format!=='video';$('batch-options').hidden=format!=='pack';$('export-note').textContent=t({png:'현재 {mode} 각도와 재질, 전체 형태에 맞춰 저장합니다. 점과 UI는 포함되지 않습니다.',svg:'평면 실루엣을 벡터 경로로 저장합니다. 3D 재질과 조명은 포함되지 않습니다.',glb:'형태와 PBR 재질을 저장합니다. Blender 등에서 조명을 설정해 사용할 수 있어요.',json:'점, 형태 설정, 시드, 재질을 저장합니다. 불러온 뒤 계속 편집할 수 있어요.',video:'흰 배경에서 한 바퀴 회전합니다. WebM 또는 MP4로 저장하며 저장 중에는 이 탭을 열어두세요.',pack:'같은 3D 형태와 각도로 재질별 PNG를 ZIP 하나에 저장합니다. 현재 재질의 색상 설정은 유지합니다.'}[format],{mode:mode.toUpperCase()});}
$('format').onchange=updateExportOptions;
function download(blob,extension){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`Numeric-Bloom-${state.settings.material}-${state.settings.seed}.${extension}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
async function pngBlob(size){
 if(mode==='2d'){const target=document.createElement('canvas');target.width=target.height=size;drawFlat(target.getContext('2d'),size,!$('transparent').checked);return canvasBlob(target);}
 if(!webgl||!mesh||readyId!==workerId)throw Error('3D 형태가 완성된 뒤 저장해주세요.');
 const studio=exportStudio(size,$('transparent').checked);try{studio.render();return await canvasBlob(studio.canvas);}finally{studio.dispose();}
}
const exportButtonMarkup=$('export').innerHTML;
$('export').onclick=async()=>{
 if(exporting||state.points.length<2)return;const type=$('format').value;
 if(type==='pack'&&!document.querySelector('#batch-options input:checked')){toast('재질을 하나 이상 선택해주세요.');return;}
 if(['video','pack','glb'].includes(type)&&(!webgl||!mesh||readyId!==workerId)){toast('3D 형태가 완성된 뒤 저장해주세요.');return;}
 if(type==='video'&&(typeof MediaRecorder==='undefined'||!videoType(mime=>MediaRecorder.isTypeSupported(mime)))){toast('이 브라우저는 영상 저장을 지원하지 않습니다. 최신 Chrome 또는 Edge를 사용해주세요.');return;}
 exporting=true;exportAbort=new AbortController();if(controls)controls.enabled=false;updateWorkflowUI();$('export').querySelector('span').textContent=t('저장 중…');
 try{
  if(type==='png')download(await pngBlob(Number($('resolution').value)),'png');
  if(type==='svg')download(new Blob([svgText()],{type:'image/svg+xml'}),'svg');
  if(type==='json')download(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),'json');
  if(type==='video'){
   openExportProgress('회전 영상 저장');const studio=exportStudio(Number($('video-size').value),false,true);
   try{$('export-preview').appendChild(studio.canvas);const result=await recordTurntable(studio,{seconds:Number($('video-duration').value),signal:exportAbort.signal,onProgress:value=>exportProgress(value,t('영상 만드는 중… {n}%',{n:Math.round(value*100)}))});download(result.blob,result.extension);}
   finally{studio.dispose();}
  }
  if(type==='pack')await exportMaterialPack(exportAbort.signal);
  if(type==='glb'){
   if(!webgl||!mesh||readyId!==workerId)throw Error('3D 형태가 완성된 뒤 저장해주세요.');
   const exportMesh=mesh.clone();exportMesh.material=mesh.material.clone();exportMesh.geometry=mesh.geometry.clone();
   // The viewport draws the rear surface for its optical rim. glTF volume
   // materials describe a closed solid and require single-sided rendering.
   if(state.settings.material==='glass'){exportMesh.material.side=THREE.FrontSide;exportMesh.geometry.deleteAttribute('tangent');exportMesh.geometry.deleteAttribute('uv');}
   exportMesh.rotation.copy(object.rotation);exportMesh.updateMatrixWorld();
   try{const glb=await new GLTFExporter().parseAsync(exportMesh,{binary:true,onlyVisible:true});download(new Blob([glb],{type:'model/gltf-binary'}),'glb');}
   finally{exportMesh.geometry.dispose();exportMesh.material.dispose();}
  }
  toast('그래픽 소스를 다운로드했어요.');
 }catch(error){toast(error.name==='AbortError'?'저장을 취소했어요.':error.message||'저장에 실패했습니다. 해상도를 낮춰 다시 시도해주세요.');}
 finally{exporting=false;exportAbort=null;if(controls)controls.enabled=mode==='3d';$('export-progress').close();$('export-preview').replaceChildren();$('export').innerHTML=exportButtonMarkup;$('export').querySelector('span').textContent=t('다운로드');updateWorkflowUI();}
};
$('import').onclick=()=>$('import-file').click();$('import-file').onchange=async event=>{const file=event.target.files[0];if(!file)return;try{if(file.size>200000)throw Error('프로젝트 파일이 너무 큽니다.');const next=projectFromJSON(JSON.parse(await file.text()));checkpoint();state=next;state.generated=next.generated??true;syncControls();rebuild();toast('프로젝트를 불러왔어요.');}catch(error){toast(error.message||'프로젝트를 열 수 없습니다.');}finally{event.target.value='';}};
$('help').onclick=()=>$('help-dialog').showModal();$('close-help').onclick=()=>$('help-dialog').close();$('help-dialog').onclick=event=>{if(event.target===$('help-dialog')){const r=$('help-dialog').getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)$('help-dialog').close();}};
function toggleSettings(open){closeDropdowns();if(open)closeVariations();$('settings-panel').hidden=!open;$('settings-toggle').setAttribute('aria-expanded',open);}
$('settings-toggle').onclick=()=>toggleSettings($('settings-panel').hidden);$('settings-close').onclick=()=>toggleSettings(false);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!exporting){toggleSettings(false);closeVariations();}});

// Hand is the default input mode. Request new permission only from the camera
// button; an already-authorized camera can resume automatically on page entry.
let handEngine=null,handStream=null,handRunning=false,handStarting=false,handFrame=0,pinched=false,lastPinch=0,handPosition=null;
let handGesture='hold';const handDwell=createDwellPlacer();
let handPreviewMode='camera';try{const stored=localStorage.getItem('numeric-bloom-hand-preview');if(['camera','hand','both'].includes(stored))handPreviewMode=stored;}catch{}
const trackedHandCanvas=$('hand-preview'),trackedHandCtx=trackedHandCanvas.getContext('2d');
function selectHandPreview(next){
 handPreviewMode=next;$('hand-box').dataset.preview=next;
 for(const value of ['camera','hand','both'])$('preview-'+value).setAttribute('aria-pressed',value===next);
 $('camera-preview').hidden=next==='hand';$('tracked-preview').hidden=next==='camera';
 try{localStorage.setItem('numeric-bloom-hand-preview',next);}catch{}
}
for(const value of ['camera','hand','both'])$('preview-'+value).onclick=()=>selectHandPreview(value);
function renderTrackedHandPreview(hands=[]){
 if(handPreviewMode==='camera'&&hands?.length)return;
 const video=$('hand-video'),w=video.videoWidth||640,h=video.videoHeight||480;
 if(trackedHandCanvas.width!==w||trackedHandCanvas.height!==h){trackedHandCanvas.width=w;trackedHandCanvas.height=h;}
 drawTrackedHands(trackedHandCtx,hands,w,h);
}
function handInstruction(){return mode==='3d'?'3D 완성 · 점을 더 찍으려면 2D로 전환하세요.':handGesture==='hold'?'검지를 펴고 0.8초 멈추세요. 다음 점은 다른 위치로 이동하세요.':'검지로 이동 · 엄지와 검지를 모아 점 찍기';}
function handStatus(message){$('hand-status').dataset.message=message;$('hand-status').textContent=t(message);}
function cameraUI(on){$('hand-box').hidden=!on;$('hand-box').classList.toggle('has-preview',handRunning);$('hand-input').classList.toggle('selected',on);$('hand-input').setAttribute('aria-pressed',on);$('mouse-input').setAttribute('aria-pressed',!on);$('hand-video').hidden=!handRunning;$('hand-previews').hidden=!handRunning;$('start-camera').hidden=handRunning;$('start-camera').disabled=handStarting;}
function resetHandCursor(){pinched=false;handPosition=null;handDwell.update(null,performance.now());$('hand-cursor').hidden=true;$('hand-cursor').style.setProperty('--dwell','0%');}
async function stopCamera(){handRunning=false;handStarting=false;cancelAnimationFrame(handFrame);handStream?.getTracks().forEach(track=>track.stop());handStream=null;$('hand-video').srcObject=null;renderTrackedHandPreview();if(handEngine){const engine=handEngine;handEngine=null;await engine.close().catch(()=>{});}resetHandCursor();handDwell.reset();cameraUI(false);$('hand-input').disabled=false;}
function selectHandGesture(gesture){handGesture=gesture;handDwell.reset();pinched=false;for(const value of ['hold','pinch'])$('gesture-'+value).setAttribute('aria-pressed',value===gesture);if(!handStarting)handStatus(handInstruction());}
$('gesture-hold').onclick=()=>selectHandGesture('hold');$('gesture-pinch').onclick=()=>selectHandGesture('pinch');
async function startCamera(){
 if(handRunning||handStarting)return;handStarting=true;$('hand-input').disabled=true;cameraUI(true);handStatus('카메라와 손 인식 모델을 준비하고 있어요…');
 try{
  const base='https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/';
  if(!window.Hands)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=base+'hands.js';script.crossOrigin='anonymous';script.onload=resolve;script.onerror=()=>reject(Error('손 인식 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인해주세요.'));document.head.appendChild(script);});
  if(!handStarting)return;
  const stream=await navigator.mediaDevices.getUserMedia({video:{width:480,height:360,facingMode:'user'},audio:false});
  if(!handStarting){stream.getTracks().forEach(track=>track.stop());return;}handStream=stream;
  $('hand-video').srcObject=handStream;await $('hand-video').play();if(!handStarting)return;
  handEngine=new window.Hands({locateFile:file=>base+file});handEngine.setOptions({maxNumHands:1,modelComplexity:0,minDetectionConfidence:.65,minTrackingConfidence:.65});
  handEngine.onResults(results=>{
   if(!handRunning)return;renderTrackedHandPreview(results.multiHandLandmarks);
   const now=performance.now(),landmarks=results.multiHandLandmarks?.[0];
   const panelOpen=!$('settings-panel').hidden||!$('variations-panel').hidden||$('help-dialog').open;
   if(!canPlaceHandPoint({mode,isGrowing,exporting,auto3DOnReady,panelOpen})){resetHandCursor();handStatus(mode==='3d'?handInstruction():panelOpen?'설정을 닫으면 손으로 점을 찍을 수 있습니다.':'점을 따라 연결하는 중…');return;}
   if(!landmarks){resetHandCursor();handStatus('카메라에 손을 보여주고 검지를 펴세요.');return;}
   const tip=landmarks[8],thumb=landmarks[4],wrist=landmarks[0],knuckle=landmarks[9];
   const desired={x:Math.max(28,Math.min(width-28,((1-tip.x)-.12)/.76*width)),y:Math.max(28,Math.min(height-28,(tip.y-.12)/.76*height))};
   if(!handPosition)handPosition=desired;else{handPosition.x+=(desired.x-handPosition.x)*.35;handPosition.y+=(desired.y-handPosition.y)*.35;}
   const cursor=$('hand-cursor');cursor.hidden=false;cursor.style.left=handPosition.x+'px';cursor.style.top=handPosition.y+'px';
   let place=false,progress=0;
   if(handGesture==='hold'){
    if(indexIsExtended(landmarks)){const result=handDwell.update(handPosition,now);place=result.place;progress=result.progress;handStatus(handInstruction());}
    else{handDwell.update(null,now);handStatus('검지를 펴서 이동한 뒤 잠깐 멈추세요.');}
   }else{
    const palm=Math.max(.02,Math.hypot(wrist.x-knuckle.x,wrist.y-knuckle.y)),ratio=Math.hypot(tip.x-thumb.x,tip.y-thumb.y)/palm;
    if(ratio<.3&&!pinched){pinched=true;if(now-lastPinch>650){place=true;lastPinch=now;}}else if(ratio>.48)pinched=false;
    progress=pinched?1:0;handStatus(handInstruction());
   }
   cursor.style.setProperty('--dwell',(progress*100)+'%');cursor.classList.toggle('pinched',place||pinched);
   if(place){const p=screenToPoint(handPosition.x,handPosition.y,width,height,scale,flatView);addPoint({x:Math.max(-7.9,Math.min(7.9,p.x)),y:Math.max(-7.9,Math.min(7.9,p.y))});}
  });
  handRunning=true;handStarting=false;$('hand-input').disabled=false;cameraUI(true);handStatus(handInstruction());
  async function frame(){if(!handRunning)return;try{await handEngine.send({image:$('hand-video')});}catch{if(handRunning){toast('손 인식이 중단되었습니다. 마우스로 계속 편집할 수 있어요.');stopCamera();}return;}if(handRunning)handFrame=requestAnimationFrame(frame);}
  frame();
 }catch(error){await stopCamera();toast(error.name==='NotAllowedError'?'카메라 권한이 없어 마우스 입력을 유지합니다.':error.name==='NotFoundError'?'연결된 카메라가 없습니다.':error.message||'손 인식을 시작할 수 없습니다.');}
}
async function initializeHandInput(){
 selectHandPreview(handPreviewMode);renderTrackedHandPreview();cameraUI(true);handStatus('카메라를 켜면 검지로 이동하고 잠깐 멈춰 점을 찍습니다.');
 try{const permission=await navigator.permissions?.query({name:'camera'});if(permission?.state==='granted'&&!$('hand-box').hidden&&!document.hidden)startCamera();}catch{}
}
$('hand-input').onclick=startCamera;$('start-camera').onclick=startCamera;$('stop-camera').onclick=stopCamera;$('mouse-input').onclick=stopCamera;

document.addEventListener('visibilitychange',()=>{if(document.hidden&&(handRunning||handStarting))stopCamera();});window.addEventListener('pagehide',stopCamera);
new ResizeObserver(resize).observe(stage);
let lastFrame=performance.now();
function animate(now=performance.now()){requestAnimationFrame(animate);const delta=Math.min(.05,(now-lastFrame)/1000);lastFrame=now;if(webgl&&mode==='3d'&&!document.hidden&&!exporting){controls.autoRotate=autoRotateEnabled&&!!state.generated&&!isGrowing;controls.update(delta);renderer.render(scene,camera);if(showNodes||isGrowing)updateNodes();}}animate();
const closeDropdowns=initDropdowns();
onLanguageChange(()=>{updateWorkflowUI();updateExportOptions();document.querySelectorAll('.variation-card').forEach((button,i)=>button.setAttribute('aria-label',t('변주 {n} 적용',{n:i+1})));if($('toast').dataset.message)$('toast').textContent=t($('toast').dataset.message);renderCollection();if($('hand-status').dataset.message)$('hand-status').textContent=t($('hand-status').dataset.message);});
initLanguage();syncControls();setMode(mode);resize();rebuild();updateHistory();renderCollection();initializeHandInput();
