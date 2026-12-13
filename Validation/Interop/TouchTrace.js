// Play the exact Unity event schedule on the game clock. Check the results
// written by the compiled C# scripts, including the values seen in callbacks.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let index=0,original=null,worst=0,compared=0;
    const check=(ok,message)=>{if(!ok)throw Error('Touches '+index+' '+message)};
    return s=>{
        if(index>=touchData.frames.length)return;
        const p=s.find('Touch').scripts[0];
        if(!original){
            original=s.tick;
            s.tick=dt=>{
                const next=touchData.frames[index];
                if(next)for(const event of next.events){
                    const [id,phase,x,y,force]=event.values;
                    s.contacts.sample(id+3,x/1280,y/Math.round(1280/(s.doc.aspect||1.5)),phase<3,force,phase===4);
                }
                original(next?next.time-s.time.unscaledTime:dt);
            };
            return;
        }
        const f=touchData.frames[index];
        function compare(key,values,n){
            const expected=f[key];
            check(n===expected.length,key+' count '+n+' expected '+expected.length);
            let i=0;
            for(const row of expected)for(const value of row.values){
                const diff=Math.abs(values[i]-value);
                check(diff<.0001,key+'['+i+'] '+values[i]+' expected '+value);
                worst=Math.max(worst,diff);i++;compared++;
            }
        }
        check(p.frame===index+1&&p.checks===p.frame,'C# tick or capability');
        compare('actions',p.actions,p.actionCount);p.actionCount=0;
        compare('active',p.active,p.count);
        compare('changes',p.changed,p.events);p.events=0;
        compare('fingers',p.fingers,p.fingerCount);
        compare('controls',p.controls,4);
        check(p.mouse===0,'mouse simulation');
        if(index===4)check(p.legacyCount===2&&p.secondId===1&&p.anyHeld===1,'second contact');
        if(index===7)check(p.legacyCount===1&&p.anyHeld===1,'switched primary');
        if(++index===touchData.frames.length){
            s.tick=original;
            check(compared===3980,'different schedule');
            print('[PolySpecs] Touch peak error '+worst.toFixed(7));
            print('[PolySpecs] Enhanced Touch, raw controls, history and 105 action callbacks and 3980 Unity values PASS');
        }
    };
})();
