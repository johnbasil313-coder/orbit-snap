import {build} from 'esbuild';
await build({entryPoints:['server/handler.ts'],bundle:true,platform:'node',target:'node22',
  format:'esm',external:['firebase-admin/*','@google-cloud/firestore','google-auth-library','@vercel/oidc'],outfile:'api/leaderboard.mjs'});
