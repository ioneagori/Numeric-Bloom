import { sampleShape, visibleSamples, buildGeometry } from './shape.js';
self.onmessage=({data})=>{
 try{
  const samples=visibleSamples(sampleShape(data.points,data.settings),data.progress??1);
  const g=buildGeometry(samples,data.settings.depth,data.resolution||100);
  if(!g){self.postMessage({id:data.id,empty:true});return;}
  const position=g.attributes.position.array,normal=g.attributes.normal.array,uv=g.attributes.uv.array,tangent=g.attributes.tangent.array;
  self.postMessage({id:data.id,position,normal,uv,tangent},[position.buffer,normal.buffer,uv.buffer,tangent.buffer]);g.dispose();
 }catch(error){self.postMessage({id:data.id,error:error.message});}
};
