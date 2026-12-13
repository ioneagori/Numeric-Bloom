import { random } from './shape.js';

// Each candidate is an independent editable project. Reopening or translating
// the tray never rerolls it or changes the user's point positions/material.
export function createVariations(project, roundSeed, count=6){
 const rng=random(roundSeed),clamp=(v,min,max)=>Math.max(min,Math.min(max,Math.round(v)));
 return Array.from({length:count},(_,i)=>{
  const candidate=structuredClone(project),s=candidate.settings;
  s.seed=Math.floor(rng()*2147483647);
  s.thickness=clamp(s.thickness*(.72+rng()*.57),18,90);
  s.variation=clamp(s.variation+(rng()-.5)*65,0,100);
  s.wander=clamp(s.wander+(rng()-.5)*55,0,100);
  // Keep a deliberately smooth original smooth; vary existing texture gently.
  s.edgeJitter=s.edgeJitter?clamp(s.edgeJitter+(rng()-.5)*28,0,100):0;
  candidate.generated=true;return candidate;
 });
}
