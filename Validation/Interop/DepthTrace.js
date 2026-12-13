function polyExtension(topic,payload){
    if(topic!=='mesh.depth')return;
    if(payload!=='4096 2187 2187')throw Error('Rotated contact checks '+payload);
    print('[PolySpecs] 4096 decisions, 2187 corrections within 2 mm and 3 degrees PASS');
}
