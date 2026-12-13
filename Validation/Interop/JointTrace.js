function polyExtension(topic,payload){
    if(topic!=='joint.result')return;
    if(payload!=='11/1')throw Error('Joint checks and break callbacks '+payload+' expected 11/1');
    print('[PolySpecs] Planar motors, constraints and joint break PASS');
}
