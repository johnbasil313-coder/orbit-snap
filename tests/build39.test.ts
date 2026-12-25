import {it,expect} from 'vitest';
import {GameFrameDriver} from '../src/game/frameDriver';
import {PerformanceMonitor} from '../src/game/performance';
import {canvasRatio} from '../src/game/renderer';
import {OrbitSnapEngine} from '../src/game/engine';
it('handles multiple late settlement callbacks without skipping a frame after either ad',()=>{
 const d=new GameFrameDriver({enableBoundedSubsteps:true});
 let elapsed=0;
 const cb={step:(dt:number)=>{elapsed+=dt},render:()=>{}};
 d.tick(0,cb);
 for (const t of [30000,60000]) {
   d.suspendForAd();d.onBackground();
   d.resumeAfterAd();
   expect(d.isSuspended()).toBe(true);
   d.onForeground();
   expect(d.tick(t,cb).skipped).toBe('rebased');
   d.resumeAfterAd();
   expect(d.tick(t+16,cb).simulatedSec).toBeCloseTo(.016);
   d.resumeAfterAd();
   expect(d.tick(t+96,cb).simulatedSec).toBeCloseTo(.080);
 }
 expect(elapsed).toBeCloseTo(.192);
});
it('reacts quickly to clustered post-ad drops and ignores isolated stalls',()=>{
 const m=new PerformanceMonitor('high');m.beginAdRecovery();
 for(const ms of [95,...Array(12).fill(16)])m.recordFrame(ms);
 expect(m.getTier()).toBe('high');
 m.beginAdRecovery();
 for(let i=0;i<600;i++)expect(m.recordFrame(16,false)).toBe(false);
 for(const ms of [33,16,50,16,34,16,48])m.recordFrame(ms);
 expect(m.getTier()).toBe('medium');
 for(let i=0;i<200;i++)m.recordFrame(10);
 expect(m.getTier()).toBe('medium');
});
it('limits large tablet back buffers and keeps normal phone density',()=>{
 expect(canvasRatio(390,844,3,2)).toBe(2);
 expect(canvasRatio(800,1280,2.25,2)**2*800*1280).toBeCloseTo(2100000);
 expect(canvasRatio(800,1280,2.25,1)).toBe(1);
});
it('daily reward adds only four shards exactly once and never allows revival',()=>{
 const e=new OrbitSnapEngine({todayFn:()=> '2026-12-25'});
 e.startRunInMode('daily');e.phase='gameover';e.score=28;e.runShards=4;e.stats.shards=181;
 expect(e.canReviveCurrentRun()).toBe(false);
 expect(e.doubleCurrentRunShards().bonusAdded).toBe(4);
 expect(e.doubleCurrentRunShards().ok).toBe(false);
 expect([e.stats.shards,e.score,e.phase,e.canReviveCurrentRun()]).toEqual([185,28,'gameover',false]);
});
