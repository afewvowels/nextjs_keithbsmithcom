/* sailcore.js: the sailing physics, what the skipper senses, and the NEAT brain's forward pass.
   One file shared by the browser exhibit (web/index.html) and the parity tests (tests/js/*.js).
   sail/physics.py and sail/env.py are line-for-line ports of this file: change both together,
   then run `python -m pytest tests` to check they still agree.
   Works as a browser script (window.SailCore) and as a Node module (require). */
(function (root) {
"use strict";
const TAU=Math.PI*2,G=9.81,RA=1.225,RW=1025,DT=1/120,KN=1.9438;
const wrap=a=>{a=(a+Math.PI)%TAU;if(a<0)a+=TAU;return a-Math.PI};
const clamp=(x,a,b)=>x<a?a:x>b?b:x;
const deg=r=>r*180/Math.PI,rad=d=>d*Math.PI/180;
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

/* ================= PHYSICS =================
   Pure functions + fixed step, seeded noise: meant to port line-for-line to Python
   so evolved brains behave the same in training and in the browser.
   World: x east, y north (m). Body: u forward, v to port. phi > 0 = heeled to starboard. */
function boatParams(g){
  const L=g.length,S=g.sail,B=g.beam,D=g.board,crewM=80,hullM=18*L+3*S,m=hullM+crewM;
  return{L,S,B,D,m,crewM,swet:0.33*L*B,boardA:0.3*D,hCE:0.5+0.55*Math.sqrt(S),
    Iz:m*L*L/14,Ix:hullM*B*B/10+crewM*(B/2+0.75)*(B/2+0.75)*0.6+3*S,formK:135*B*L,crewArm:B/2+0.75,
    boom:0.62*Math.sqrt(S)+0.4,mast:1.35*Math.sqrt(S)};
}
function coef(a,as,clmax,cd0,post){
  const cl=a<=as?clmax*Math.sin(a/as*Math.PI/2):post*Math.sin(2*a)+(clmax-post*Math.sin(2*as))*Math.exp(-(a-as)/0.12);
  return[cl,cd0+1.2*Math.sin(a)**2];
}
// flat foil with induced drag (ar = effective aspect ratio): flow = direction the fluid moves, chord = leading->trailing edge (body rad)
function foil(flow,chord,qA,as,clmax,cd0,post,ar){
  let al=wrap(chord-flow);
  if(Math.abs(al)>Math.PI/2)al-=Math.PI*Math.sign(al);
  const a=Math.abs(al),[cl,cd0p]=coef(a,as,clmax,cd0,post),cd=cd0p+cl*cl/(Math.PI*ar),s=-Math.sign(al)||0,ux=Math.cos(flow),uy=Math.sin(flow);
  return[qA*(cd*ux-s*cl*uy),qA*(cd*uy+s*cl*ux),a,cl];
}
function makeEnv(seed){
  const r=rng(seed),wn=[];
  for(let i=0;i<3;i++)wn.push(TAU/(30+60*r()),r()*TAU);
  for(let i=0;i<3;i++)wn.push(TAU/(5+12*r()),r()*TAU);
  const wv=[1,0.62,0.4].map((w,i)=>({w,lam:[1,0.72,1.45][i],off:(r()-.5)*0.6,ph:r()*TAU}));
  return{seed,wn,wv,speed:5.5,from:30,shift:25,gust:0.35,waves:0.4,recover:3,dirTo:0,waveDir:0};
}
function envDirs(env){env.dirTo=rad(90-(env.from+180));env.waveDir=env.dirTo}
function windAt(env,t){
  const n=env.wn;
  const sh=rad(env.shift)*(0.6*Math.sin(n[0]*t+n[1])+0.3*Math.sin(n[2]*t+n[3])+0.2*Math.sin(n[4]*t+n[5]));
  const gs=env.gust*(0.45*Math.sin(n[6]*t+n[7])+0.35*Math.sin(n[8]*t+n[9])+0.25*Math.sin(n[10]*t+n[11]));
  const spd=Math.max(0.2,env.speed*(1+gs)),dir=env.dirTo+sh;
  return[spd*Math.cos(dir),spd*Math.sin(dir),spd,dir];
}
function waveAt(env,x,y,t){
  const H=env.waves;if(H<=0)return[0,0,0];
  let h=0,gx=0,gy=0;
  for(const c of env.wv){
    const lam=(5+9*H)*c.lam,k=TAU/lam,om=Math.sqrt(G*k),d=env.waveDir+c.off,dx=Math.cos(d),dy=Math.sin(d),a=0.5*H*c.w/2.02;
    const ph=k*(x*dx+y*dy)-om*t+c.ph;h+=a*Math.sin(ph);const s=a*k*Math.cos(ph);gx+=s*dx;gy+=s*dy;
  }
  return[h,gx,gy];
}
function newBoat(hd){return{x:0,y:0,hd,u:1.5,v:0,yaw:0,phi:0,phid:0,rud:0,sheet:0.45,board:1,crew:0,cap:0,caps:0,t:0,boomDir:Math.PI,luff:false,sailCL:0,sF:[0,0],aws:0,awa:0,tws:0,twd:0}}
// ctl: rud -1..1 (+ = turn to starboard), sheet 0 (hauled in)..1 (eased), board 0 (up)..1 (down), crew -1 (starboard)..1 (port)
function step(s,ctl,P,env,dt){
  const c=Math.cos(s.hd),sn=Math.sin(s.hd);
  s.rud=clamp(ctl.rud,-1,1);
  s.sheet+=clamp(ctl.sheet-s.sheet,-0.9*dt,0.9*dt);
  s.board+=clamp(ctl.board-s.board,-0.8*dt,0.8*dt);
  s.crew+=clamp(ctl.crew-s.crew,-1.6*dt,1.6*dt);
  const[wx,wy,ws,wd]=windAt(env,s.t);
  const vx=s.u*c-s.v*sn,vy=s.u*sn+s.v*c,ax=wx-vx,ay=wy-vy,aws=Math.hypot(ax,ay);
  const aU=ax*c+ay*sn,aV=-ax*sn+ay*c,fb=Math.atan2(aV,aU);
  let Fu=0,Fv=0,Tz=0,Tx=0;
  // sail: the sheet limits how far the boom can swing out; inside that limit it luffs
  const bmax=(0.05+0.95*s.sheet)*1.45,dev=wrap(fb-Math.PI);
  s.luff=Math.abs(dev)<=bmax;
  s.boomDir=s.luff?fb:Math.PI+Math.sign(dev)*bmax;
  const cphi=Math.cos(s.phi);
  const sail=s.cap?[0,0,0,0]:foil(fb,s.boomDir,0.5*RA*aws*aws*P.S*cphi,0.35,1.45,0.08,0.9,2.9);
  s.sailCL=sail[3];s.sF=[sail[0],sail[1]];
  Fu+=sail[0];Fv+=sail[1];Tz+=0.02*P.L*sail[1];
  const wdg=0.5*RA*aws*0.9;Fu+=wdg*aU;Fv+=wdg*aV;
  // centerboard + hull lateral
  const U2=s.u*s.u+s.v*s.v,flowW=Math.atan2(-s.v,-s.u);
  const kb=foil(flowW,Math.PI,0.5*RW*U2*(0.04+P.boardA*s.board),0.22,1.05,0.012,0.7,1+5*P.D*s.board);
  const cross=-0.5*RW*(0.1*P.L+0.5*P.boardA*s.board)*1.1*s.v*Math.abs(s.v);
  Fu+=kb[0];Fv+=kb[1]+cross;Tz+=0.05*P.L*kb[1];
  const Fwv=kb[1]+cross;
  // hull resistance: skin friction + wave-making hump (planing past it)
  const Fr=Math.abs(s.u)/Math.sqrt(G*P.L);
  let R=0.5*RW*P.swet*0.0065*(1+0.8*Math.abs(s.phi))*s.u*Math.abs(s.u);
  R+=P.m*G*0.06*Math.exp(-(((Fr-0.5)/0.17)**2))*Math.sign(s.u);
  R+=0.5*RW*P.boardA*s.board*0.008*s.u*Math.abs(s.u);
  if(s.u<0)R*=2.5;
  const into=(1-Math.cos(s.hd-env.waveDir))/2;
  R+=25*env.waves*(0.3+0.7*into)*s.u*Math.abs(s.u);
  if(Math.abs(s.phi)>0.75)R+=300*(Math.abs(s.phi)-0.75)*s.u;
  if(s.cap){R+=400*s.u;Fv-=400*s.v}
  Fu-=R;
  // waves push the boat downhill, roll it and knock the bow around
  const[,gx,gy]=waveAt(env,s.x,s.y,s.t),gu=gx*c+gy*sn,gv=-gx*sn+gy*c;
  Fu-=P.m*G*gu*0.35;Fv-=P.m*G*gv*0.2;Tz+=150*P.L*gv;
  // rudder (needs water flowing past it)
  const xr=-0.5*P.L,vr=s.v+s.yaw*xr;
  const rd=foil(Math.atan2(-vr,-s.u),Math.PI+s.rud*0.6,0.5*RW*(s.u*s.u+vr*vr)*0.13,0.25,1.1,0.012,0.7,3);
  Fu+=rd[0];Fv+=rd[1];Tz+=xr*rd[1];
  Tz+=50*P.L*s.phi*Math.max(0,s.u);                       // weather helm
  Tz-=(7.5*P.L*P.L*Math.sqrt(U2)+40)*s.yaw+6*P.L**3*s.yaw*Math.abs(s.yaw);
  // heel: sail high + foil low vs hull form + crew weight
  Tx+=-P.hCE*cphi*sail[1]+(0.15+0.55*P.D*s.board)*Fwv;
  Tx+=-P.formK*Math.sin(s.phi)*Math.max(0,1-(s.phi/1.3)**2);
  Tx+=-P.crewM*G*s.crew*P.crewArm*cphi;
  Tx+=0.2*P.m*G*P.B*gv;
  Tx-=0.9*Math.sqrt(P.Ix*P.formK)*s.phid;
  if(s.cap>0){
    s.cap-=dt;s.phi+=(Math.sign(s.phi||1)*1.45-s.phi)*Math.min(1,3*dt);s.phid=0;
    if(s.cap<=0){s.cap=0;s.phi=0;s.crew=0}
  }else{
    s.phid+=Tx/P.Ix*dt;s.phi+=s.phid*dt;
    if(Math.abs(s.phi)>1.2){s.cap=env.recover;s.caps++}
  }
  s.u+=(Fu/(P.m*1.05)+s.yaw*s.v)*dt;
  s.v+=(Fv/(P.m*1.6)-s.yaw*s.u)*dt;
  s.yaw+=Tz/P.Iz*dt;
  s.hd=wrap(s.hd+s.yaw*dt);
  const c2=Math.cos(s.hd),s2=Math.sin(s.hd);
  s.x+=(s.u*c2-s.v*s2)*dt;s.y+=(s.u*s2+s.v*c2)*dt;s.t+=dt;
  s.aws=aws;s.awa=fb;s.tws=ws;s.twd=wd;
}


/* ================= THE SKIPPER =================
   The brain decides 10 times a second (every DECIDE physics steps) and holds its controls in between. */
const DECIDE = 12, N_OBS = 18, N_ACT = 4;
// What the skipper senses, all relative to the bow and scaled to roughly -1..1.
// s: boat state after a step; mark: {x, y} the boat is sailing to.
function observe(s, mark) {
  const twFrom = wrap(s.twd + Math.PI - s.hd), awFrom = wrap(s.awa + Math.PI);
  const dx = mark.x - s.x, dy = mark.y - s.y, brg = wrap(Math.atan2(dy, dx) - s.hd), dist = Math.hypot(dx, dy);
  return [Math.sin(awFrom), Math.cos(awFrom), s.aws / 10, Math.sin(twFrom), Math.cos(twFrom), s.tws / 10,
    Math.sin(brg), Math.cos(brg), Math.tanh(dist / 60), s.u / 4, s.v / 2, s.yaw, s.phi / 1.2, s.phid / 3,
    2 * s.sheet - 1, 2 * s.board - 1, s.crew, s.cap > 0 ? 1 : 0];
}
// Brain outputs (each -1..1) to controls.
function actToCtl(o) {
  return { rud: clamp(o[0], -1, 1), sheet: clamp((o[1] + 1) / 2, 0, 1), board: clamp((o[2] + 1) / 2, 0, 1), crew: clamp(o[3], -1, 1) };
}
const ACTS = { tanh: Math.tanh, identity: (x) => x, sigmoid: (x) => 1 / (1 + Math.exp(-x)), relu: (x) => Math.max(0, x) };
// A NEAT network exported by sail/export.py: feed-forward, sum aggregation, plus optional memory links
// ([from, to, w, 1]) that read a node's value from the previous call. Make a fresh brain for every race
// (or call brain.reset()).
function makeNet(net) {
  const nodes = net.nodes, f = net.flags || {}, ot = ACTS[net.output_transform] || ACTS.identity;
  const into = {}, memInto = {};
  for (const c of net.conns) { const t = c.length > 3 && c[3] ? memInto : into; (t[c[1]] = t[c[1]] || []).push([c[0], c[2]]); }
  const outSet = new Set(net.outputs.map(String)), inSet = new Set(net.inputs.map(String));
  let last = {};
  const forward = function (obs) {
    const val = {};
    net.inputs.forEach((id, k) => {
      const n = nodes[id] || {};
      val[id] = f.input_act ? (ACTS[n.act] || Math.tanh)((n.res ?? 1) * obs[k] + (n.bias || 0)) : obs[k];
    });
    for (const id of net.order) {
      if (inSet.has(String(id))) continue;
      const n = nodes[id] || {};
      let z = 0;
      for (const [a, w] of into[id] || []) z += w * (val[a] || 0);
      for (const [a, w] of memInto[id] || []) z += w * (last[a] || 0);
      z = (f.use_res === false ? 1 : (n.res ?? 1)) * z + (n.bias || 0);
      val[id] = (outSet.has(String(id)) && f.out_node_act === false) ? z : (ACTS[n.act] || Math.tanh)(z);
    }
    last = val;
    return net.outputs.map((id) => ot(val[id] || 0));
  };
  forward.reset = () => { last = {}; };
  return forward;
}

const api = { TAU, G, RA, RW, DT, KN, DECIDE, N_OBS, N_ACT, wrap, clamp, deg, rad, rng, boatParams, coef, foil, makeEnv, envDirs,
  windAt, waveAt, newBoat, step, observe, actToCtl, makeNet };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.SailCore = api;
})(typeof window !== "undefined" ? window : globalThis);
