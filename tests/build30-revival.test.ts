import {it,expect} from 'vitest';
import {OrbitSnapEngine} from '../src/game/engine';
import {GameFrameDriver} from '../src/game/frameDriver';

it('keeps orbital motion consistent across two rewarded resumes in the same run',()=>{
  const e=new OrbitSnapEngine();
  e.stats.onboardingCompleted=true;
  e.stats.firstRunRecoveryUsed=true;
  e.startRunInMode('endless');
  e.score=20;
  const driver=new GameFrameDriver({enableBoundedSubsteps:true});
  let t=1000;
  const tick=(ms:number)=>driver.tick(t+=ms,{step:dt=>e.update(dt),render:()=>{}});
  tick(0);
  const motion:number[]=[];
  for(const n of [1,2]){
    e.phase='gameover';
    driver.suspendForAd();
    tick(30000);
    driver.resumeAfterAd();
    expect(e.reviveRun('ad').revivesUsed).toBe(n);
    tick(0);
    for(let i=0;i<61;i++) tick(50);
    expect(e.reviveCountdown).toBe(0);
    const start=e.orb.angle;
    for(let i=0;i<10;i++){
      if(n===1) for(let j=0;j<7;j++) tick(16);
      else {tick(16);tick(96);}
    }
    expect(e.timeScale).toBe(1);
    motion.push(Math.atan2(Math.sin(e.orb.angle-start),Math.cos(e.orb.angle-start)));
  }
  expect(Math.abs(motion[0])).toBeGreaterThan(0.01);
  expect(motion[1]).toBeCloseTo(motion[0],2);
});
