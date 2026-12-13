function polyExtension(topic,payload){
    if(topic!=='cast.volume')return;
    const [matched,hits,distances,normals,faces]=payload.split(' ').map(Number);
    if(!(matched>=9200&&hits>4000&&distances>=hits*.995&&normals>=hits*.99&&faces>=hits*.99))
        throw Error('Cast volume checks '+payload);
    print('[PolySpecs] 9216 casts | '+matched+' results | '+hits+' hits | '+distances+' distances | '+normals+' normals | '+faces+' faces PASS');
}
