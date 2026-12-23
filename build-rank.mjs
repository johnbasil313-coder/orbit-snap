import {build} from 'esbuild';
// Bundle the mixed CommonJS/ESM authentication chain for Node runtimes
// where synchronous require(ESM) is disabled. Keep platform SDKs external.
await build({
  entryPoints:['server/handler.ts'],bundle:true,platform:'node',target:'node22',
  format:'esm',outfile:'api/leaderboard.mjs',
  banner:{js:"import {createRequire} from 'node:module'; const require=createRequire(import.meta.url);"},
  plugins:[{name:'auth-interop',setup(ctx){
    ctx.onResolve({filter:/^[^./]/},({path})=>{
      if(!/^(firebase-admin|jwks-rsa|jose)(\/|$)/.test(path)) return {path,external:true};
    });
  }}]
});
