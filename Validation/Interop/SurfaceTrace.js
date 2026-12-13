function polyExtension(topic,payload){
    if(topic!=='mesh.result')return;
    if(payload!=='12')throw Error('Surface checks '+payload+'/12');
    print('[PolySpecs] Mesh ray, UV, capsule and contact PASS');
}
