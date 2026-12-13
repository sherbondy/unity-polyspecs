function polyExtension(topic,payload){
    if(topic!=='tiling.result')return;
    if(payload!=='4')throw Error('Tiling '+payload+'/4');
    print('[PolySpecs] Auto-tiled colliders PASS');
}
