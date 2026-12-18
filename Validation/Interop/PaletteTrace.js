// Compare Unity and the Lens after class changes, reparenting and sheet removal.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let published=false,tick=0;
    return function(s){
        if(published)return;
        const probe=s.find('Banner').scripts.find(x=>x.$type.endsWith('PaletteTrial'));
        if(!probe.finished){
            if(++tick===120)throw Error('Custom style sequence did not finish');
            return;
        }
        print('[PolySpecs] Dimensions | '+JSON.stringify(probe.layout));
        print('[PolySpecs] Palette | '+JSON.stringify({events:probe.events,samples:probe.samples}));
        print('[PolySpecs] Custom styles | class, hierarchy and style sheet changes recorded');
        published=true;
    };
})();
