// Reports the previous fixed tick's observations in the real Lens host.
function polyExtension(topic,payload,post,objects){
    if(topic==='checks.motion')print('[PolySpecs] XRI lift, planar gravity and spatial boundary '+payload);
}
