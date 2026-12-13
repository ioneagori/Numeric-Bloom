import * as THREE from 'three';
import { random } from './shape.js';
export const MATERIALS={
 chrome:{caption:'LIQUID CHROME',color:'#dce3e4',roughness:18,metalness:1,clearcoat:1},
 clay:{caption:'SOFT TERRACOTTA',color:'#ce8d70',roughness:76,metalness:0},
 glass:{caption:'CLEAR OPTICAL GLASS',color:'#d5edf8',roughness:3,metalness:0,transmission:1,thickness:.85,ior:1.52,attenuationColor:'#9ccce5',attenuationDistance:.9,clearcoat:1,clearcoatRoughness:.015,transparent:true,opacity:.5,depthWrite:false},
 pearl:{caption:'IRIDESCENT PEARL',color:'#fff5ff',roughness:16,metalness:.38,iridescence:1,iridescenceIOR:1.45,iridescenceThicknessRange:[140,780],clearcoat:1,clearcoatRoughness:.07,ior:1.48,sheen:.45,sheenColor:'#d9d3ff',sheenRoughness:.3},
 grain:{caption:'TACTILE GRAIN',color:'#a0ad7d',roughness:88,metalness:0},
 ink:{caption:'MIDNIGHT INK',color:'#343e30',roughness:32,metalness:.12,clearcoat:.7}
};
const COLOR_PALETTES={
 chrome:['#f2bdd7','#c2dfef','#d7e4b2','#e3cef5','#e7c4a2'],
 clay:['#df967c','#d5afdf','#b0cda6','#deb66c','#a5bfdf'],
 glass:['#d5edf8','#f5dce9','#dcf4dd','#e8def7','#f8e7ca'],
 pearl:['#fff5ff','#f3fff8','#fff9e8','#f3f2ff','#fff1ec'],
 grain:['#c2cfa5','#c9b1d1','#d7ab91','#a8c7cf','#d4c582'],
 ink:['#303253','#493647','#244c48','#563c30','#353535']
};
export function randomAppearance(seed,previousMaterial){
 const rng=random(seed^0x4a91b3),names=Object.keys(MATERIALS).filter(name=>name!==previousMaterial),material=names[Math.floor(rng()*names.length)];
 const palette=COLOR_PALETTES[material];return {material,color:palette[Math.floor(rng()*palette.length)],roughness:MATERIALS[material].roughness};
}
export function makeMicrotexture(){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const ctx=canvas.getContext('2d');const data=ctx.createImageData(256,256);const rng=random(91);
 for(let i=0;i<data.data.length;i+=4){const v=100+Math.floor(rng()*155);data.data[i]=data.data[i+1]=data.data[i+2]=v;data.data[i+3]=255;}
 ctx.putImageData(data,0,0);const texture=new THREE.CanvasTexture(canvas);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
 const normalCanvas=document.createElement('canvas');normalCanvas.width=normalCanvas.height=256;const normalCtx=normalCanvas.getContext('2d');const normals=normalCtx.createImageData(256,256);
 const value=(x,y)=>data.data[(((y+256)%256)*256+(x+256)%256)*4]/255;
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){
  const nx=(value(x-1,y)-value(x+1,y))*1.8,ny=(value(x,y-1)-value(x,y+1))*1.8,l=Math.hypot(nx,ny,1),i=(y*256+x)*4;
  normals.data[i]=(nx/l*.5+.5)*255;normals.data[i+1]=(ny/l*.5+.5)*255;normals.data[i+2]=(1/l*.5+.5)*255;normals.data[i+3]=255;
 }
 normalCtx.putImageData(normals,0,0);const normalTexture=new THREE.CanvasTexture(normalCanvas);normalTexture.wrapS=normalTexture.wrapT=THREE.RepeatWrapping;
 const pearlCanvas=document.createElement('canvas'),filmCanvas=document.createElement('canvas');pearlCanvas.width=pearlCanvas.height=filmCanvas.width=filmCanvas.height=256;
 const pearlCtx=pearlCanvas.getContext('2d'),filmCtx=filmCanvas.getContext('2d'),pearlData=pearlCtx.createImageData(256,256),filmData=filmCtx.createImageData(256,256);
 const palette=[[232,196,234],[172,220,215],[242,221,177],[187,186,232],[232,196,234]];
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){
  const sx=x/256*Math.PI*2,sy=y/256*Math.PI*2,wave=Math.max(0,Math.min(.9999,.5+.27*Math.sin(sx+.8*Math.sin(sy))+.2*Math.cos(sy-.35*Math.sin(sx))));
  const position=wave*4,index=Math.floor(position),blend=position-index,i=(y*256+x)*4;
  for(let c=0;c<3;c++)pearlData.data[i+c]=palette[index][c]+(palette[index+1][c]-palette[index][c])*blend;
  pearlData.data[i+3]=255;filmData.data[i]=filmData.data[i+1]=filmData.data[i+2]=wave*255;filmData.data[i+3]=255;
 }
 pearlCtx.putImageData(pearlData,0,0);filmCtx.putImageData(filmData,0,0);
 const pearlColor=new THREE.CanvasTexture(pearlCanvas),pearlThickness=new THREE.CanvasTexture(filmCanvas);pearlColor.colorSpace=THREE.SRGBColorSpace;
 for(const map of [pearlColor,pearlThickness]){map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.set(.55,.55);}
 return {height:texture,normal:normalTexture,pearlColor,pearlThickness};
}
export function makeMaterial(settings,texture){
 const {caption,color,roughness,...properties}=MATERIALS[settings.material];
 const material=new THREE.MeshPhysicalMaterial({...properties,color:settings.color,roughness:Math.max(.025,settings.roughness/100),envMapIntensity:1.25,side:THREE.FrontSide});
 if(settings.material==='grain'){material.normalMap=texture.normal;material.normalScale.set(.7,.7);material.roughnessMap=texture.height;}
 if(settings.material==='clay'){material.normalMap=texture.normal;material.normalScale.set(.07,.07);}
 if(settings.material==='pearl'){material.map=texture.pearlColor;material.iridescenceThicknessMap=texture.pearlThickness;material.envMapIntensity=1.35;}
 if(settings.material==='glass'){
  material.envMap=texture.glassEnvironment||null;material.envMapIntensity=1.65;material.roughness=Math.max(.008,settings.roughness/100);material.side=THREE.DoubleSide;
  // PNG cutouts need an alpha profile as well as physical transmission. Keep
  // the core clear and retain reflected light at grazing angles. The portable
  // GLB uses the corresponding standard transmission / alpha-blend material.
  material.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`#include <opaque_fragment>
   float edgeReflection = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 1.8);
   gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.27, 0.46, 0.57), edgeReflection * 0.44);
   gl_FragColor.a = gl_FrontFacing ? mix(0.18 + roughnessFactor * 0.22, 0.90, edgeReflection) : mix(0.045, 0.32, edgeReflection);
  `);};
  material.customProgramCacheKey=()=> 'bloom-clear-glass-v3';
 }
 material.name='Numeric Bloom / '+settings.material;return material;
}

export function makeGlassEnvironment(renderer){
 const studio=new THREE.Scene();studio.background=new THREE.Color('#718698');
 const box=new THREE.Mesh(new THREE.BoxGeometry(12,12,12),new THREE.MeshBasicMaterial({color:'#3d5263',side:THREE.BackSide}));studio.add(box);
 const panels=[];
 for(const [x,y,z,w,h,r,g,b,rotation] of [[-3,1,0,2,7,5,5.5,6,Math.PI/2],[3,0,0,1.4,5,8,8,8,-Math.PI/2],[0,4,0,5,2,6,6,6,0],[0,-2,-4,5,3,.12,.2,.3,0]]){
  const mat=new THREE.MeshBasicMaterial({color:new THREE.Color().setRGB(r,g,b),side:THREE.DoubleSide});const panel=new THREE.Mesh(new THREE.PlaneGeometry(w,h),mat);panel.position.set(x,y,z);panel.rotation.y=rotation;if(y===4)panel.rotation.x=Math.PI/2;studio.add(panel);panels.push(panel);
 }
 const generator=new THREE.PMREMGenerator(renderer);const result=generator.fromScene(studio,.04);generator.dispose();box.geometry.dispose();box.material.dispose();panels.forEach(p=>{p.geometry.dispose();p.material.dispose();});return result;
}
