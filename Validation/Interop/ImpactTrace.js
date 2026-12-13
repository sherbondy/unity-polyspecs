function polyExtension(topic,payload){
    if(topic!=='impact.result')return;
    if(payload!=='17')throw Error('Collision policy and impact callbacks '+payload+' expected 17');
    print('[PolySpecs] Planar contact filters, signed velocities and impact impulses PASS');
}
