function polyExtension(topic,payload){
    if(topic!=='slide.result')return;
    if(payload!=='10')throw Error('Slide checks '+payload+'/10');
    print('[PolySpecs] 2D casts, distance, filters and sliding PASS');
}
