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
it('does not publish guest, private, assisted or challenge runs',async()=>{
 const fetch=vi.fn(async()=>({ok:true,json:async()=>({result:'a'.repeat(36)})}));
 vi.stubGlobal('fetch',fetch);
 try{
  const owner={uid:'one',provider:'google' as const,idToken:'test',displayName:null};
  let logged=false;
  const c=rankingClient(()=>logged?owner:null,()=>{},true);
  const {t}=roundTrip('endless');
  const begin=()=>c.observer.start(t.mode,t.seed,t.orb);
  c.toggle();begin();logged=true;begin();
  expect(fetch).not.toHaveBeenCalled();
  c.toggle();c.observer.start('challenge',t.seed,t.orb);
  expect(fetch).not.toHaveBeenCalled();
  begin();await c.finish(10,true,'test','IN');
  expect(fetch).toHaveBeenCalledTimes(1);
  begin();logged=false;await c.finish(10,false,'test','IN');
  expect(fetch).toHaveBeenCalledTimes(2);
 }finally{vi.unstubAllGlobals()}
});
