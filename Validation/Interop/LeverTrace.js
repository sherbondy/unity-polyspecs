function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,prior=0;
    return function(s,submit){
        const i=frame++;
        if(i>=30)return;
        if(i){
            const r=s.find("Right ray").pointer,d=s.find("Timeline").director;
            if((i<=27)!==!!r.hovered||!!r.selected!==(prior>0)||d.playing!==(prior>0))
                throw Error("Selection or tracking loss "+i);
            if(!(Math.abs(d.time-prior)<.00001))throw Error("Director time "+i+" "+d.time);
            if(prior>0&&!(Math.abs(s.find("Slider").p.x-.4*prior)<.00001))throw Error("Position "+i);
            if(!!s.find("Window")!==(prior>=.45&&prior<.8))throw Error("Activation "+i);
            if(!!s.find("Crossing")!==(i>8))throw Error("Signal "+i);
            if(i===29)print("[PolySpecs] InteractionAnimator | hover, pinch, scrub, signal, release and tracking loss PASS");
        }
        const v=i<4||i>=20&&i<23?0:i<8?.25:i<12?.6:i<16?.95:i<20?.38:.75;
        prior=i>=27?0:v;
        if(i>=27)submit({slot:2,cancel:true});
        else submit({slot:2,mode:1,x:.5,y:.5,held:v>0,strength:v,ray:[0,0,0,0,0,1],
            rotation:[0,0,0,1],point:[0,0,.9]});
    };
})();
