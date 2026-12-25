import type {OrbitSnapEngine} from './engine';
import type {AimAssistInfo} from './types';

const reduced=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
let manual=false;
try{manual=localStorage.getItem('orbit-calm')==='1'}catch{}
export const calm=()=>manual||!!reduced?.matches;
export function bindCalm(button:HTMLButtonElement){
 const sync=()=>{
   button.textContent=reduced?.matches?'SYSTEM ON':manual?'ON':'OFF';
   button.disabled=!!reduced?.matches;
   button.setAttribute('aria-pressed',String(calm()));
   button.classList.toggle('equipped',calm());
   document.documentElement.classList.toggle('calm',calm());
 };
 button.onclick=()=>{manual=!manual;try{localStorage.setItem('orbit-calm',manual?'1':'0')}catch{}sync()};
 reduced?.addEventListener?.('change',sync);sync();
}
export const sightings=['Solar array','Lunar descent','Survey rover','Cloudfall','Ice transit','Polar veil','Silent survey','Echo pulse','Deep space visitor','Star nursery','Dust crossing','Twin beacon','Golden comet','Lost satellite','Wormhole'];
let log=0;
try{log=Number(localStorage.getItem('orbit-sightings'))&65535}catch{}
export function observed(i:number){return (log&(1<<i))!==0}
function remember(i:number){
 if(observed(i))return;
 log|=1<<i;
 try{localStorage.setItem('orbit-sightings',String(log))}catch{}
}
export function clearance(aim:AimAssistInfo){
 if(aim.aligned||aim.perfectAligned||aim.signedErrorRad===null)return 0;
 return Math.min(1,Math.max(0,(Math.abs(aim.signedErrorRad)-aim.windowHalfAngle-.65)/.75));
}
type C=CanvasRenderingContext2D;
function halo(c:C,x:number,y:number,r:number,tone:string){
 const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,tone);g.addColorStop(1,'transparent');
 c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
}
function dot(c:C,x:number,y:number,r:number,col:string){
 c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
}
function vignette(c:C,i:number,p:number,rare:number){
 const wave=Math.sin(p*Math.PI);
 c.lineWidth=.85;c.strokeStyle='#adcbdf';c.fillStyle='#bad0d8';
 if(rare===2){
   const tail=c.createLinearGradient(-53,0,0,0);
   tail.addColorStop(0,'transparent');tail.addColorStop(.7,'#ff994c77');tail.addColorStop(1,'#ffdc96');
   c.rotate(-.27);c.fillStyle=tail;c.beginPath();c.moveTo(-53,-3);c.quadraticCurveTo(-22,-1,0,-2);c.lineTo(0,2);c.lineTo(-53,1);c.fill();
   halo(c,0,0,10,'#ffc471');dot(c,0,0,2.1,'#fff0c8');return;
 }
 if(rare===3){c.rotate(p*2);vignette(c,0,p,0);halo(c,2,0,6,'#ffaf58');return}
 if(rare===4){c.rotate(p*2);vignette(c,7,p,0);return}
 if(rare){
   c.rotate(-.14);
   halo(c,-7,0,16,'#847fff88');
   c.fillStyle='#484674';c.strokeStyle='#c0dafa';c.lineWidth=.8;
   c.beginPath();c.moveTo(17,0);c.lineTo(-13,-7);c.lineTo(-7,0);c.lineTo(-13,7);c.closePath();c.fill();c.stroke();
   c.fillStyle='#a9cee8';c.beginPath();c.ellipse(3,0,5,1.8,0,0,7);c.fill();
   for(const y of [-3,3]){halo(c,-10,y,6,'#a284ff');dot(c,-10,y,1,'#ebc5ff')}
   return;
 }
 switch(i){
 case 0:
   c.rotate(-.37+p*.25);c.fillRect(-15,-.7,30,1.4);
   for(const side of [-1,1]){
     c.save();c.scale(side,1);
     for(const y of [-7,1])for(let a=0;a<4;a++){
       c.fillStyle='#7898cc';c.fillRect(6+a*3.4,y,3,6);
       c.fillStyle='#263e77';c.fillRect(6+a*3.4,y+.6,2.6,4.7);
     }
     c.restore();
   }
   c.fillStyle='#bdccd6';c.fillRect(-2,-8,4,16);c.fillRect(-5,-3,10,5);
   c.fillStyle='#e2b773';c.fillRect(-2,-4,4,2);halo(c,1,-7,5,'#c7eaff');break;
 case 1:
   c.translate(0,p*10-5);
   for(let j=0;j<7;j++)halo(c,(j-3)*3*wave,13+Math.sin(j)*1.5,6,'#b4bfe735');
   halo(c,0,7,6,'#ffb975');c.fillStyle='#cfa465';c.fillRect(-6,-1,12,5);
   c.beginPath();c.moveTo(-10,9);c.lineTo(-5,1);c.lineTo(5,1);c.lineTo(10,9);c.stroke();
   c.fillStyle='#c7d0de';c.fillRect(-4,-7,8,7);c.fillRect(-7,-12,1,11);
   dot(c,-6,-12,1.8,'#deefff');c.fillStyle='#3d5168';c.fillRect(-3,-6,5,3);break;
 case 2:
   c.fillStyle='#bd8565';c.fillRect(-10,-2,18,5);c.fillRect(4,-11,1,10);c.fillRect(2,-11,6,3);
   for(let a=-1;a<=1;a++)dot(c,a*7,4,2.6,'#323449');
   halo(c,9,0,7,'#ffd78a');halo(c,-12,2,10,'#ee94594a');break;
 case 3:{
   const q=Math.min(1,p*1.35);
   c.translate(-9+q*16,-11+q*18);
   if(p<.74){
     const g=c.createLinearGradient(-18,-19,0,0);g.addColorStop(0,'transparent');g.addColorStop(1,'#ffca90');
     c.strokeStyle=g;c.lineWidth=1.6;c.beginPath();c.moveTo(-18,-19);c.lineTo(0,0);c.stroke();
     halo(c,0,0,5,'#ffeaca');dot(c,0,0,1.4,'#ffce99');
   }else{
     const z=(p-.74)/.26;halo(c,0,0,5+z*13,'#ffc794');c.strokeStyle='#ffdbb050';c.beginPath();c.ellipse(0,0,2+z*13,1+z*4,-.23,0,7);c.stroke();
   }break;
 }
 case 4:
   c.rotate(-.38);
   for(let j=0;j<28;j++)dot(c,((j*17+p*20)%40)-20,Math.sin(j*47)*2,j%4?.5:1,'#cce2f7');
   dot(c,1,0,8,'#c7d8ee');dot(c,3,1,7.6,'#354362');halo(c,-4,-4,4,'#c3d6ff');break;
 case 5:
   for(let j=0;j<36;j++){
     const y=Math.sin(j*.21+p*4)*4;
     const g=c.createLinearGradient(0,y-18,0,y+12);g.addColorStop(0,'transparent');g.addColorStop(.64,'#64d6ed91');g.addColorStop(1,'transparent');
     c.fillStyle=g;c.fillRect(j-18,y-18,1,31);
   }break;
 case 6:
   c.save();c.rotate(.36*Math.sin(p*5));c.fillStyle='#ba94ff40';c.beginPath();c.moveTo(0,-3);c.lineTo(-7,16);c.lineTo(7,16);c.fill();c.restore();
   dot(c,0,-6,4,'#acb8f2');c.fillStyle='#9689d9';c.beginPath();c.ellipse(0,-4,11,2.5,0,0,7);c.fill();halo(c,0,-3,7,'#b7baff');break;
 case 8:
   for(let k=0;k<6;k++)halo(c,12*Math.cos(k*5),7*Math.sin(k*5),3+wave*4,k%2?'#ff8baf':'#86e9ea');break;
 case 9:
   c.rotate(-.25);for(let k=0;k<32;k++)dot(c,(k*9+p*19)%38-19,4*Math.cos(k*23+p),.4+k%3*.38,'#f9d09e');break;
 case 10:
   c.rotate(p*2);for(const x of [-9,9]){halo(c,x,0,8,'#94c9ff');dot(c,x,0,1.5,'white')}break;
 case 7:
   halo(c,0,0,17,'#bf82c9');dot(c,0,0,5,'#141024');
   c.strokeStyle='#e9a1fa85';c.beginPath();c.ellipse(0,0,8+wave*8,3+wave*3,-.56,0,7);c.stroke();break;
 }
}
// Presentation clock only. The game RNG, ring geometry and hit tests are untouched.
export class SkyDirector{
 private stop=-1;
 private age=0;
 private last=0;
 private turn=0;
 private rare=0;
 private next=0;
 private shown=0;
 private phase='';
 draw(c:C,e:OrbitSnapEngine,w:number,h:number,scale:number,anchor:number,aim:AimAssistInfo){
   const i=e.flightStop,t=e.elapsed,title=e.phase==='title';
   if(this.stop!==i||this.phase!==e.phase||t<this.last){
     this.stop=i;this.phase=e.phase;this.age=0;this.next=title?.65:1.1;
     this.last=t;this.rare=0;this.shown=0;
   }
   const dt=Math.max(0,Math.min(.06,t-this.last));this.last=t;
   if(calm()||e.paused||(!title&&e.phase!=='playing'))return;
   this.age+=dt;
   // Two slow depth layers with steady pin lights, independent of flight physics.
   c.save();
   for(let j=1;j<=32;j++){
     const x=((j*.618034%1)*w+t*(j%2?2.1:5.7))%w;
     const y=h*(.16+.68*((j*.371+t*.0015)%1));
     c.globalAlpha=.22+.09*Math.sin(t*.85+j);
     c.fillStyle=j%3?'#a1ceff':'#ffe6c4';
     const size=j%2?1:1.55;
     c.fillRect(x,y,size,size);
   }
   c.restore();
   if(this.age<this.next)return;
   const p=(this.age-this.next)/5.8;
   if(p>=1){
     this.turn++;this.shown=0;this.rare=this.turn%3===1?2:this.turn%3===2?1:Math.random()<.18?3+Math.floor(Math.random()*2):0;
     this.next=this.age+4+Math.random()*5;return;
   }
   if(!title&&(!e.orb.alive||e.novaLeft||e.shakeTime>0||e.hitStopTimer>0))return;
   const transit=this.rare===1||this.rare===2;
   const side=(i===1||i===4||i===5?1:-1)*(this.turn%2?-1:1);
   const s=Math.min(2.6,w/175,h/310);
   const x=transit?w*(.05+.9*p):w*(.5+side*(.31-.105*p));
   const horizon=[.35,.35,.76,.53,.42,.3,.34,.37,.45,.36,.4][i];
   const y=transit?h*(.36-.135*p):h*((title?.37:horizon)+(p-.5)*(i===2?.013:.16));
   let alpha=(title?.93:.54+.34*clearance(aim))*Math.min(1,p*6,(1-p)*6);
   // Smoothly dim in the flight corridor. Never jump between lanes.
   if(!title){
     const dist=(u:number,v:number)=>Math.hypot(x-w/2-u*scale,y-anchor-(v-e.cameraY)*scale);
     const fade=(gap:number)=>Math.min(1,Math.max(0,gap/(20*s)));
     alpha*=fade(dist(e.orb.x,e.orb.y)-s*22);
     for(const r of [e.getCurrentRing(),e.getNextRing()]){
       if(r)alpha*=.18+.82*fade(dist(r.x,r.y)-r.radius*scale-s*9);
     }
     if(e.weatherWarning)alpha*=.55;
   }
   if(alpha<.04)return;
   c.save();c.translate(x,y);c.scale(s,s);c.globalAlpha=alpha;
   vignette(c,i,p,this.rare);c.restore();
   if(alpha>.37)this.shown+=dt;
   if(this.shown>.9)remember(this.rare?(this.rare===1?8:10+this.rare):i>=8?i+1:i);
 }
}
