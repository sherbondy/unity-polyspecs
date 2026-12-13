function polyExtension(topic,payload) {
    if(topic!=='rigid.results')return;
    const [checks,landings,enters,exits]=payload.split(' ').map(Number);
    if(checks!==18||landings<2||enters!==1||exits!==1)throw Error('Rigid body checks '+payload);
    print('[PolySpecs] 18 rigid body, CCD and callback checks PASS');
}
