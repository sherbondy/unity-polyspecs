function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false;
    return function(s,send){
        if(done)return;
        frame++;
        const g=s.find("Probe").scripts[0];
        if(frame>6&&frame<10){
            const x=.5+5/(16*s.doc.aspect),y=.5+3.3/16,held=frame===8;
            const z=s.doc.screenDistance;
            const width=s.doc.screenWidth||Math.min(60,52*s.doc.aspect)*Math.min(1,z/112);
            send({slot:2,mode:1,x,y,held,strength:+held,ray:[0,0,0,(x-.5)*width,(y-.5)*width/s.doc.aspect,z]});
        }
        if(g.phase===4){
            if(!g.destination||!g.crossing||!g.crossed||!g.responded||g.peakHeight<1.95||!g.moved||
               !g.disabled||!g.reloaded||!g.arrived||!g.wander)throw Error("Navigation example results "+g.peakHeight);
            print("[PolySpecs] Islands | click, custom link, Timeline, roaming and surface reactivation PASS");
            done=true;
        }
        if(!done&&(g.elapsed>12||frame>2500))throw Error("Navigation registration "+g.phase+" at "+g.elapsed);
    };
})();
