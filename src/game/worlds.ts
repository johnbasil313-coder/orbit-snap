import {getNativeShareImageFn} from './highlightCard';
import {route,badges,rhythm} from './voyage';
type C = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
const tau=Math.PI*2;
import {calm as quiet} from './sky';
function random(seed:number){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)}
function oval(c:C,x:number,y:number,a:number,b:number,color:Paint,angle=0){
  c.beginPath();c.ellipse(x,y,a,b,angle,0,tau);c.fillStyle=color;c.fill();
}
function glow(c:C,x:number,y:number,r:number,color:string){
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'transparent');
  oval(c,x,y,r,r,g);
}
function ramp(c:C,y:number,end:number,...colors:string[]){
  const g=c.createLinearGradient(0,y,0,end);
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
}
function crater(c:C,x:number,y:number,r:number,aspect:number){
  const b=r*aspect;
  oval(c,x,y,r*1.08,b*1.18,'#dce7fe61');
  oval(c,x,y-b*.14,r,b,ramp(c,y-b,y+b,'#0e1630ad','#36446891','#c2d0e990'));
  oval(c,x-r*.07,y-b*.35,r*.85,b*.63,'#0a142d53');
}
const spheres:HTMLCanvasElement[]=[];
function globe(luna:boolean){
  const id=Number(luna);
  if(spheres[id])return spheres[id];
  const el=document.createElement('canvas');el.width=el.height=768;
  const c=el.getContext('2d')!,rng=random(215);
  c.translate(384,384);c.scale(3.75,3.75);
  oval(c,0,0,100,100,luna?'#a1acc3':ramp(c,-100,100,'#77f1ff','#167aca','#0c367b','#071f58'));c.clip();
  if(luna){
    for(let i=0;i<190;i++)oval(c,rng()*200-100,rng()*200-100,2+rng()*30,3+rng()*17,'#16204612',rng()*tau);
    for(let i=0;i<570;i++)crater(c,rng()*200-100,rng()*200-100,0.2+Math.pow(rng(),5)*6,.8);
    for(const [x,y,r] of [[-33,-25,14],[30,-53,8],[-22,57,9],[64,9,13]])crater(c,x,y,r,.87);
  }else{
    // Irregular coastlines built from overlapping clusters, with a second layer of cloud bands.
    for(const [cx,cy,w,h] of [[-46,-51,38,27],[-25,-22,19,24],[-14,21,24,31],[-24,50,12,24],[56,-44,50,27],[45,3,22,32],[86,42,18,14]]){
      for(let i=0;i<390;i++){
        const a=rng()*tau,d=Math.sqrt(rng())*(.87+.2*Math.sin(5*a));
        oval(c,cx+Math.cos(a)*w*d,cy+Math.sin(a)*h*d,1+rng()*5,1+rng()*4,['#228687','#43aa94','#60b699','#378b89','#bcb57e'][i%5]);
      }
    }
    for(let j=0;j<68;j++){
      const x=rng()*240-125,y=rng()*220-115;
      for(let i=0;i<50;i++){
        const dx=rng()*54;
        oval(c,x+dx,y+4*Math.sin(dx*.1+j)+rng()*4,1+rng()*7,.2+rng()*1.7,'#edffff51',-.2);
      }
    }
  }
  const shade=c.createRadialGradient(-64,-56,5,-56,-46,149);
  ['#ffffff33','#07173300','#060f2966','#030922ee','#02051bfa'].forEach((v,i)=>shade.addColorStop([0,.36,.61,.79,1][i],v));
  oval(c,0,0,100,100,shade);
  const rim=c.createRadialGradient(0,0,87,0,0,100);
  rim.addColorStop(0,'transparent');rim.addColorStop(1,luna?'#dceaff59':'#6ffaffbb');oval(c,0,0,100,100,rim);
  const limb=c.createRadialGradient(0,0,94,0,0,100);
  limb.addColorStop(0,'transparent');limb.addColorStop(.86,luna?'#eef1ff28':'#72cbff65');limb.addColorStop(1,'#dcf7ff99');
  oval(c,0,0,100,100,limb);
  if(!luna)for(let j=0;j<110;j++){
    const a=rng()*1.7-.12,d=57+rng()*38;
    for(let k=0;k<6;k++)oval(c,d*Math.cos(a)+rng()*7,d*Math.sin(a)+rng()*5,.22+rng()*.46,.35,'#ffd09b8c');
  }
  spheres[id]=el;return el;
}
function planet(c:C,luna:boolean,x:number,y:number,r:number){
  glow(c,x,y,r*1.42,luna?'#bbcfff8a':'#49ccffcc');
  c.drawImage(globe(luna),x-r,y-r,2*r,2*r);
}
function landscape(luna:boolean,w:number,h:number){
  const out=document.createElement('canvas');out.width=w;out.height=h;
  const c=out.getContext('2d')!,rng=random(71);
  c.fillStyle=luna?ramp(c,0,h,'#030616','#070e21','#111d38','#445776'):ramp(c,0,h,'#03091e','#061531','#09224b','#0a1840');c.fillRect(0,0,w,h);
  glow(c,w*.86,h*.3,w*.57,luna?'#5545aa44':'#246ac85c');
  for(let j=0;j<65;j++){
    const u=rng();glow(c,w*(u*1.3-.13),h*(.54-u*.24+.09*rng()),w*(.04+rng()*.16),luna?'#876fc60e':'#5797d60b');
  }
  for(let i=0;i<450;i++){
    const x=rng()*w,y=rng()*h,s=w*(.00035+.0013*rng());
    oval(c,x,y,s,s,i%6?'#ccedff60':'#f2ffffcb');
  }
  // The planet limb and its fine atmospheric layers are baked once per viewport.
  if(!luna){
    const y=h*.86;
    const g=c.createRadialGradient(w*.35,y+w*1.9,w*1.7,w*.35,y+w*1.9,w*2.08);
    ['#06091f','#0f3f62','#45caff','#175493','#040d2400'].forEach((col,i)=>g.addColorStop([0,.49,.524,.545,1][i],col));
    c.fillStyle=g;c.fillRect(0,h*.48,w,h*.52);
    c.save();c.translate(w*.35,y+w*1.9);
    c.beginPath();c.arc(0,0,w*1.897,0,tau);c.clip();
    for(let j=0;j<460;j++){
      const x=w*(rng()-.36),dy=-w*1.89+rng()*h*.21;
      for(let k=0;k<8;k++)oval(c,x+w*rng()*.035,dy+h*rng()*.011,w*rng()*.043,w*.0025,'#c1eaff0b',x/w*.46);
    }
    for(let j=0;j<74;j++){
      const x=w*(rng()-.36),dy=-w*1.865+rng()*h*.14;
      for(let k=0;k<12;k++)oval(c,x+w*rng()*.052,dy+h*rng()*.016,w*.0013,w*.0008,'#ffc980a0');
    }
    c.restore();glow(c,w*.17,h*.864,w*.22,'#76dbff60');
  }else{
    // Remote peaks, craggy ridges and cratered regolith.
    for(let k=0;k<3;k++){
      const edge=Array.from({length:101},(_,i)=>{
        const u=i/100;
        return h*(.79+.042*k-.074*Math.abs(u-.5)*2+.022*Math.sin(u*19+k*7)+.018*Math.cos(u*34+k)+.005*rng()+.003*Math.sin(u*115));
      });
      c.beginPath();c.moveTo(0,h);edge.forEach((v,i)=>c.lineTo(w*i/100,v));c.lineTo(w,h);c.closePath();
      c.fillStyle=ramp(c,Math.min(...edge),h*.91,['#99afd5','#63769c','#384461'][k],'#121a33');c.fill();
      c.save();c.clip();
      for(let i=1;i<101;i++){
        const px=i*w/100,py=edge[i],last=edge[i-1];
        c.fillStyle=last>py?'#e1efff18':'#0a142e24';
        c.beginPath();c.moveTo(px-w/100,last);c.lineTo(px,py);
        c.lineTo(px+w*(.15*rng()-.09),py+h*(.02+.09*rng()));c.fill();
      }
      c.restore();
    }
    c.fillStyle=ramp(c,h*.59,h*.86,'#06102b00','#06102b66','#a1bce52b');c.fillRect(0,h*.59,w,h*.27);
    c.fillStyle=ramp(c,.833*h,h,'#8997b6','#4c5778','#151c39');
    c.beginPath();c.moveTo(0,h*.83);c.quadraticCurveTo(w*.44,h*.88,w,h*.81);c.lineTo(w,h);c.lineTo(0,h);c.fill();
    for(let i=0;i<1800;i++)oval(c,rng()*w,h*(.85+.15*rng()),rng()*w*.004,w*.0008,'#e1efff43');
    for(let i=0;i<65;i++)crater(c,rng()*w,h*(.86+.14*rng()),w*(.003+rng()*.04),.21);
    crater(c,.21*w,.92*h,w*.17,.23);crater(c,.88*w,.965*h,w*.26,.24);
  }
  if(luna){
    for(let j=0;j<22000;j++){
      const x=w*rng(),y=h*(.855+.145*rng());
      c.fillStyle=j%2?'#11162842':'#e0eeff38';c.fillRect(x,y,1+rng()*2,1);
    }
    for(let j=0;j<90;j++){
      const x=w*rng(),y=h*(.86+.14*rng()),a=w*(.001+.011*rng()**4);
      oval(c,x+a*1.5,y,a*2,a*.26,'#0c1228aa');
      oval(c,x,y-a*.26,a,a*.55,ramp(c,y-a,y,'#cedaf0','#323c59'));
    }
  }
  return out;
}
let back:HTMLCanvasElement|undefined,lastKey='';
export function drawWorld(c:C,w:number,h:number,luna:boolean,time:number,playing:boolean,low=false){
  const width=Math.min(low?420:960,Math.ceil(w*(low?1:1.55))),height=Math.round(width*h/w);
  if(width<1||height<1)return;
  const key=[width,height,luna].join();
  if(!back||key!==lastKey){back=landscape(luna,width,height);lastKey=key}
  const t=quiet()?0:time;
  c.save();
  c.drawImage(back,0,0,w,h);
  const s=Math.min(w,h*.62);
  planet(c,!luna,w*(luna?.19:.84)+Math.sin(t*.09)*s*.018,h*.286+Math.sin(t*.18)*s*.022,s*(luna?.149:.081));
  if(!low&&!quiet())for(let i=0;i<20;i++){
    const x=((.618*i+.012*t*(1+i%3))%1)*w,y=h*(.68+((i*.371+t*.007)% .32));
    oval(c,x,y,1+i%2,1,luna?'#e7eaff77':'#fff4c599');
  }
  c.fillStyle=playing?'#02081e60':'#02082128';c.fillRect(0,0,w,h);c.restore();
}
// Cached, seeded stellar fields. Distances are relative to the reveal radius.
function galaxy(c:C,i:number,r:number){
 const rng=random(i*809),dust=i===9,pair=i===10;
 c.save();c.scale(r,r);
 if(dust){
   glow(c,0,0,.68,'#ffe7c0cc');
   oval(c,0,0,1.03,.15,'#edb48873');
   glow(c,0,-.045,.33,'#fff6de');
   oval(c,0,.06,1.02,.079,'#261521');
   oval(c,0,.102,.94,.039,'#af734965');
 }else{
   c.rotate(pair?-.21:.68);c.scale(1,pair?.86:.72);
   glow(c,0,0,.91,pair?'#5677cc88':'#368e9d72');
 }
 for(let k=0;k<5300;k++){
   const d=rng(),a=d*(pair?5.9:4.2)+(k%(pair?2:3))*tau/(pair?2:3)+(rng()+rng()-1)*(pair?.57:1.04);
   const x=d*Math.cos(a),y=d*Math.sin(a),z=.002+rng()*.005;
   if(dust){
     const h=Math.sqrt(1-x*x);
     const v=h*(.06+(rng()-.5)*.24);
     c.fillStyle=v>.005&&v<h*.09?'#160f2390':'#ffdda974';c.fillRect(x,v,z,z);
   }else{
     c.fillStyle=k%4?'#b6e5ff88':route[i][2]+'aa';c.fillRect(x,y,z,z);
     if(k%43===0)glow(c,x,y,.025+rng()*.062,k%3?'#98cfff52':'#ff87ae99');
   }
 }
 if(!dust){
   glow(c,0,0,pair?.29:.18,'#ffdda5');glow(c,0,0,.09,'#fffcea');
   if(pair){
     for(let k=0;k<90;k++){const t=k/90;glow(c,.42+t*.46,-.68-.14*Math.sin(t*3),.04,'#bad6ff0b')}
     glow(c,.88,-.68,.29,'#ffc98acc');glow(c,.88,-.68,.1,'#ffebc5');
   }
 }
 c.restore();
}
function destination(c:C,i:number,x:number,y:number,r:number){
  if(i<2){planet(c,i===1,x,y,r);return}
  if(r<.1)return;
  c.save();c.translate(x,y);c.rotate(-.27);
  const color=route[i][2];
  glow(c,0,0,r*1.52,color+'78');
  if(i>=8){galaxy(c,i,r);c.restore();return}
  if(i>=6){
    const field=random(i*111);
    for(let j=0;j<6300;j++){
      const d=field(),a=d*5.8+(j%4)*tau/4+(field()+field()-1)*.92;
      const x=r*d*Math.cos(a),y=r*(i===6?.44:.65)*d*Math.sin(a),b=r*(.001+field()*.005);
      oval(c,x,y,b,b,j%3?color+'88':'#d0ecffae');
      if(j%18===0)glow(c,x,y,r*.09,color+'22');
    }
    glow(c,0,0,r*.44,'#fff6df');
    if(i===7){oval(c,0,0,r*.21,r*.21,'#060518');c.lineWidth=r*.018;c.strokeStyle='#ffb7d7';c.stroke();oval(c,0,0,r*.78,r*.034,'#ffb5bd77')}
    c.restore();return;
  }
  if(i===4){
    c.strokeStyle='#ecd6b671';c.lineWidth=r*.19;c.beginPath();c.ellipse(0,0,r*1.45,r*.31,0,Math.PI,tau);c.stroke();
  }
  c.save();oval(c,0,0,r,r,color);c.clip();
  const rng=random(115);
  if(i===2){
    for(let j=0;j<170;j++) {
      const px=r*(rng()*2-1),py=r*(rng()*2-1);
      oval(c,px,py,r*(rng()*.23+.02),r*(rng()*.088+.008),j%3?'#71281b29':'#ffc6984a',rng()*.65);
      if(j%6===0)crater(c,px,py,r*rng()*.048,.76);
    }
    oval(c,0,-r*.96,r*.37,r*.065,'#fff0cddd');
    c.strokeStyle='#7b2c2877';c.lineWidth=r*.038;c.beginPath();c.moveTo(-.7*r,0);c.lineTo(-.32*r,.14*r);c.lineTo(-.17*r,.12*r);c.lineTo(.22*r,.3*r);c.stroke();
  }else{
    const longitude=i===3?.24:-.15,latitude=i===3?-.45:-.38;
    for(let j=-215;j<=215;j++){
      const a=j/215,band=Math.sin(a*19+Math.sin(a*11))+.25*Math.sin(a*52)+rng()*.44;
      const palette=i===3?['#8d503d','#c78d68','#d8b38f','#f3d9af']:i===4?['#b58860','#d7ae75','#eed29f','#f3deb6']:['#13397e','#2457a1','#397bc1','#6babe0'];
      c.strokeStyle=palette[Math.min(3,Math.max(0,Math.floor((band+1.15)*1.48)))];
      c.lineWidth=r*.009;c.beginPath();
      for(let k=-48;k<=48;k++){
        const u=k/48,z=Math.sqrt(Math.max(0,1-u*u-a*a)),dx=u-longitude,dy=a-latitude;
        const swirl=i===4?0:.027*Math.exp(-10*(dx*dx+dy*dy))*Math.sin(22*dx+11*dy);
        const fine=(i===4?.002:.011)*(Math.sin(u*19+a*16)+.45*Math.sin(u*57+a*24));
        c.lineTo(r*u,r*(a+.11*z+fine+swirl));
      }
      c.stroke();
    }
    if(i!==4){
      c.save();c.translate(r*longitude,r*(latitude+.09));c.scale(1,.46);
      for(let j=0;j<65;j++){
        const d=r*(.215-j*.0032);
        oval(c,.042*d*Math.sin(j),.06*d*Math.cos(j*.16),d,d*.88,i===3?(j<12?'#fce5b14c':j%5?'#b3402680':'#ed8e597a'):(j<9?'#9edbff77':'#0e2e74aa'));
      }
      c.restore();
    }
    for(let k=0;k<1450;k++)oval(c,(rng()*2-1)*r,(rng()*2-1)*r,r*.017*rng(),r*.002,'#fff1c414');
  }
  const shade=c.createRadialGradient(-r*.53,-r*.58,0,-r*.53,-r*.58,r*1.55);
  shade.addColorStop(0,'#fff7db5e');shade.addColorStop(.4,'#21081112');shade.addColorStop(.87,'#0e071be8');shade.addColorStop(1,'#06021b');
  oval(c,0,0,r,r,shade);
  const rim=c.createRadialGradient(0,0,.92*r,0,0,r);
  rim.addColorStop(0,'transparent');rim.addColorStop(.85,color+'31');rim.addColorStop(1,'#e3eeffae');
  oval(c,0,0,r,r,rim);c.restore();
  if(i===4)for(let j=0;j<105;j++){
    if(j>63&&j<70)continue;
    const d=r*(1.17+j*.006);
    c.beginPath();c.ellipse(0,0,d,d*.214,0,-Math.acos(r/d),Math.PI+Math.acos(r/d));
    c.strokeStyle=j%4?'#ffe5b977':'#baa8e8aa';c.lineWidth=r*.006;c.stroke();
  }
  c.restore();
}
const sprites=new Map<number,HTMLCanvasElement>();
function reveal(c:C,i:number,x:number,y:number,r:number){
 if(r<.1)return;
 let tile=sprites.get(i);
 if(!tile){
   tile=document.createElement('canvas');tile.width=tile.height=880;
   destination(tile.getContext('2d')!,i,440,440,242);
   if(sprites.size>=2)sprites.delete(sprites.keys().next().value!);
   sprites.set(i,tile);
 }
 const half=r*440/242;c.drawImage(tile,x-half,y-half,half*2,half*2);
}
export function arrival(index:number,done:()=>void){
  const [name]=route[index];
  const d=document.createElement('dialog');d.className='arrival';
  d.setAttribute('aria-label',name+' discovered');
  d.innerHTML='<canvas></canvas><div><small></small><h2></h2><p></p><section></section><button type="button">Skip flight</button><button type="button" class="postcard" hidden>Share postcard</button></div>';
  document.body.appendChild(d);d.showModal();
  const c=d.querySelector('canvas')!.getContext('2d')!;
  const b=d.querySelector('button')!,text=d.querySelector('div')!;
  const rng=random(33),stars=Array.from({length:220},()=>[rng()*tau,rng()]);
  const start=performance.now();let finished=false,raf=0;
  function frame(now:number){
    const t=finished||quiet()?1:Math.min(1,(now-start)/3300);
    const w=Math.min(1000,Math.round(d.clientWidth*1.6)),h=Math.round(w*d.clientHeight/d.clientWidth);
    if(c.canvas.width!==w||c.canvas.height!==h){c.canvas.width=w;c.canvas.height=h}
    const x=w/2,y=h*.31,r=Math.min(w,h*.6);
    c.fillStyle='#030717';c.fillRect(0,0,w,h);
    const speed=Math.sin(t*Math.PI)**4;
    glow(c,x,y,r*.85,'#335bb777');
    for(const [a,z] of stars){
      const f=(z+t*t*2.7)%1,dist=r*f*f,dx=Math.cos(a),dy=Math.sin(a);
      c.strokeStyle=z>.65?'#70eaff9a':'#dadaff82';c.lineWidth=.6+f*1.35;c.beginPath();c.moveTo(x+dist*dx,y+dist*dy);
      c.lineTo(x+(dist*(1+speed*.95)+2)*dx,y+(dist*(1+speed*.95)+2)*dy);c.stroke();
    }
    if(t<.5)reveal(c,index-1,x,y,r*.27*(1-2*t)**2);
    if(t>.45)reveal(c,index,x,y,r*(index===4?.26:.315)*(1-((1-t)/.55)**3));
    if(index===2 && t>.67){
      const f=(t-.67)/.33;
      for(let j=0;j<stars.length;j++){
        const [a,z]=stars[j],rad=r*(.26+f*(.11+z*.22));
        oval(c,x+rad*Math.cos(a),y+rad*Math.sin(a),r*.011,r*.002,'rgba(255,163,92,'+Math.sin(f*Math.PI)*.89+')',a);
      }
    }
    glow(c,x,y,r*.56,'rgba(141,219,255,'+speed*.72+')');
    if(t<1){raf=requestAnimationFrame(frame);return}
    finished=true;text.classList.add('landed');
    d.querySelector('small')!.textContent='DESTINATION'+'   /   '+String(index+1).padStart(2,'0');
    d.querySelector('h2')!.textContent=name+(index===2?' reached':' discovered');
    d.querySelector('p')!.textContent=badges[index]+(index===1?' unlocked · Equip in Shop':' badge earned')+' · '+rhythm[index];
    const next=route[index+1],points=traceFor(index);
    if(points.length)constellation(c,points,w*.15,h*.548,w*.7,h*.065);
    text.querySelector('section')!.textContent=next?'Next · '+next[0]+' at '+next[1]+' landings':'All '+route.length+' destinations discovered';
    const share=text.querySelector<HTMLButtonElement>('.postcard')!;
    share.hidden=false;
    share.onclick=()=>void postcard(index).catch(()=>{share.textContent='Try again'});
    b.textContent='Continue';
  }
  b.onclick=()=>{if(finished)d.close();else finished=true};
  d.onclose=()=>{cancelAnimationFrame(raf);d.remove();done()};
  frame(start);
}
export function drawMars(c:C,w:number,h:number,time:number){
  c.save();
  const t=quiet()?0:time;
  c.fillStyle=ramp(c,0,h,'#07091c','#21132c','#582338','#dc7043');c.fillRect(0,0,w,h);
  glow(c,w*.8,h*.74,w*.45,'#ff994a9c');
  oval(c,w*.8,h*.74,w*.056,w*.056,'#e49c6a');
  for(let k=0;k<4;k++){
    const y=h*(.77+.065*k),shift=quiet()?0:Math.sin(t*.09)*w*.009*k;
    c.fillStyle=['#a34c3b','#79303a','#481e32','#1c1028'][k];
    c.beginPath();c.moveTo(0,h);
    for(let i=-3;i<=83;i++){
      const u=i/80;
      const ridge=.025*Math.sin(u*19+k*2)+.055*Math.cos(u*8+k)+.005*Math.sin(i*37)+.012*Math.sin(u*55);
      c.lineTo(u*w+shift,y+h*ridge);
    }
    c.lineTo(w+20,h);c.lineTo(-20,h);c.fill();
  }
  if(t>0)for(let j=0;j<26;j++)oval(c,((j*.617+t*.016*(1+j%4))%1)*w,h*(.71+.28*((j*.3337)%1)),2+j%3,.8,'#ffc98061');
  c.restore();
}
let sky:HTMLCanvasElement|undefined,keySky='';
export function drawOuter(c:C,w:number,h:number,i:number,t:number,low=false){
 const key=[w,h,i,low].join();
 if(!sky||keySky!==key){
  sky=document.createElement('canvas');keySky=key;
  const W=sky.width=Math.min(low?420:960,Math.ceil(w*(low?1:1.5))),H=sky.height=Math.ceil(h*W/w),s=Math.min(W,H*.66),g=sky.getContext('2d')!,rng=random(i*111),col=route[i][2];
  g.fillStyle=ramp(g,0,H,'#03081b','#111430',col+'70');g.fillRect(0,0,W,H);
  glow(g,W*.82,H*.76,s*.72,col+'55');
  if(i<6){
   destination(g,i,W*(i===4?.65:.2),H*(i===4?.825:.9),s*(i===4?.32:.57));
   planet(g,true,W*(i===4?.16:.86),H*.2,s*.045);
  }else if(i>=8){
   destination(g,i,W*(i===10?.41:.52),H*.81,s*(i===9?.53:.46));
  }else{
   g.save();g.translate(W*(i===6?.73:.28),H*.79);g.rotate(i===6?-.52:.38);g.scale(1,.51);
   g.globalCompositeOperation='lighter';
   for(let j=0;j<(low?3200:9800);j++){
    const d=rng(),a=d*5.8+(j%4)*tau/4+(rng()+rng()-1)*.92;
    const x=s*d*Math.cos(a),y=s*d*Math.sin(a),b=s*(.0006+rng()*.003);
    oval(g,x,y,b,b*1.7,j%3?col+'63':'#b0e8ff88');
    if(j%32===0)glow(g,x,y,s*.08,col+'16');
   }
   glow(g,0,0,s*.26,'#ffdea6');glow(g,0,0,s*.1,'#ffffff');
   if(i===7){g.globalCompositeOperation='source-over';oval(g,0,0,s*.1,s*.15,'#040118');g.strokeStyle='#ffdec7';g.lineWidth=s*.004;g.stroke()}
   g.restore();
  }
  g.fillStyle=ramp(g,0,H,'#01051716','#02062399','#03062240');g.fillRect(0,0,W,H);
 }
 c.drawImage(sky,0,0,w,h);
 if(i===5&&!low)for(let j=0;j<26;j++){
  const x=w*(.78+j*.009),y=h*(.23+.03*Math.sin(j*.19+(quiet()?0:t*.34)));
  c.fillStyle=ramp(c,y,y+h*.17,'#43ffd600','#43ffd63a','#43ffd600');c.fillRect(x,y,w*.01,h*.17);
 }
}
export type Trace = {x:number,y:number,perfect:boolean}[];
const cards=new Map<number,Trace>();
export function saveTrace(i:number,points:Trace){
 if(!points.length||cards.has(i))return;
 const trace=points.slice(-24);
 cards.set(i,trace);
 try{localStorage.setItem('expedition_arrival_'+i,JSON.stringify(trace))}catch{}
}
function traceFor(i:number):Trace{
 if(cards.has(i))return cards.get(i)!;
 try{
  const v=JSON.parse(localStorage.getItem('expedition_arrival_'+i)||'[]');
  if(Array.isArray(v)&&v.length<=24&&v.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&typeof p.perfect==='boolean'))return v;
 }catch{}
 return [];
}
function constellation(c:C,points:Trace,x:number,y:number,w:number,h:number){
 if(!points.length)return;
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
 const left=Math.min(...ys),right=Math.max(...ys),mid=(Math.max(...xs)+Math.min(...xs))/2;
 const spread=Math.max(150,Math.max(...xs)-Math.min(...xs));
 const stars=points.map(p=>[x+w*(right===left?.5:(right-p.y)/(right-left)),y-(p.x-mid)*h/spread]);
 c.save();c.lineWidth=Math.max(1,w*.002);c.strokeStyle='#c1e6ff99';c.beginPath();
 stars.forEach(([a,b])=>c.lineTo(a,b));c.stroke();
 stars.forEach(([a,b],n)=>{
   const perfect=points[n].perfect,r=w*(perfect?.009:.005);
   glow(c,a,b,r*5,perfect?'#ffc56dae':'#98e6ff8c');
   oval(c,a,b,r,r,perfect?'#ffe098':'#effaff');
   if(perfect){oval(c,a,b,r*.26,r*2.35,'#fff6df');oval(c,a,b,r*1.95,r*.24,'#fff6df')}
 });
 c.restore();
}
export async function postcard(i:number){
 const [name,goal,tint]=route[i],points=traceFor(i);
 const tile=document.createElement('canvas');tile.width=1080;tile.height=1350;
 const c=tile.getContext('2d')!,rng=random(i+19);
 c.fillStyle=ramp(c,0,1350,'#060d20','#111630','#060919');c.fillRect(0,0,1080,1350);
 glow(c,770,374,740,tint+'48');
 for(let k=0;k<720;k++){const a=rng()*1.8;oval(c,rng()*1080,rng()*1350,a,a,'#e1f4ff77')}
 reveal(c,i,540,476,i===4?252:303);
 c.fillStyle='#cef2ff';c.font='bold 27px system-ui';c.fillText('O R B I T   S N A P',74,83);
 c.textAlign='right';c.fillText('EXPEDITION    /    '+String(i+1).padStart(2,'0'),1006,83);
 c.textAlign='center';c.fillStyle=tint;c.font='bold 29px system-ui';
 c.fillText(badges[i].toUpperCase()+(i===1?'':'   •   BADGE'),540,851);
 c.font='900 83px system-ui';c.fillStyle='#f7fbff';c.fillText(name,540,956,945);
 constellation(c,points,106,1105,868,151);
 c.fillStyle='#bdd5ea';c.font='bold 26px system-ui';
 c.fillText(goal+' LANDINGS TO UNLOCK'+(points.length?'    /    '+points.length+(points.length===1?' STOP':' STOPS')+' SHOWN    /    GOLD = PERFECT':''),540,1267,950);
 const shareNative=getNativeShareImageFn();
 if(shareNative){
   await shareNative({base64Png:tile.toDataURL('image/png'),title:'Orbit Snap',dialogTitle:'Share postcard',text:'I reached '+name+' in Orbit Snap!'});
   return;
 }
 const blob=await new Promise<Blob|null>(resolve=>tile.toBlob(resolve,'image/png'));
 if(!blob)throw new Error('No image');
 const file=new File([blob],'Orbit-Snap-'+name.replaceAll(' ','-')+'.png',{type:'image/png'});
 if(navigator.canShare?.({files:[file]})){
  try{await navigator.share({files:[file],title:'Orbit Snap · '+name});return}
  catch(e){if((e as Error).name==='AbortError')return}
 }
 const link=document.createElement('a');link.download=file.name;link.href=URL.createObjectURL(file);
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
