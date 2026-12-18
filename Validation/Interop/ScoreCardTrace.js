function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        ++frame;
        if(frame!==8&&frame!==386)return;
        const client=s.find('Score').scripts[0];
        if(frame===386){
            const display=s.find('Status').ui;
            if(client.changes!==30||client.rendered!==30||!display.renderMesh?.parts?.some(o=>o.indices?.length))
                throw Error('Incomplete scoreboard updates '+client.changes+' / '+client.rendered);
            print('[PolySpecs] Score Card | 30 scoreboard updates PASS');
            return;
        }
        if(client.writes!==8||client.history!==scoreReference.history||client.values.length!==80)
            throw Error('Incomplete UI frame');
        let peak=0;
        for(let i=0;i<80;i++){
            const actual=client.values[i],reference=scoreReference.values[i];
            const error=Math.abs(actual-reference);
            if(!Number.isFinite(error)||error>(i%10<4?0:.1))throw Error('Score sample '+i+' expected '+reference+' actual '+actual);
            peak=Math.max(peak,error);
        }
        print('[PolySpecs] Score Card | 8 captions, 80 values matched Unity PASS');
        print('[PolySpecs] Score Card | max error '+peak);
    }
})();
