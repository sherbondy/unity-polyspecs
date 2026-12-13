function polyExtension(topic,payload){
    if(topic!=='graphics.result')return;
    if(payload!=='14')throw Error('Graphic and tint checks '+payload+' expected 14');
    print('[PolySpecs] Padded Graphics, renderer tint and nested canvas alpha PASS');
}
