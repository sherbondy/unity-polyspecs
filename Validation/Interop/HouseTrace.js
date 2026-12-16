function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==8)return;
        const sample=s.find('House reference').scripts[0];
        const rows=sample.actual.split(',');
        const tags=rows.map(x=>x==='System.NullReferenceException'?'null':x==='completed'?'ok':'?');
        if(tags.length!==4||tags.includes('?')||!(/^[a-f0-9]{64}$/.test(sample.sceneHash))||
            !(/^[a-f0-9]{64}$/.test(sample.scriptHash)))throw Error('Invalid reference output');
        print('[PolySpecs] House probe | '+sample.sceneHash+' '+sample.scriptHash+' '+tags.join(' ')+' PASS');
    };
})();
