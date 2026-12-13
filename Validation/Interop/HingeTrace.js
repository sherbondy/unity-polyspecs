function polyExtension(topic,payload) {
    if(topic!=='hinges.results')return;
    const [checks,breaks,threshold,angle,speed]=payload.split(' ').map(Number);
    if(checks!==12||breaks!==1||threshold!==5||Math.abs(angle)<20||Math.abs(speed)<20)
        throw Error('Joint checks '+payload);
    print('[PolySpecs] 12 joint, drive and break checks PASS');
}
