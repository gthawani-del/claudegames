// ===== AUDIO: everything synthesised =====
let AC=null,MG,SG,muted=false,NB,music='none',mt=0,ms_=0;
const hz=n=>440*Math.pow(2,(n-69)/12);
function audioOn(){if(AC){AC.resume();return}try{AC=new(window.AudioContext||window.webkitAudioContext)()}catch(e){return}
 const c=AC.createDynamicsCompressor();c.threshold.value=-14;c.ratio.value=5;c.connect(AC.destination);SG=AC.createGain();SG.gain.value=.9;SG.connect(c);MG=AC.createGain();MG.gain.value=.34;MG.connect(c);
 NB=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate);const d=NB.getChannelData(0),R=rng(3);for(let i=0;i<d.length;i++)d[i]=R()*2-1;
 const w=AC.createBufferSource();w.buffer=NB;w.loop=true;const f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=420;f.Q.value=.6;const g=AC.createGain();g.gain.value=.05;w.connect(f).connect(g).connect(SG);w.start();mt=AC.currentTime+.1}
const env=(g,t,a,p,d)=>{g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(p,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d)};
function osc(type,f0,f1,d,v,out=SG,t=AC.currentTime,a=.004){const o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.setValueAtTime(f0,t);if(f1!==f0)o.frequency.exponentialRampToValueAtTime(f1,t+d);env(g,t,a,v,d);o.connect(g).connect(out);o.start(t);o.stop(t+a+d+.05)}
function nz(type,f0,f1,d,v,q=.8,a=.004,t=AC.currentTime,out=SG){const s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();s.buffer=NB;f.type=type;f.Q.value=q;f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(f1,t+d);env(g,t,a,v,d);s.connect(f).connect(g).connect(out);s.start(t,Math.random());s.stop(t+a+d+.05)}
const SFX={step:v=>{osc('sine',70,30,.28,.55*v);nz('lowpass',500,90,.2,.35*v);nz('highpass',2600,1800,.09,.05*v)},swing:()=>nz('bandpass',300,1500,.2,.28,1.4,.05),
 hit:p=>{osc('sine',150,34,.32,.9);nz('lowpass',3800,240,.22,.8);for(const f of[523,811,1277,1933])osc('triangle',f*(p||1),f*.97,.32,.075);nz('bandpass',2400,900,.12,.4,2)},
 slam:()=>{osc('sine',95,24,.9,1);nz('lowpass',1600,60,1,.85);osc('sine',52,28,1.3,.6)},boom:()=>{osc('sine',120,22,1.1,1);nz('lowpass',5200,80,1.2,.9);nz('highpass',1800,700,.5,.16)},
 servo:()=>{osc('sawtooth',180,310,.18,.03);},charge:()=>{osc('sawtooth',110,880,.42,.12);osc('sine',220,1760,.42,.16)},
 beam:()=>{for(const f of[110,165,221,440])osc('sawtooth',f,f*1.02,1.2,.07);nz('bandpass',3200,2200,1.2,.28,.7,.03);osc('sine',1320,1300,1.1,.09)},
 dash:()=>{nz('bandpass',500,3200,.35,.4,.8,.03);osc('sine',90,50,.3,.4)},hurt:()=>{osc('square',120,46,.3,.22);nz('lowpass',2200,200,.3,.6)},treehit:()=>{for(let i=0;i<7;i++)osc('sine',1500+Math.random()*2600,1200,.25,.06,SG,AC.currentTime+i*.035);nz('highpass',3000,2000,.3,.22);osc('sine',90,40,.4,.6)},
 warn:()=>{osc('square',300,220,.16,.07)},roar:()=>{for(const f of[58,63,87])osc('sawtooth',f*1.5,f*.7,1.2,.18,SG,AC.currentTime,.1);nz('bandpass',500,180,1.2,.4,1.2,.1)},bell:n=>{osc('sine',hz(n),hz(n),1.6,.13);osc('sine',hz(n)*2.76,hz(n)*2.76,.7,.04)},
 rise:()=>{[60,64,67,72,76,79,84].forEach((n,i)=>osc('triangle',hz(n),hz(n),2.2,.10,SG,AC.currentTime+i*.09,.05))},pop:()=>osc('sine',700,1100,.08,.08)};
const sfx=(n,a)=>{if(AC&&!muted)try{SFX[n](a??1)}catch(e){}};
// Traditional tunes: "God Rest Ye Merry" (battle, minor) and "Silent Night" (tender)
const GR=[[76,1],[76,1],[83,1],[83,1],[81,1],[79,1],[78,1],[76,1],[74,1],[76,1],[78,1],[79,1],[81,1],[83,3],[0,1],[76,1],[83,1],[83,1],[81,1],[79,1],[78,1],[76,1],[74,1],[76,1],[78,1],[79,1],[81,1],[83,3],[0,1],[84,1],[81,1],[83,1],[84,1],[86,1],[88,1],[83,1],[81,1],[79,1],[76,1],[78,1],[79,1],[81,2],[79,1],[81,1],[83,2],[84,1],[83,1],[83,1],[81,1],[79,1],[78,1],[76,2],[79,.5],[78,.5],[76,1],[81,2],[79,1],[81,1],[83,1],[84,1],[86,1],[88,1],[83,1],[81,1],[79,1],[78,1],[76,3],[0,1]];
const SN=[[67,1.5],[69,.5],[67,1],[64,3],[67,1.5],[69,.5],[67,1],[64,3],[74,2],[74,1],[71,3],[72,2],[72,1],[67,3],[69,2],[69,1],[72,1.5],[71,.5],[69,1],[67,1.5],[69,.5],[67,1],[64,3],[69,2],[69,1],[72,1.5],[71,.5],[69,1],[67,1.5],[69,.5],[67,1],[64,3],[74,2],[74,1],[77,1.5],[74,.5],[71,1],[72,3],[76,3],[72,1.5],[67,.5],[64,1],[67,1.5],[65,.5],[62,1],[60,3],[0,3]];
let mi=0,mb=0,md=0;function setMusic(m){if(m===music)return;music=m;mi=0;mb=0;md=0;if(AC)mt=AC.currentTime+.15}
function musicTick(){if(!AC||music==='none'||muted)return;const now=AC.currentTime;if(mt<now-.5)mt=now+.05;const war=music==='war'||music==='boss';const spb=war?(music==='boss'?.36:.41):.62;
 while(mt<now+.18){const S=war?GR:SN,[n,l]=S[mi];if(n){if(war){osc('sawtooth',hz(n-12),hz(n-12),l*spb*.9,.055,MG,mt,.015);osc('square',hz(n-24),hz(n-24),l*spb*.8,.05,MG,mt,.01);osc('triangle',hz(n),hz(n),l*spb,.09,MG,mt)}else{osc('sine',hz(n+12),hz(n+12),1.6,.22,MG,mt);osc('sine',hz(n+24),hz(n+24),.8,.05,MG,mt);osc('triangle',hz(n-12),hz(n-12),l*spb,.06,MG,mt,.2)}}
  const steps=Math.max(1,Math.round(l*2));for(let k=0;k<steps;k++){const t=mt+k*spb/2,b=mb+k;if(war){osc('sawtooth',hz(b%8<6?28:31),hz(b%8<6?28:31),.16,.16,MG,t);if(b%4===0){osc('sine',130,42,.18,.75,MG,t);}if(b%4===2)nz('bandpass',1900,1300,.14,.42,.7,.002,t,MG);nz('highpass',8000,7000,.035,b%2?.13:.07,.7,.002,t,MG);if(music==='boss'&&b%16===0)osc('sine',hz(76),hz(76),1.8,.16,MG,t)}else if(b%6===0){for(const c of[48,55,64])osc('triangle',hz(c),hz(c),spb*3.4,.05,MG,t,.4)}}
  mb+=steps;mt+=l*spb;mi=(mi+1)%S.length}}
