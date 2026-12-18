function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frames=0;
    return function(){
        if(++frames===386)print('[PolySpecs] Control | 385 updates recorded');
    };
})();
