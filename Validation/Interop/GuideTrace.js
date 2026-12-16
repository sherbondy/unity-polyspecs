function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const gate=s.find('Gate').scripts[0],buffer=s.find('Buffer').scripts[0],cancel=s.find('Cancel').scripts[0];
        const result=[gate.points,buffer.total,cancel.after,!!cancel.cancelled,!!cancel.removed];
        if(result.join(',')!=='25,72,0,true,true'||cancel.gate.points!==0)
            throw Error('Guide example mismatch '+result.join(','));
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        print('[PolySpecs] Guide | '+gate.points+' points, GPU total '+buffer.total+', cancelled '+cancel.after+' PASS');
    };
})();
