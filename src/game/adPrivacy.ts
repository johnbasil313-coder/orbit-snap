export type PrivacyStatus = {allowed:boolean; required:boolean; needsForm:boolean; failed:boolean};
type Action = 'refresh'|'form'|'options';
const offline:PrivacyStatus = {allowed:false, required:false, needsForm:false, failed:true};

// Refresh at launch. Only present forms after an explicit ad or settings tap.
// Keep form time outside the rewarded-ad loading timer.
export function createAdPrivacy(request:(action:Action)=>Promise<PrivacyStatus>,
    render:(status:PrivacyStatus,busy:boolean)=>void) {
  let state = offline;
  let pending:Promise<PrivacyStatus>|undefined;
  function run(action:Action) {
    if (pending) return pending;
    render(state,true);
    pending = Promise.resolve().then(()=>request(action)).then(s=>s ?? offline)
      .catch(()=>offline).then(s=>{
        state=s;
        pending=undefined;
        render(state,false);
        return state;
      });
    return pending;
  }
  return {
    refresh:()=>run('refresh'),
    async settings(){
      if (pending) return;
      if (state.failed) await run('refresh');
      if (state.failed) return;
      if (state.needsForm) await run('form');
      else if (state.required) await run('options');
    },
    async beforeAd(current:()=>boolean){
      if (pending) await pending;
      else if (state.failed) await run('refresh');
      if (!current() || state.failed) return false;
      if (state.needsForm) await run('form');
      return current() && !state.failed && !state.needsForm && state.allowed === true;
    }
  };
}
