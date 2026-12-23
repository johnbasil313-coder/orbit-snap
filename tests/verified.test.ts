import {describe,it,expect} from 'vitest';
import {OrbitSnapEngine} from '../src/game/engine';
import {replay,validCourse,type Ticket} from '../server/replay';
export function roundTrip(mode: Ticket['mode']) {
 const steps:number[]=[];
 const game = new OrbitSnapEngine({persist:false,todayFn:()=> '2026-12-23',
   enableStartInputGuard:true,replaySeed:'abc123',observer:{start(){},input(v){steps.push(v)}}});
 game.stats.onboardingCompleted=true;
 game.startRunInMode(mode);
 const t:Ticket={mode,seed:game.runSeed,orb:game.stats.selectedSkin,issued:Date.UTC(2026,11,23)};
 for(let i=0;i<3000 && game.phase==='playing';i++){
  game.update(1/60);
  if(game.orb.mode==='orbit' && game.startGuardTimer===0 &&
    (game.score===0?game.getAimAlignment().perfectAligned:!game.getAimAlignment().aligned))game.handleTap();
 }
 return {steps,t,score:game.score,now:t.issued+60000};
}
describe('trusted replay',()=>{
 for (const mode of ['daily','endless'] as const) it(mode,()=>{
  const {steps,t,score,now}=roundTrip(mode);
  expect(score).toBeGreaterThan(0);
  expect(replay(t,steps,now)).toEqual({score,board:mode==='daily'?'daily_2026-12-23':'classic_endless'});
  for(const trace of [[],[Infinity],[NaN],[-1],['1'],[.051],steps.slice(0,-1),[...steps,.01],new Array(72001).fill(.01)])
   expect(replay(t,trace,now)).toBeNull();
  expect(replay(t,steps,now+1300000)).toBeNull();
  expect(validCourse({...t,mode:'daily',seed:'daily-2026-12-22'})).toBe(false);
 });
});

import {execute} from '../server/service';
import type {Firestore} from 'firebase-admin/firestore';
import {rankingClient} from '../src/game/rankingClient';
import {vi} from 'vitest';

function fakeDatabase(){
 const docs=new Map<string,any>();
 function ref(path:string):any {
  return {path,collection:(n:string)=>ref(path+'/'+n),doc:(id:string)=>ref(path+'/'+id)};
 }
 const db={...ref(''),runTransaction:async(fn:any)=>fn({
  get:async(r:any)=>({data:()=>structuredClone(docs.get(r.path))}),
  set:(r:any,data:any)=>docs.set(r.path,structuredClone(data)),delete:(r:any)=>docs.delete(r.path)
 })} as Firestore;
 return {docs,db};
}
it('binds tickets to the user, verifies scores, keeps the best and removes only owned records',async()=>{
 const {docs,db}=fakeDatabase();
 const {t,score,steps,now}=roundTrip('endless');
 const start={version:1,op:'begin',consent:true,...t};
 const submit={version:1,op:'finish',consent:true,name:'pilot@example.org',country:'IN',steps,score};
 const user='private-user-1';
 expect(await execute(db,user,{...start,consent:false},t.issued)).toBe('private');
 const ticket=await execute(db,user,start,t.issued);
 expect(await execute(db,'other',{...submit,ticket},now)).toBe('expired');
 expect(await execute(db,user,{...submit,ticket,score:999999},now)).toBe('invalid');
 expect(await execute(db,user,{...submit,ticket},now)).toBe('expired');
 for (const [i,owner] of [user,user,'other'].entries()){
  const id=await execute(db,owner,start,now+60000*i);
  expect(await execute(db,owner,{...submit,ticket:id},now+60000*(i+1))).toBe(i===1?'unchanged':'accepted');
 }
 const publicRows=()=>[...docs].filter(([path])=>path.startsWith('/leaderboards/'));
 expect(publicRows()).toHaveLength(2);
 expect(JSON.stringify(publicRows())).not.toContain(user);
 expect(JSON.stringify(publicRows())).not.toContain('@');
 expect(publicRows()[0][1].score).toBe(score);
 await execute(db,user,{op:'remove',version:1},now+240000);
 expect(publicRows()).toHaveLength(1);
 expect(docs.has('/rankProfiles/'+user)).toBe(false);
});
it('does not publish guest, private, signed-out or challenge runs',async()=>{
 const fetch=vi.fn(async()=>({ok:true,json:async()=>({result:'a'.repeat(36)})}));
 vi.stubGlobal('fetch',fetch);
 try{
  const owner={uid:'one',provider:'google' as const,idToken:'test',displayName:null};
  let logged=false;
  const c=rankingClient(()=>logged?owner:null,()=>{},true);
  const {t}=roundTrip('endless');
  const begin=()=>c.observer.start(t.mode,t.seed,t.orb);
  c.toggle();begin();logged=true;
  expect(c.opted()).toBe(true);
  c.toggle();begin();
  expect(fetch).not.toHaveBeenCalled();
  c.toggle();c.observer.start('challenge',t.seed,t.orb);
  expect(fetch).not.toHaveBeenCalled();
  begin();c.toggle();await c.finish(10,true,'test','IN');c.toggle();
  expect(fetch).toHaveBeenCalledTimes(1);
  begin();logged=false;await c.finish(10,false,'test','IN');
  expect(fetch).toHaveBeenCalledTimes(2);
 }finally{vi.unstubAllGlobals()}
});
it('replays both ad and shard revives, updates one best and rejects reused tickets',async()=>{
 const {db,docs}=fakeDatabase();
 const {t}=roundTrip('endless');
 const steps:number[]=[];
 const game=new OrbitSnapEngine({persist:false,enableStartInputGuard:true,replaySeed:t.seed,
  observer:{start(){},input(v){steps.push(v)}}});
 game.stats.onboardingCompleted=true;
 game.stats.shards=100;
 game.startRunInMode('endless');
 const ticket=await execute(db,'pilot',{version:1,op:'begin',consent:true,...t},t.issued);
 const best=()=>[...docs].filter(([p])=>p.startsWith('/leaderboards/')).map(([,v])=>v.score);
 for(const [i,target] of [5,20,45].entries()){
  for(let f=0;f<12000 && game.phase==='playing';f++){
   game.update(1/60);
   if(game.phase==='playing'&&game.orb.mode==='orbit'&&game.startGuardTimer===0&&
     (game.score<target?game.getAimAlignment().perfectAligned:!game.getAimAlignment().aligned))game.handleTap();
  }
  expect(game.phase).toBe('gameover');
  expect(game.score).toBeGreaterThanOrEqual(target);
  const finish={version:1,op:'finish',consent:true,continuable:game.canReviveCurrentRun(),
   name:'Pilot',country:'IN',steps:[...steps],score:game.score,ticket};
  expect(await execute(db,'pilot',finish,t.issued+800000)).toBe('accepted');
  const classic=[...docs].find(([path])=>path.startsWith('/leaderboards/classic_v2/'))?.[1].score;
  expect(best()).toEqual(i===0?[game.score]:[classic,game.score]);
  if(i>0){
    expect(classic).toBeLessThan(game.score);
    expect([...docs].find(([path])=>path.startsWith('/leaderboards/revived_endless/'))?.[1].score).toBe(game.score);
  }
  expect(await execute(db,'pilot',finish,t.issued+800001)).toBe('expired');
  // Simulate the visible prompt and a long ad before resuming the same course.
  for(let f=0;f<1800 && i<2;f++)game.update(1/60);
  if(i<2)expect(game.reviveRun(i===0?'ad':'shards').ok).toBe(true);
 }
 expect(replay(t,[...steps,-2],t.issued+800000)).toBeNull();
});
it('keeps opt-out across restart on this device and separate by account',()=>{
 const map=new Map();
 vi.stubGlobal('localStorage',{getItem:(k:string)=>map.get(k),setItem:(k:string,v:string)=>map.set(k,v)});
 try{
  const c=(uid:string)=>rankingClient(()=>({uid,provider:'google',idToken:'test',displayName:null}),()=>{},true);
  expect(c('A').toggle()).toBe(false);
  expect(c('A').opted()).toBe(false);
  expect(c('B').opted()).toBe(true);
  expect(c('A').toggle()).toBe(true);
 }finally{vi.unstubAllGlobals()}
});
it('sends successive game scores through the real client and keeps the highest after retry',async()=>{
 const {db,docs}=fakeDatabase();
 const owner={uid:'repeat',provider:'google' as const,idToken:'test',displayName:null};
 let now=Date.now();
 const results:string[]=[];
 vi.stubGlobal('fetch',async (_:string,options:RequestInit)=>{
  const body=JSON.parse(String(options.body));
  const result=await execute(db,owner.uid,body,now);
  if(body.op==='finish')results.push(result);
  return {ok:true,json:async()=>({result})};
 });
 try{
  const c=rankingClient(()=>owner,()=>{},true);
  const game=new OrbitSnapEngine({persist:false,enableFirstRunRecovery:true,enableStartInputGuard:true,
    observer:c.observer,replaySeed:'abc123'});
  game.stats.onboardingCompleted=true;
  let finished:Promise<void>|undefined;
  game.onEvent(e=>{if(e.type==='crash')finished=c.finish(game.score,game.canReviveCurrentRun(),'Pilot','IN')});
  let best=0;
  for(const target of [11,50,90,5]){
   game.startRunInMode('endless');
   finished=undefined;
   for(let f=0;f<25000 && game.phase==='playing';f++){
    now+=17;
    game.update(1/60);
    if(game.phase==='playing'&&game.orb.mode==='orbit'&&game.startGuardTimer===0&&
      (game.score<target?game.getAimAlignment().perfectAligned:!game.getAimAlignment().aligned))game.handleTap();
   }
   expect(finished).toBeDefined();
   await finished;
   expect(game.score).toBeGreaterThanOrEqual(target);
   best=Math.max(best,game.score);
   expect([...docs].filter(([p])=>p.startsWith('/leaderboards/')).map(([,d])=>d.score)).toEqual([best]);
  }
  expect(results).toEqual(['accepted','accepted','accepted','unchanged']);
 }finally{vi.unstubAllGlobals()}
});
