import {it,expect} from 'vitest';
import {clearance} from '../src/game/sky';
import type {AimAssistInfo} from '../src/game/types';
const cue=(signedErrorRad:number|null,aligned=false,perfectAligned=false)=>clearance({signedErrorRad,aligned,perfectAligned,windowHalfAngle:.25} as AimAssistInfo);
it('hides scenery events throughout the launch window and its approach on both sides',()=>{
 for(const d of [null,0,.24,-.26,.89,-.89])expect(cue(d)).toBe(0);
 expect(cue(2,true)).toBe(0);
 expect(cue(-2,false,true)).toBe(0);
});
it('fades in symmetrically away from the tap decision',()=>{
 expect(cue(-1.275)).toBeCloseTo(.5);
 expect(cue(1.275)).toBeCloseTo(.5);
 expect(cue(Math.PI)).toBe(1);
});
