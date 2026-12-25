import {describe,it,expect,vi} from 'vitest';
import {createAdPrivacy,type PrivacyStatus} from '../src/game/adPrivacy';
const yes:PrivacyStatus={allowed:true,required:false,needsForm:false,failed:false};
const form={...yes,allowed:false,needsForm:true,required:true};
const current=()=>true;
describe('Android ad privacy',()=>{
 it('starts with a refresh only and does not prompt during gameplay',async()=>{
   const request=vi.fn().mockResolvedValue(form);
   const p=createAdPrivacy(request,vi.fn());
   await Promise.all([p.refresh(),p.refresh()]);
   expect(request.mock.calls).toEqual([['refresh']]);
 });
 it('waits for the initial refresh and a completed form before allowing ads',async()=>{
   const request=vi.fn().mockResolvedValueOnce(form).mockResolvedValueOnce(yes);
   const p=createAdPrivacy(request,vi.fn());
   void p.refresh();
   expect(await p.beforeAd(current)).toBe(true);
   expect(request.mock.calls).toEqual([['refresh'],['form']]);
 });
 it('does not open a form after cancel during refresh',async()=>{
   const request=vi.fn().mockResolvedValue(form);
   const p=createAdPrivacy(request,vi.fn());
   void p.refresh();
   expect(await p.beforeAd(()=>false)).toBe(false);
   expect(request).toHaveBeenCalledTimes(1);
 });
 it('ignores a late form completion after cancel',async()=>{
   let open=true;
   const request=vi.fn().mockResolvedValueOnce(form).mockImplementationOnce(async()=>{open=false;return yes});
   const p=createAdPrivacy(request,vi.fn());
   await p.refresh();
   expect(await p.beforeAd(()=>open)).toBe(false);
 });
 it('blocks on SDK error then permits a successful retry',async()=>{
   const request=vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(yes);
   const p=createAdPrivacy(request,vi.fn());
   expect(await p.beforeAd(current)).toBe(false);
   expect(await p.beforeAd(current)).toBe(true);
 });
 it('checks eligibility again after privacy settings change',async()=>{
   const request=vi.fn().mockResolvedValueOnce({...yes,required:true}).mockResolvedValueOnce({...yes,required:true,allowed:false});
   const p=createAdPrivacy(request,vi.fn());
   await p.refresh();
   await p.settings();
   expect(request.mock.calls).toEqual([['refresh'],['options']]);
   expect(await p.beforeAd(current)).toBe(false);
 });
 it('blocks when a form is still required or reports failure',async()=>{
   for(const result of [form,{...yes,failed:true}]){
     const request=vi.fn().mockResolvedValueOnce(form).mockResolvedValueOnce(result);
     const p=createAdPrivacy(request,vi.fn());
     await p.refresh();
     expect(await p.beforeAd(current)).toBe(false);
   }
 });
});
