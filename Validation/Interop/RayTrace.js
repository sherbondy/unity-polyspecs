function polyExtension(topic,payload){
    if(topic!=='ray.trace')return;
    if(payload==='start'){
        global.PolySpecs.submit({slot:2,x:.5,y:.5,held:false,ray:[.23,1.4,-.15,0,0,1]});
    }else if(payload==='curve')polyExtension.hit=true;
    else if(payload==='end'&&polyExtension.hit)print('[PolySpecs] XRI curves PASS');
    else throw Error('Failed XRI ray at '+payload);
}
