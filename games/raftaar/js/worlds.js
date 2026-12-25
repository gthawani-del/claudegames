// The nine worlds: light, handling, risk and what fills each one.
// risk 1-3 sets traffic, score multiplier and the time a ring gives you.
self.WORLDS=[
 {key:'city',name:'Neon City',hi:'शहर',twist:'Wet road, steady traffic',risk:1,time:15,len:1250,grip:7.5,grav:24,wet:.8,night:1,ring:[1,.12,.5],
  sun:[.3,.6,.5],sunC:[0,0,0],zen:[.012,.012,.045],hor:[.10,.035,.13],gnd:[.03,.015,.04],fogC:[.085,.032,.115],fog:.0042,rows:46,dense:.45,kinds:['car','car','barrier']},
 {key:'desert',name:'Red Desert',hi:'रेगिस्तान',twist:'Ramps and loose rocks',risk:1,time:15,len:1300,grip:6.2,grav:20,wet:0,night:0,ring:[1,.42,.08],
  sun:[-.55,.30,.72],sunC:[3.1,1.9,1.1],zen:[.16,.24,.52],hor:[.95,.55,.42],gnd:[.30,.16,.10],fogC:[.80,.47,.37],fog:.0019,rows:44,dense:.5,kinds:['rock','rock','ramp','car']},
 {key:'snow',name:'Snow Pass',hi:'बर्फ़',twist:'Almost no grip',risk:2,time:17,len:1200,grip:2.5,grav:22,wet:.35,night:0,ring:[.35,.75,1],
  sun:[.62,.30,.60],sunC:[2.1,1.6,1.2],zen:[.20,.32,.58],hor:[.72,.70,.80],gnd:[.34,.38,.46],fogC:[.66,.67,.78],fog:.0036,rows:50,dense:.45,kinds:['car','rock','barrier']},
 {key:'sea',name:'Open Sea',hi:'समंदर',twist:'Your car becomes a windsurf board',risk:2,time:24,len:760,grip:4.5,grav:15,wet:0,night:0,ring:[.1,1,.75],board:1,
  sun:[-.25,.26,.93],sunC:[3.0,2.2,1.4],zen:[.12,.24,.46],hor:[.82,.62,.46],gnd:[.04,.12,.13],fogC:[.80,.62,.47],fog:.0030,rows:44,dense:.6,kinds:['buoy','spire']},
 {key:'deep',name:'Glass Deep',hi:'गहराई',twist:'Boost costs half',risk:1,time:15,len:1300,grip:8,grav:20,wet:.8,night:1,ring:[.12,.45,1],
  sun:[.2,.93,.3],sunC:[.30,.85,1.05],zen:[.03,.38,.55],hor:[.012,.12,.22],gnd:[.01,.07,.09],fogC:[.010,.10,.185],fog:.0062,rows:46,dense:.45,kinds:['car','barrier']},
 {key:'lava',name:'Lava Field',hi:'लावा',twist:'Fallen rock everywhere',risk:3,time:19,len:1250,grip:6.8,grav:22,wet:0,night:1,ring:[1,.2,.04],
  sun:[.45,.40,.70],sunC:[.75,.25,.10],zen:[.045,.022,.03],hor:[.34,.085,.04],gnd:[.24,.07,.02],fogC:[.20,.05,.03],fog:.0030,rows:33,dense:.85,kinds:['rock','rock','ramp','barrier']},
 {key:'bombay',name:'Bombay Rain',hi:'बंबई',twist:'Taxis in every lane',risk:3,time:19,len:1250,grip:5.2,grav:24,wet:1,night:1,ring:[.12,.78,.88],
  sun:[.3,.6,.5],sunC:[0,0,0],zen:[.018,.026,.045],hor:[.075,.078,.09],gnd:[.035,.028,.02],fogC:[.062,.066,.080],fog:.0032,rows:31,dense:.9,kinds:['taxi','taxi','taxi','car']},
 {key:'tunnel',name:'Amber Tunnel',hi:'सुरंग',twist:'Narrow, walls bite',risk:2,time:17,len:1300,grip:7.5,grav:24,wet:.7,night:1,ring:[1,.55,.08],walls:1,
  sun:[.3,.6,.5],sunC:[0,0,0],zen:[.10,.05,.015],hor:[.17,.08,.022],gnd:[.09,.042,.012],fogC:[.21,.095,.025],fog:.0050,rows:38,dense:.7,kinds:['car','car','taxi']},
 {key:'moon',name:'The Moon',hi:'चाँद',twist:'Last world. Low gravity, big ramps',risk:3,time:0,len:1700,grip:6.5,grav:7,wet:.55,night:1,ring:[.55,.35,1],
  sun:[-.62,.45,-.35],sunC:[2.6,2.5,2.4],zen:[.004,.005,.010],hor:[.012,.012,.022],gnd:[.05,.05,.055],fogC:[.014,.014,.024],fog:.0004,rows:40,dense:.6,kinds:['ramp','rock','car']}
];
