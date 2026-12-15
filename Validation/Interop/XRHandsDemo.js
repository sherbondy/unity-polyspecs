// Scrub Unity's silent tutorial by interacting with its unmodified controls.
polyExtension.beforeTick=xrInput((s,q,input)=>{
    const {live,point,center,check,pass,cancel}=input;
    if(!q.movie){
        q.movie=s.nodes.find(n=>live(n)&&n.video);
        q.slider=s.nodes.find(n=>live(n)&&n.control?.$type==='UI.Slider'&&s.map[n.parent].name==='Video Player Slider');
        check(q.movie&&q.slider,'video controls');
        q.tick=0;
    }
    const player=q.movie.video;
    if(!q.tick&&(!player.isPrepared||player.frame<4))return;
    const tick=q.tick++;
    if(tick<10){point(center(q.movie),tick>=3&&tick<6);return}
    if(tick===10)check(player.isPaused&&!player.isPlaying,'video button');
    if(tick<26){point(center(q.slider,tick<17?.5:.7),tick>=13&&tick<23);return}
    if(tick===26)check(player.isPlaying&&Math.abs(q.slider.control.value-.7)<.08,'scrub value');
    if(tick<36){point(center(q.movie),tick>=29&&tick<33);return}
    cancel(2);
    if(tick>42){
        check(player.isPaused&&player.frameCount===294&&player.frame>=195&&player.frame<264,'pause after scrub '+player.frame);
        const text=s.nodes.find(n=>live(n)&&n.visible&&n.ui?.renderMesh?.vertexCount&&
            n.scripts.some(c=>/^00:0[678] \/ 00:09$/.test(c.m_text)));
        check(text,'video clock');
        if(player.control)check(Math.abs(player.control.currentTime-player.time)<.18,'native time');
        pass('Original video controls, seek 70%, time label, hands demo');
    }
});
