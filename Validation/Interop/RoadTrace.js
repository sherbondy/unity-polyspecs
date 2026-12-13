function polyExtension(topic,payload){
    if(topic!=='road.result')return;
    if(payload!=='10')throw Error('Road checks '+payload+' expected 10');
    print('[PolySpecs] Suspension, edge neighbours, hinges and capsule stability PASS');
}
