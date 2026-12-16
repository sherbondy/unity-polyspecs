// Private previews only. One bit per public IL declaration accessed and one
// bit per emitted method entered. Nothing here changes binding dispatch.
function polyApiUsage(config,program){
    const count=config.slots+program.length;
    if(!Number.isSafeInteger(count)||!Number.isSafeInteger(config.slots)||config.slots<0||
        !/^[0-9a-f]{64}$/.test(config.id))throw Error('Invalid usage map');
    const bytes=new Uint8Array(Math.ceil(count/8));
    function reach(i){bytes[i>>>3]|=1<<(i&7)}
    const methods=program.map((fn,index)=>fn&&function(runtime,args){
        reach(config.slots+index);
        return fn(runtime,args);
    });
    function emit(log){
        const header='API map '+config.id+' ';
        // Coordinates only. Counters contain no names or call arguments.
        log(header+config.slots+' '+program.length+' '+bytes.length);
        for(let i=0;i<bytes.length;i+=384)
            log('API bits '+i+' '+Base64.encode(bytes.slice(i,i+384)));
        log('API end '+config.id);
    }
    return {methods,reach,emit,frame:config.frame};
}
