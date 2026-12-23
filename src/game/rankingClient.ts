import type {RunObserver} from './engine';
import type {CloudAuthUser} from './cloudSync';
import {getUtcDateString} from './leaderboardRanking';

export function rankingClient(user:()=>CloudAuthUser|null, notify:(message:string)=>void,
    enabled=import.meta.env.VITE_ORBIT_RANK_ENABLED==='1') {
  let consent:CloudAuthUser|null=null;
  type Run={owner:CloudAuthUser; steps:number[]; ticket:Promise<string>};
  let active:Run|null=null;
  const opted=()=>enabled && !!consent && consent===user();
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
    start(mode,seed,orb){
      active=null;
      if(!opted()||!consent||mode==='challenge')return;
      if(mode==='daily' && seed!=='daily-'+getUtcDateString()){
        notify('Daily saved locally. This course differs from today’s UTC board.');
        return;
      }
      active={owner:consent,steps:[],ticket:send(consent,{op:'begin',consent:true,seed,mode,orb})};
    },
    input(v){
      if(!active)return;
      if(active.steps.length>=72000){active=null;notify('Long run saved locally only.');return}
      active.steps.push(v);
    }
  };
  return {observer,enabled,opted,
    toggle(){
      active=null;
      consent=enabled&&!opted()?user():null;
      return opted();
    },
    async remove(){
      const owner=user();
      consent=null; active=null;
      return enabled && !!owner && (await send(owner,{op:'remove'}))==='removed';
    },
    async finish(score:number,assisted:boolean,name:string,country:string){
      const run=active;
      active=null;
      if(!run||!opted()||assisted||score<=0)return;
      const ticket=await run.ticket;
      if(!opted()||run.owner!==consent)return;
      const result=/^[a-f0-9-]{36}$/.test(ticket)?
        await send(run.owner,{op:'finish',consent:true,ticket,steps:run.steps,score,name,country}):ticket;
      if(!opted()||run.owner!==consent)return;
      if(result==='accepted')notify('Global best updated • '+score);
      else if(result==='login')notify('Sign in again to submit scores.');
      else if(result!=='unchanged')notify('Local record kept. Global score could not be verified.');
    }
  };
}
