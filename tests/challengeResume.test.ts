import {it,expect} from 'vitest';
import {manualChallengeToken,formatChallengeInvitation,encodeChallengeToken,decodeChallengeToken} from '../src/game/challenge';
import {GameFrameDriver} from '../src/game/frameDriver';
import {OrbitSnapEngine} from '../src/game/engine';

it('loads the full invitation even when Android strips the newlines',()=>{
 const token=encodeChallengeToken({seed:'abc123',score:2,timeline:[
  {ringIndex:0,x:0,y:0,t:0},{ringIndex:1,x:24,y:-190,t:0.9}]});
 const invite=formatChallengeInvitation({token,challengerName:'Rival',score:2,round:1});
 for(const input of [token,invite.url,invite.clipboardText,invite.clipboardText.replaceAll('\n','')]){
  expect(manualChallengeToken(input)).toBe(token);
  expect(decodeChallengeToken(manualChallengeToken(input)!).ok).toBe(true);
 }
 for(const input of ['', '   ',invite.url+' '+invite.url,invite.url.replace('orbit-snap-nine.vercel.app','example.com'),'https://orbit-snap-nine.vercel.app/challenge/...']){
  expect(manualChallengeToken(input)).toBeNull();
 }
});
it('keeps normal orbit motion after duplicate focus events and rebases actual background time',()=>{
 const run=(focus:boolean)=>{
  const driver=new GameFrameDriver({enableBoundedSubsteps:true});
  const engine=new OrbitSnapEngine({persist:false,todayFn:()=> '2026-12-22'});
  engine.stats.onboardingCompleted=true;
  engine.startRunInMode('daily');
  const cb={step:(dt:number)=>engine.update(dt),render:()=>{}};
  driver.tick(0,cb);
  for(let i=1;i<=180;i++){
   if(focus && i%2===0) driver.onForeground();
   driver.tick(i*16,cb);
  }
  const angle=engine.orb.angle;
  driver.onBackground();driver.onForeground();
  expect(driver.tick(8000,cb).skipped).toBe('rebased');
  expect(engine.orb.angle).toBe(angle);
  return angle;
 };
 expect(run(true)).toBeCloseTo(run(false),8);
});
