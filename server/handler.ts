import {getApps,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {Firestore} from '@google-cloud/firestore';
import {IdentityPoolClient} from 'google-auth-library';
import {getVercelOidcToken} from '@vercel/oidc';
import {getUtcDateString} from '../src/game/leaderboardRanking';

import {createBudget} from './requestBudget';
import {createHash} from 'node:crypto';
const allowRequest = createBudget();
let db:Firestore|undefined;
function rankings(){
  const number=process.env.ORBIT_RANK_PROJECT_NUMBER;
  if(!number || !/^\d{6,16}$/.test(number)) throw Error('Missing rankings project number');
  const authClient=new IdentityPoolClient({
    audience:'//iam.googleapis.com/projects/'+number+'/locations/global/workloadIdentityPools/orbit-prod/providers/vercel',
    subject_token_type:'urn:ietf:params:oauth:token-type:jwt',
    token_url:'https://sts.googleapis.com/v1/token',
    subject_token_supplier:{getSubjectToken:async()=>getVercelOidcToken()}
  });
  return db??=new Firestore({projectId:'orbit-snap-rankings',authClient});
}

import {execute} from './service';
import type {IncomingMessage,ServerResponse} from 'node:http';

export default async function handler(req:IncomingMessage & {body?:unknown},res:ServerResponse) {
  const origin=req.headers.origin;
  const reply=(status:number,result:string)=>{
    res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify({result}));
  };
  if(origin && !['https://localhost','https://orbit-snap-nine.vercel.app'].includes(origin)) return reply(403,'origin');
  if(origin) res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Vary','Origin');
  res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
  if(req.method==='OPTIONS'){res.writeHead(204);res.end();return}
  if(process.env.VERCEL_ENV!=='production'||process.env.ORBIT_RANK_ENABLED!=='1') return reply(503,'disabled');
  const limited = () => {
    res.setHeader('Retry-After','60');
    return reply(429,'unavailable');
  };
  const ip = req.headers['x-vercel-forwarded-for'] ?? req.headers['x-real-ip'];
  if(typeof ip==='string' && !allowRequest(req.method+':'+createHash('sha256').update(ip).digest('hex'),300)) return limited();
  if(req.method==='GET'){
    const board=new URL(req.url??'/','https://localhost').searchParams.get('board');
    if(!board || !['classic_endless','revived_endless','daily_'+getUtcDateString(new Date())].includes(board)) return reply(400,'invalid');
    try{
      const data=await rankings().collection('leaderboards').doc(board==='classic_endless'?'classic_v2':board).collection('entries')
        .orderBy('sortKey').limit(10).get();
      const rows=data.docs.map(doc=>doc.data()).filter(d=>d.verified===true).map(d=>({
        displayName:d.displayName,score:d.score,countryCode:d.countryCode,verified:true
      }));
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      return res.end(JSON.stringify(rows));
    }catch{return reply(503,'unavailable')}
  }
  if(req.method!=='POST')return reply(405,'method');
  if(!req.headers.authorization?.startsWith('Bearer '))return reply(401,'login');
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??'')) return reply(415,'invalid');
  if(!req.body || typeof req.body!=='object' || Array.isArray(req.body) ||
    Buffer.byteLength(JSON.stringify(req.body))>1800000) return reply(400,'invalid');
  try {
    const app=getApps().find(a=>a.name==='orbit-ranking')??
      initializeApp({projectId:'orbit-snap-f64ee'},'orbit-ranking');
    const token=await getAuth(app).verifyIdToken(req.headers.authorization.slice(7)).catch(()=>null);
    if(!token || token.firebase.sign_in_provider!=='google.com')return reply(401,'login');
    if(!allowRequest('account:'+token.uid,90))return limited();
    const result=await execute(rankings(),token.uid,req.body as Record<string,unknown>,Date.now());
    return reply(200,result);
  }catch{return reply(503,'unavailable')}
}
