#!/usr/bin/env bash
cd "$(dirname "$0")/src" && (cat shell.html 1_engine.js 2_models.js 3_rig.js 4_audio.js 5_game.js; echo 'window.__G=()=>G;window.__T={set test(v){test=v},step,build,render:()=>{build();render(sc,W,H);hud()},press,input,cine,startWave,play,spawnBot,Q,resize,hurtSanta,reset:reset,endCine};boot();
}
</script>
</body>
</html>') > ../index.html; ls -la ../index.html
