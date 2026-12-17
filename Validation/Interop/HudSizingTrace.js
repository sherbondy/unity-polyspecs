function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    function sample(output,center){
        if(!output)return;
        const t=ProceduralTextureProvider.createFromTexture(output);
        const w=t.getWidth(),h=t.getHeight(),row=new Uint8Array(4*w);
        t.control.getPixels(0,Math.floor(h/2),w,1,row);
        for(const x of [.08,.31,.44,.5,.56,.69,.92]){
            const i=4*Math.floor(x*w);
            const color=x<.4||x>.6?2:center;
            for(let k=0;k<3;k++)if(k===color?row[i+k]<210:row[i+k]>35)
                throw Error('HUD pixel '+tick+' x='+x+' got '+row[i]+','+row[i+1]+','+row[i+2]);
        }
    }
    return function(s,send,entries,comfort,output){
        ++tick;
        if(tick<5||tick>32)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==37||trial.summary!=='HudSizing PASS')
            throw Error('HudSizing step '+trial.checks);
        const hud=s.find("HUD");
        if(!s.doc.display||s.doc.ortho||!s.panel.driving||s.doc.camera!==s.find("Second").id||
            !Number.isFinite(hud.s.x)||hud.s.x<=0||hud.rect[2]<=0)throw Error('Dynamic perspective camera or canvas');
        if(tick===5||tick===17||tick===32){
            const expected=tick===5?0:tick===17?1:2;
            if(trial.clicks!==expected)throw Error('Expected '+expected+' clicks, received '+trial.clicks);
            sample(output,expected%2);
        }
        // Pinch with the right hand while actively steering with the left.
        if(tick===5||tick===6||tick===7||tick===11){
            const delta=tick===7?5:0;
            send({slot:1,ray:[-delta,delta,0,0,0,1],held:tick===6||tick===7});
        }
        if(tick>=7&&tick<=10)send({slot:2,ray:[0,0,0,0,0,1],held:tick===8||tick===9});
        if(tick===7&&(s.panel.axis.x>-.999||s.panel.axis.y<.999))throw Error('Independent steering and throttle');
        // Direct touch arms in front of the screen, presses, then withdraws.
        if(tick>=19&&tick<=24){
            const joints=new Array(182).fill(0);
            joints[72]=(s.doc.screenDistance||112)-(tick<21||tick===24?2:.25);
            send({slot:2,mask:1<<10,estimated:0,joints,held:false});
        }
        if(tick===32)print(output?'[PolySpecs] HudSizing | 37 C# checks, 21 pixels, steering, pinch and poke PASS':
            '[PolySpecs] HudSizing | 37 C# checks and input PASS');
    };
})();
