function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==8)return;
        const t=s.find('Cargo').scripts[0];
        if(!t.finished||t.checks!==22||t.count!==176)throw Error('Dictionary check '+t.checks+', item '+t.count);
        for(let i=0;i<t.count;i+=22)
            print('[PolySpecs] Cargo row '+JSON.stringify({start:i,values:t.values.slice(i,i+22)}));
        print('[PolySpecs] Cargo | '+t.checks+' checks and '+t.count+' values recorded');
    };
})();
