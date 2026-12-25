import {sightings,observed} from './sky';
// Append only. Existing indices identify saved arrival cards and Atlas selections.
export const route = [
  ['Earth orbit', 0, '#52dace', 'Pathfinder', 1, 'Standard orbit'],
  ['Moon', 10, '#c4d2ec', 'Lunar Trail', 0.79, 'Slow orbit, wider Perfect'],
  ['Mars', 50, '#ff815e', 'Red Dust', 1, 'Amber ring before a dust gust'],
  ['Jupiter', 150, '#f3bf85', 'Storm Chaser', 1.13, 'Amber ring before a speed surge'],
  ['Saturn', 300, '#ffe19a', 'Ring Rider', 1, 'Track the shifting target'],
  ['Neptune', 550, '#668bff', 'Ice Diver', 0.93, 'Ice drift shifts the target'],
  ['Andromeda', 900, '#c88cff', 'Star Weaver', 1, 'Aim as the ring expands'],
  ['Unknown Galaxy', 1500, '#ff82cc', 'Beyond Infinity', 1, 'Every fifth ring opens wide'],
  ['Triangulum', 2300, '#65dedc', 'Nebula Scout', 1, 'Every third orbit slows down'],
  ['Sombrero', 3350, '#ffbf84', 'Dust Walker', 0.96, 'Gravity builds as you orbit'],
  ['Whirlpool', 4700, '#94baff', 'Twin Tides', 1, 'Targets circle a vortex'],
] as const;

export function voyage(n:number) {
  const count = Number.isSafeInteger(n) && n >= 0 ? n : 0;
  const index = route.filter(([,goal])=>goal<=count).length-1;
  const current = route[index], next = route[index+1];
  const left = next ? next[1]-count : 0;
  const ratio = next ? (count-current[1])/(next[1]-current[1]) : 1;
  const hint = next ? next[0]+' in '+left+' jump'+(left===1?'':'s') : 'Expedition complete';
  return {count,index,current,next,left,ratio,hint};
}

export const badges=route.map(row=>row[3]);
export const tempo=route.map(row=>row[4]);
export const rhythm=route.map(row=>row[5]);
export function destinationFor(count:number, requested:number|null){
 const latest=voyage(count).index;
 return requested!==null && Number.isInteger(requested) && requested>=0 && requested<=latest ? requested : latest;
}
export function paintRoute(host:HTMLElement,count:number,selected:number){
 const v=voyage(count),i=destinationFor(count,selected);
 const key=v.count+'-'+i+'-'+sightings.map((_,k)=>Number(observed(k))).join('');
 if(host.dataset.count===key)return;
 host.dataset.count=key;
 host.innerHTML=`<section class="voyage" style="--planet:${route[i][2]}">
 <div class="voyage-head"><span class="world world-${i}"></span>
 <div><small>SELECTED · ${rhythm[i]}</small><h3>${route[i][0]}</h3>
 <span>Latest unlocked · ${v.current[0]}</span></div></div>
 <progress max="1" value="${v.ratio}" aria-label="Progress to next destination"></progress>
 <div class="journey-log"><b>${v.count} landings</b><span>${v.hint}</span></div>
 ${i>0?`<button type="button" class="postcard" data-card="${i}">Share ${route[i][0]} postcard</button>`:''}
 <ol>${route.map(([name,goal,tint],k)=>`<li style="--tint:${tint}" class="${i===k?'here':k<v.index?'visited':''}">
 <button type="button" data-stop="${k}" aria-pressed="${i===k}" ${k>v.index?'disabled':''}>
 <i></i><span>${name}<small>${badges[k]}${k===1?'':' badge'}</small></span><b>${k>v.index?'🔒 '+goal:i===k?'✓ Selected':k===v.index?'Continue':'Replay'}</b></button></li>`).join('')}</ol>
 ${sightings.some((_,k)=>observed(k))?`<p><strong>Sightings</strong> · ${sightings.filter((_,k)=>observed(k)).join(' · ')}</p>`:''}
 <p>Five perfect landings in a row ignite Supernova. The next three landings score double.</p>
 <p>Choose an unlocked destination from Home. Replay landings count toward the next stop. Each reward unlocks once.</p></section>`;
}
