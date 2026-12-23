import {createHash,randomUUID} from 'node:crypto';
import type {Firestore} from 'firebase-admin/firestore';
import {sanitizePublicDisplayName} from '../src/game/leaderboardRanking';
import {sanitizeCountryCode} from '../src/game/cloudConfig';
import {replay,validCourse,type Ticket} from './replay';

type Session = {last:number; ids:Record<string,string>; tickets:Record<string,Ticket>};
export async function execute(db:Firestore,uid:string,body:Record<string,unknown>,now:number) {
  const profile=db.collection('rankProfiles').doc(uid);
  const entry=(board:string,id:string)=>db.collection('leaderboards').doc(board).collection('entries').doc(id);
  const op=body.op;
  if (!['begin','finish','remove'].includes(String(op)) || body.version!==1) return 'invalid';
  return db.runTransaction(async tx=>{
    const saved=(await tx.get(profile)).data() as Session|undefined;
    const state=saved??{last:0,ids:{},tickets:{}};
    if(op==='remove'){
      for(const [b,id] of Object.entries(state.ids)) tx.delete(entry(b,id));
      tx.delete(profile);
      return 'removed';
    }
    if(body.consent!==true) return 'private';
    if(op==='begin'){
      const course={seed:body.seed,mode:body.mode,orb:body.orb,issued:now,recovery:body.recovery===true && body.mode==="endless"} as Ticket;
      if(!validCourse(course)||now-state.last<250) return 'unavailable';
      for(const [key,val] of Object.entries(state.tickets)) if(now-val.issued>1200000) delete state.tickets[key];
      const keys=Object.keys(state.tickets);
      if(keys.length>=5) delete state.tickets[keys.sort((a,b)=>state.tickets[a].issued-state.tickets[b].issued)[0]];
      const key=randomUUID();
      state.tickets[key]=course;
      state.last=now;
      tx.set(profile,state);
      return key;
    }
    const key=body.ticket;
    if(op!=='finish'||typeof key!=='string'||!Object.hasOwn(state.tickets,key)) return 'expired';
    const ticket=state.tickets[key];
    const trace=body.steps;
    const digest=(steps:unknown[])=>createHash('sha256').update(JSON.stringify(steps)).digest('hex');
    // Bind later submissions to the same verified run. A duplicate cannot consume a continuation.
    if(ticket.prefix){
      const {length,digest:prior}=ticket.prefix;
      if(!Array.isArray(trace)||trace[length]!==-2||digest(trace.slice(0,length))!==prior) return 'expired';
    }
    delete state.tickets[key];
    const result=replay(ticket,body.steps,now);
    if(!result || result.score!==body.score){tx.set(profile,state);return 'invalid'}
    if(body.continuable===true && ticket.mode==='endless' && Array.isArray(trace) &&
       trace.filter(v=>v===-2).length<2){
      state.tickets[key]={...ticket,prefix:{length:trace.length,digest:digest(trace)}};
    }
    const {score}=result;
    // The original classic_endless collection mixed revivals and first crashes.
    // Keep it linked for deletion, but separate from the new Classic leaderboard.
    const board=result.board==='classic_endless'?'classic_v2':result.board;
    const id=state.ids[board]??randomUUID();
    const ref=entry(board,id);
    const previous=(await tx.get(ref)).data();
    if(previous && previous.score>=score){tx.set(profile,state);return 'unchanged'}
    // Retain at most 90 historical daily entries per pilot, plus Classic.
    const daily=Object.keys(state.ids).filter(k=>k.startsWith('daily_')).sort();
    if(!state.ids[board] && board.startsWith('daily_') && daily.length>=90){
      tx.delete(entry(daily[0],state.ids[daily[0]]));
      delete state.ids[daily[0]];
    }
    state.ids[board]=id;
    const name=sanitizePublicDisplayName(body.name);
    tx.set(ref,{boardId:board,score,displayName:name===uid?'PILOT':name,
      countryCode:sanitizeCountryCode(body.country),achievedAt:new Date(now).toISOString(),
      sortKey:[String(100000-score).padStart(6,'0'),new Date(now).toISOString(),id].join('|'),verified:true});
    tx.set(profile,state);
    return 'accepted';
  });
}
