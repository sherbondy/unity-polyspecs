function polyExtension(topic,payload){
    if(topic!=='sweep.result')return;
    if(payload!=='12')throw Error('Sweep checks '+payload+'/12');
    print('[PolySpecs] Sphere, capsule, box and rigidbody sweeps PASS');
}
