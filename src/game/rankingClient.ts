import type {RunObserver} from './engine';
import type {CloudAuthUser} from './cloudSync';
import {getUtcDateString} from './leaderboardRanking';

export function rankingClient(user:()=>CloudAuthUser|null, notify:(message:string)=>void,
    enabled=import.meta.env.VITE_ORBIT_RANK_ENABLED==='1') {
  let generation=0;
  const preference=(owner:CloudAuthUser)=>'orbit.rank.private.v1.'+owner.uid;
  const privateUsers=new Set<string>();
  type Run={owner:CloudAuthUser; steps:number[]; ticket:Promise<string>; queue:Promise<void>; generation:number};
  let active:Run|null=null;
  function opted(){
    const owner=user();
    if(!enabled || !owner || privateUsers.has(owner.uid)) return false;
    try{return typeof localStorage==='undefined'||localStorage.getItem(preference(owner))!=='1'}
    catch{return false}
  }
  function setPrivate(owner:CloudAuthUser,off:boolean){
    active=null;
    generation++;
    if(off)privateUsers.add(owner.uid);else privateUsers.delete(owner.uid);
    try{localStorage.setItem(preference(owner),off?'1':'0')}catch{/* In-memory opt-out still applies. */}
  }
  async function send(owner:CloudAuthUser,body:Record<string,unknown>):Promise<string>{
    const abort=new AbortController();
    const timeout=setTimeout(()=>abort.abort(),12000);
    try{
      const response=await fetch('https://orbit-snap-nine.vercel.app/api/leaderboard',{
        method:'POST',signal:abort.signal,redirect:'error',credentials:'omit',
        headers:{Authorization:'Bearer '+owner.idToken,'Content-Type':'application/json'},
        body:JSON.stringify({version:1,...body})
      });
      if(!response.ok)return response.status===401?'login':'unavailable';
      return (await response.json()).result??'unavailable';
    }catch{return 'unavailable'}finally{clearTimeout(timeout)}
  }
  const observer:RunObserver={
    start(mode,seed,orb,recovery=false){
      active=null;
      const owner=user();
      if(!opted()||!owner||mode==='challenge')return;
      if(mode==='daily' && seed!=='daily-'+getUtcDateString()){
        notify('Daily saved locally. This course differs from today’s UTC board.');
        return;
      }
      active={owner,steps:[],generation,queue:Promise.resolve(),
        ticket:send(owner,{op:'begin',consent:true,seed,mode,orb,recovery})};
    },
    input(v){
      if(!active)return;
      if(active.steps.length>=72000){active=null;notify('Long run saved locally only.');return}
      active.steps.push(v);
    }
  };
  return {observer,enabled,opted,
    toggle(){
      const owner=user();
      if(!enabled||!owner)return false;
      setPrivate(owner,opted());
      return opted();
    },
    async remove(){
      const owner=user();
      if(!enabled||!owner)return false;
      setPrivate(owner,true);
      return (await send(owner,{op:'remove'}))==='removed';
    },
    async finish(score:number,continuable:boolean,name:string,country:string){
      const run=active;
      if(!run||!opted()||score<=0)return;
      // Snapshot each crash before a revive can append frames. Serialize responses per run.
      const steps=run.steps.slice();
      const current=()=>run.generation===generation && opted() && run.owner===user();
      run.queue=run.queue.then(async()=>{
        const ticket=await run.ticket;
        if(!current())return;
        const result=/^[a-f0-9-]{36}$/.test(ticket)?
          await send(run.owner,{op:'finish',consent:true,ticket,steps,score,name,country,continuable}):ticket;
        if(!current())return;
        if(result==='accepted')notify('Global best updated: '+score);
        else if(result==='login')notify('Sign in again to submit scores.');
        else if(result!=='unchanged')notify('Local record kept. Global score could not be verified.');
      });
      return run.queue;
    }
  };
}
