// Pixel-based dwell is independent of canvas zoom. A fresh point requires
// moving away, so a stationary hand cannot keep placing duplicate points.
export function createDwellPlacer({duration=800,radius=22,rearmDistance=52,maxGap=250}={}){
 let anchor=null,started=0,lastTime=null,lastPlaced=null;
 return {
  reset(){anchor=null;started=0;lastTime=null;lastPlaced=null;},
  update(point,now){
   const gap=lastTime===null?0:now-lastTime;lastTime=now;
   if(!point){anchor=null;return {progress:0,place:false};}
   if(lastPlaced&&Math.hypot(point.x-lastPlaced.x,point.y-lastPlaced.y)<rearmDistance){anchor=null;return {progress:0,place:false};}
   if(!anchor||gap>maxGap||gap<0||Math.hypot(point.x-anchor.x,point.y-anchor.y)>radius){anchor={...point};started=now;}
   const progress=Math.max(0,Math.min(1,(now-started)/duration));
   if(progress>=1){lastPlaced={...point};anchor=null;return {progress:1,place:true};}
   return {progress,place:false};
  }
 };
}
export function indexIsExtended(landmarks){
 const base=landmarks?.[5],joint=landmarks?.[6],tip=landmarks?.[8];if(!base||!joint||!tip)return false;
 return Math.hypot(tip.x-base.x,tip.y-base.y)>Math.hypot(joint.x-base.x,joint.y-base.y)*1.45;
}
export function canPlaceHandPoint({mode,isGrowing,exporting,auto3DOnReady,panelOpen=false}){return mode==='2d'&&!isGrowing&&!exporting&&!auto3DOnReady&&!panelOpen;}
