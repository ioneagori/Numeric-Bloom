import { t, onLanguageChange } from './i18n.js';
export function initDropdowns(){
 const controls=[];let opened=null;
 function close(restoreFocus=false){if(!opened)return;const {button,menu}=opened;if(menu.matches(':popover-open'))menu.hidePopover();else menu.hidden=true;button.setAttribute('aria-expanded','false');opened=null;if(restoreFocus)button.focus();}
 for(const root of document.querySelectorAll('[data-dropdown]')){
  const input=root.querySelector('input'),button=root.querySelector('.dropdown-trigger'),menu=root.querySelector('[role=listbox]'),options=[...menu.querySelectorAll('[role=option]')];
  const control={button,menu};controls.push(control);
  function refresh(){const selected=options.find(o=>o.dataset.value===input.value)||options[0];button.querySelector('.dropdown-value').textContent=t(selected.dataset.label);button.disabled=input.disabled;options.forEach(o=>{o.textContent=t(o.dataset.label);o.setAttribute('aria-selected',o===selected);o.tabIndex=o===selected?0:-1;});}
  function open(){if(button.disabled)return;if(opened===control){close();return;}close();opened=control;refresh();button.setAttribute('aria-expanded','true');menu.hidden=false;menu.showPopover();const r=button.getBoundingClientRect(),availableBelow=innerHeight-r.bottom-12,desired=Math.min(220,menu.scrollHeight);menu.style.width=r.width+'px';menu.style.left=Math.max(8,Math.min(innerWidth-r.width-8,r.left))+'px';menu.style.maxHeight=Math.min(260,innerHeight-24)+'px';menu.style.top=(availableBelow>=desired?r.bottom+6:Math.max(8,r.top-desired-6))+'px';options.find(o=>o.dataset.value===input.value)?.focus({preventScroll:true});}
  button.onclick=open;
  options.forEach(option=>option.onclick=()=>{input.value=option.dataset.value;input.dispatchEvent(new Event('change',{bubbles:true}));refresh();close(true);});
  menu.onkeydown=event=>{const current=options.indexOf(document.activeElement);let next=current;if(event.key==='ArrowDown')next=(current+1)%options.length;else if(event.key==='ArrowUp')next=(current-1+options.length)%options.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=options.length-1;else if(event.key==='Escape'||event.key==='Tab'){close(event.key==='Escape');return;}else return;event.preventDefault();options[next].focus();};
  button.onkeydown=event=>{if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();open();}};
  input.addEventListener('change',refresh);new MutationObserver(refresh).observe(input,{attributes:true,attributeFilter:['disabled']});onLanguageChange(refresh);refresh();
 }
 document.addEventListener('pointerdown',event=>{if(opened&&!opened.button.contains(event.target)&&!opened.menu.contains(event.target))close();});
 document.addEventListener('keydown',event=>{if(event.key==='Escape')close(true);});
 window.addEventListener('resize',()=>close());document.addEventListener('scroll',event=>{if(opened&&!opened.menu.contains(event.target))close();},true);
 return ()=>close();
}
