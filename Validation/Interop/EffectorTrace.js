function polyExtension(topic,payload){
    if(topic!=='effector.result')return;
    if(payload!=='10')throw Error('Effector checks '+payload+'/10');
    print('[PolySpecs] 2D effectors PASS');
}
