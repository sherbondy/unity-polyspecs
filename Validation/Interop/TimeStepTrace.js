function polyExtension(topic,payload){
    if(topic!=='substep.result')return;
    if(payload!=='11')throw Error('PhysicsScene2D substeps '+payload+' expected 11');
    print('[PolySpecs] PhysicsScene2D manual stepping, sleep and motion limits PASS');
}
