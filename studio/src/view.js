export const LINE_COLOR='#add8e6';
export function zoom2D(view,factor,anchorX=0,anchorY=0){
 const zoom=Math.max(.3,Math.min(4,view.zoom*factor)),ratio=zoom/view.zoom;
 return {zoom,panX:anchorX-(anchorX-view.panX)*ratio,panY:anchorY-(anchorY-view.panY)*ratio};
}
export function pointToScreen(point,width,height,scale,view){return {x:width/2+view.panX+point.x*scale*view.zoom,y:height/2+view.panY-point.y*scale*view.zoom};}
export function screenToPoint(x,y,width,height,scale,view){return {x:(x-width/2-view.panX)/(scale*view.zoom),y:-(y-height/2-view.panY)/(scale*view.zoom)};}
