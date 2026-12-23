import {it,expect} from 'vitest';
import {OrbitSnapEngine} from '../src/game/engine';
import {replay,type Ticket} from '../server/replay';
it('verifies cumulative scores after variable waits on both revive prompts',()=>{
 let failures=0, failedClassic=0, after=0;
 for(let i=0;i<80;i++){
  const steps:number[]=[];
  let t:Ticket;
  const game=new OrbitSnapEngine({persist:false,requireExplicitPlayStart:true,replaySeed:'abc'+i,observer:{start(mode,seed,orb){t={mode:mode as 'endless',seed,orb,issued:Date.now()}},input(v){steps.push(v)}}});
  game.stats.onboardingCompleted=true;
  game.startRunInMode('endless');
  for(let j=0;j<3;j++){
   let frames=0;
   while(game.phase==='playing'&&frames++<13000){
    game.update(1/60);
    if(game.phase==='playing'&&game.orb.mode==='orbit'&&game.startGuardTimer===0&&
      (game.score<20+j*25?game.getAimAlignment().perfectAligned:!game.getAimAlignment().aligned))game.handleTap();
   }
   const result=replay(t!,steps,Date.now()+900000);
   if(!result||result.score!==game.score){if(j===0)failedClassic++;else failures++;}
   if(j>0)after++;
   for(let f=0;f<120+i*2;f++)game.update(1/60);
   if(!game.reviveRun('ad').ok)break;
  }
 }
 expect(failedClassic).toBe(0);
 expect(after).toBe(160);
 expect(failures).toBe(0);
});
