function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(state){
        if(++frame===65){
            const grid=state.find('Lanes');
            if(!grid||state.nodes.length!==4738)throw Error('Unexpected lane layout');
            let calls=0;
            for(let i=0;i<128;i++){
                const c=state.find('Lane '+i).scripts[0];
                if(!c.complete||c.entries!==2||c.stays!==8||c.exits!==2||c.wrong!==0||
                    c.enterMask!==258||c.stayMask!==3870||c.exitMask!==4128)
                    throw Error('Incorrect lane '+i+' after step '+[c.step,c.entries,c.stays,c.exits,c.wrong].join('/'));
                calls+=c.entries+c.stays+c.exits;
            }
            print('[PolySpecs] Lanes | 4608 gates, 128 bodies, '+calls+' trigger callbacks PASS');
        }
        return {frameDelta:0.02};
    };
})();
