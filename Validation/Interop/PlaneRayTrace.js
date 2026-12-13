function polyExtension(topic,payload){
    if(topic!=='depth.result')return;
    if(payload!=='19')throw Error('Depth and shape checks '+payload+' expected 19');
    print('[PolySpecs] Depth planes, ray buffers, world queries and compound shape bounds PASS');
}
