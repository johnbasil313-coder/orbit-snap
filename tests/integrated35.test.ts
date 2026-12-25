import {it,expect} from 'vitest';
import {SoundEngine} from '../src/game/audio';
import {buildCloudEnvelope,validateCloudEnvelope} from '../src/game/cloudSnapshot';
import {makeDefaultStats} from '../src/game/storage';
it('round trips the route and detects inconsistent progress',()=>{
 const stats={...makeDefaultStats(),expeditionBest:86,expeditionJumps:338};
 const env=buildCloudEnvelope('tester',stats);
 expect(validateCloudEnvelope(env,'tester').ok).toBe(true);
 expect(env.payload.expeditionJumps).toBe(338);
 env.payload.expeditionJumps++;
 expect(validateCloudEnvelope(env,'tester').ok).toBe(false);
});
it('gives every world a separate arrangement without adding notes to Classic',()=>{
 for(const theme of ['synthwave','chiptune','deepspace'] as const){
 const sound=new SoundEngine(false,false,theme);
 const notes:unknown[]=[];
 Object.assign(sound,{musicState:{phase:'playing',tier:0,fever:false}});
 for(const name of ['scheduleSubNote','scheduleHiHat','schedulePluck','scheduleSnare','scheduleKick','scheduleLeadNote','scheduleBassNote','schedulePadNote']){
 Object.assign(sound,{[name]:(...args:number[])=>notes.push([name,...args])});
 }
 const patterns=new Set<string>();
 for(let id=-1;id<=10;id++){
 sound.destination=id;notes.length=0;
 for(let i=0;i<64;i++)sound['scoreWorld'](i,i);
 if(id<0)expect(notes).toHaveLength(0);
 else {expect(notes.length).toBeGreaterThan(0);patterns.add(JSON.stringify(notes))}
 }
 expect(patterns.size).toBe(11);
 }
});

