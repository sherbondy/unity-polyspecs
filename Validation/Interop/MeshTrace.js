function polyExtension(topic,payload){
    if(topic!=='mesh.ready'&&topic!=='mesh.frames')return;
    if(payload!=='14')throw Error('Procedural geometry '+topic+' '+payload+'/14');
    if(topic==='mesh.frames')print('[PolySpecs] Mutable meshes and custom colliders PASS');
}
