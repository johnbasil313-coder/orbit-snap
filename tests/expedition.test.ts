import {describe,it,expect} from 'vitest';
import {voyage,route} from '../src/game/voyage';
import {OrbitSnapEngine} from '../src/game/engine';
import {sanitizeStats,STATS_STORAGE_KEY} from '../src/game/storage';

describe('Universe Expedition',()=>{
  it('handles every arrival, remaining distance and final destination',()=>{
    route.forEach(([name,goal],i)=>{
      expect(voyage(goal).current[0]).toBe(name);
      if(i) expect(voyage(goal-1).left).toBe(1);
      expect(voyage(goal).ratio).toBe(i===route.length-1?1:0);
    });
    expect(voyage(route[route.length-1][1]+1).hint).toBe('Expedition complete');
  });
  it('keeps progress separate and never estimates jumps from scores',()=>{
    expect(STATS_STORAGE_KEY).toBe('orbit_snap_stats_v2');
    expect(sanitizeStats({bestScore:96},true).expeditionJumps).toBe(0);
    expect(sanitizeStats({expeditionJumps:51},true).expeditionJumps).toBe(51);
    expect(sanitizeStats({expeditionJumps:-4},true).expeditionJumps).toBe(0);
  });
  it('counts completed landings once and never gives credit for reviving',()=>{
    const e=new OrbitSnapEngine();
    e.stats.onboardingCompleted=true;
    e.startRunInMode('endless');
    e.expedition=true;
    e.stats.expeditionJumps=49;
    const land=()=>e['completeSnap'](e.currentRingIndex+1,false,0,0);
    land();
    expect(e.stats.expeditionJumps).toBe(50);
    e.phase='gameover';
    expect(e.reviveRun('ad').ok).toBe(true);
    expect(e.stats.expeditionJumps).toBe(50);
    for(let i=0;i<65;i++)e.update(.05);
    land();
    expect(e.stats.expeditionJumps).toBe(51);
    e.startRunInMode('daily');
    land();
    expect(e.stats.expeditionJumps).toBe(51);
    e.mode='challenge';
    land();
    expect(e.stats.expeditionJumps).toBe(51);
  });
});

it('unlocks Lunar Trail exactly at the Moon without charging shards',()=>{
 const e=new OrbitSnapEngine({persist:false});
 e.stats.expeditionJumps=9;
 expect(e.buyOrEquipTrail('lunar').ok).toBe(false);
 const shards=e.stats.shards;
 e.stats.expeditionJumps=10;
 expect(e.buyOrEquipTrail('lunar').ok).toBe(true);
 expect(e.stats.shards).toBe(shards);
 expect(sanitizeStats(e.stats,true).selectedTrail).toBe('lunar');
 expect(sanitizeStats({...e.stats,expeditionJumps:9},true).selectedTrail).toBe('ribbon');
});
it('keeps classic progress separate and recognizes Mars at 50',()=>{
 const e=new OrbitSnapEngine({persist:false});
 e.startRunInMode('endless');
 e.stats.expeditionJumps=49;
 const land=()=>e['completeSnap'](e.currentRingIndex+1,false,0,0);
 land();
 expect(e.stats.expeditionJumps).toBe(49);
 e.expedition=true;
 land();
 expect(voyage(e.stats.expeditionJumps).current[0]).toBe('Mars');
});
it('limits replays to earned destinations and returns to latest when cleared',()=>{
 for(const [i,[,goal]] of route.entries()){
   const e=new OrbitSnapEngine({persist:false});
   e.expedition=true;
   e.stats.expeditionJumps=goal;
   expect(e.selectStop(null)).toBe(true);
   expect(e.flightStop).toBe(i);
   for(const invalid of [-1,.5,i+1,NaN]) expect(e.selectStop(invalid)).toBe(false);
   for(let j=0;j<=i;j++){
     expect(e.selectStop(j)).toBe(true);
     expect(e.flightStop).toBe(j);
     expect(e.stats.expeditionJumps).toBe(goal);
   }
   expect(e.selectStop(0)).toBe(true);
   e.startSelectedMode();
   expect(e.selectStop(null)).toBe(false);
   e['completeSnap'](e.currentRingIndex+1,false,0,0);
   expect(e.stats.expeditionJumps).toBe(goal+1);
   expect(e.flightStop).toBe(0);
   e.resetWorld('title');e.selectStop(null);
   expect(e.flightStop).toBe(i);
 }
});
it('keeps an Expedition score through revives without changing competitive records',()=>{
 const inputs:number[]=[];
 const e=new OrbitSnapEngine({persist:false,observer:{start(){inputs.push(0)},input(t){inputs.push(t)}}});
 e.expedition=true;e.stats.onboardingCompleted=true;e.stats.shards=200;e.stats.bestScore=2;e.stats.expeditionJumps=9;
 e.startSelectedMode();
 for(const kind of ['shards','ad'] as const){
   e['completeSnap'](e.currentRingIndex+1,false,0,0);
   e['addScore'](10);
   e['crash']('missed');
   const n=e.stats.expeditionJumps,score=e.score;
   expect(e.reviveRun(kind).ok).toBe(true);
   expect(e.stats.expeditionJumps).toBe(n);
   expect(e.score).toBe(score);
   for(let k=0;k<65;k++)e.update(.05);
 }
 e['addScore'](10);e['crash']('missed');
 expect(e.canReviveCurrentRun()).toBe(false);
 expect(e.stats.expeditionJumps).toBe(11);
 expect(sanitizeStats(e.stats,true).expeditionBest).toBe(e.score);
 expect(e.stats.bestScore).toBe(2);
 expect(e.stats.bestGhost).toEqual([]);
 expect(e.stats.topEndless).toEqual([]);
 expect(e.stats.topRevivedEndless).toEqual([]);
 expect(inputs).toEqual([]);
});
describe('Expedition 0.6 Supernova',()=>{
 function run(mode:'daily'|'endless'='endless',expedition=true){
   const e=new OrbitSnapEngine({persist:false});
   e.expedition=expedition;e.stats.onboardingCompleted=true;e.startRunInMode(mode);
   return e;
 }
 function land(e:OrbitSnapEngine,perfect=true){
   const prev=e.score;
   e['completeSnap'](e.currentRingIndex+1,perfect,0,0);
   return e.score-prev;
 }
 it('uses the release milestones and honors older unlocks',()=>{
   expect(route.map(x=>x[1])).toEqual([0,10,50,150,300,550,900,1500,2300,3350,4700]);
   [0,12,90,300,700,1200,2500,5000].forEach((n,i)=>expect(voyage(n).index).toBeGreaterThanOrEqual(i));
 });
 it('requires five real perfects even with turbo and doubles exactly three subsequent landings',()=>{
   const e=run();
   e.rings[e.currentRingIndex+1].kind='turbo';
   for(let i=1;i<=4;i++){land(e);expect(e.novaCharge).toBe(i);expect(e.novaLeft).toBe(0)}
   land(e);expect(e.novaLeft).toBe(3);
   for(const expected of [2,2,2,1]){
     e.rings[e.currentRingIndex+1].kind='normal';
     expect(land(e,false)).toBe(expected);
   }
   expect(e.stats.expeditionJumps).toBe(9);
   expect(e.novaLeft).toBe(0);
   expect(e.stats.bestScore).toBe(0);
 });
 it('breaks charge on a non-perfect and clears the boost on a crash and revival',()=>{
   const e=run();land(e);land(e,false);expect(e.novaCharge).toBe(0);
   for(let i=0;i<5;i++)land(e);
   expect(e.novaLeft).toBe(3);
   e['crash']('missed');expect(e.novaLeft).toBe(0);
   expect(e.reviveRun('ad').ok).toBe(true);
   expect(e.novaCharge).toBe(0);expect(e.novaLeft).toBe(0);
 });
 it('excludes Classic, Daily and Challenge',()=>{
   const challenge=run();challenge.mode='challenge';
   for(const e of [run('endless',false),run('daily'),challenge]){
     for(let i=0;i<6;i++)land(e);
     expect(e.novaCharge).toBe(0);expect(e.novaLeft).toBe(0);
   }
 });
});
describe('Expedition destination timing',()=>{
 function world(i:number){
  const e=new OrbitSnapEngine({persist:false});
  e.expedition=true;e.stats.onboardingCompleted=true;e.stats.expeditionJumps=route[i][1];e.startRunInMode('endless');
  expect(e.flightStop).toBe(i);return e;
 }
 it.each(route.map((_,i)=>i))('keeps completed tutorial hidden at stop %i',i=>{
  const e=world(i);
  for(const n of [0,1,2,3,100]){e.successfulJumps=n;expect(e.getAimAssistInfo().active).toBe(false)}
 });
 it('distinguishes low gravity from faster storm orbits',()=>{
  const earth=world(0),moon=world(1),mars=world(2),jupiter=world(3);
  expect(moon.getActivePerks().perfectRadiusMult).toBeGreaterThan(earth.getActivePerks().perfectRadiusMult);
  expect(moon['orbitRate']()).toBeLessThan(1);expect(jupiter['orbitRate']()).toBeGreaterThan(1);
  mars['orbitAge']=.6;expect(mars.weatherWarning).toBe(true);expect(mars['orbitRate']()).toBe(1);
  mars['orbitAge']=1.85;expect(mars['orbitRate']()).toBeGreaterThan(1.2);
 });
 it.each([4,5,6,10])('moves the target at stop %i but locks it at release',i=>{
  const e=world(i),r=e.getNextRing()!;
  const pos=()=>[r.x,r.y,r.radius];
  const before=pos();e['updateRings'](.3);expect(pos()).not.toEqual(before);
  const locked=pos();expect(e.getAimAssistInfo().active).toBe(false);
  e.orb.angle=e.getAimAssistInfo().perfectAngle!;e['updateOrbitingOrb'](0);expect(e.getAimAssistInfo().aligned).toBe(true);
  e.launchOrb();e['updateRings'](.25);expect(pos()).toEqual(locked);
 });
 it('offers wide portals, slower third orbits and acceleration',()=>{
  const u=world(7);while(u.rings.length<6)u['spawnNextRing']();
  expect(u.rings[5].pulseAmp).toBeGreaterThan(0);
  const t=world(8);t.successfulJumps=2;expect(t['orbitRate']()).toBe(.72);
  const s=world(9);s['orbitAge']=3;expect(s['orbitRate']()).toBeGreaterThan(1);
 });
});
