// Run before the Field Notes hand trace. Inspect both cameras while the
// C# component from the guide drives the material shared by their passes.
const handTrace=polyExtension.beforeTick;
polyExtension.beforeTick=(function(){
    let count=0,low=1,high=0;
    return function(s,send){
        if(++count>3&&count<=63){
            const panel=s.map[s.doc.camera];
            const monitor=s.find('Viewfinder');
            const a=s.features.output(panel,panel.projection).grade;
            const b=s.features.output(monitor,monitor.projection).grade;
            const fade=s.find('Harbor fade').scripts[0];
            const strength=s.call('Material','GetFloat',fade.grade,['_Strength']);
            const u=1-strength,v=.81*strength,bias=.06*strength;
            const linear=.2+1.6*bias;
            if(a?.length!==92||b?.length!==92||Math.abs(a[0]-u*linear)>1e-4||
                Math.abs(a[1]-v*linear)>1e-4||Math.abs(a[4]-bias*(.2+.8*bias))>1e-4||
                Math.abs(a[20]-.8*u*u)>1e-4||Math.abs(a[24]-1.6*u*v)>1e-4||
                Math.abs(a[76]-.231)>1e-4||Math.abs(a[84]-.1452)>1e-4||
                a.some((value,i)=>Math.abs(value-b[i])>1e-5))
                throw Error('Harbor Grade camera transform at frame '+count);
            low=Math.min(low,strength);high=Math.max(high,strength);
            if(count===63){
                if(high-low<.02)throw Error('Harbor Grade did not animate');
                print('[PolySpecs] Harbor Grade | animated quadratic color and eight neighbor weights PASS');
                print('[PolySpecs] Harbor Grade | 60 frames on the viewfinder and game screen PASS');
            }
        }
        handTrace(s,send);
    };
})();
