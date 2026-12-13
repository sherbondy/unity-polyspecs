function polyExtension(topic,payload){
    if(topic!=='input.test')return;
    const api=global.PolySpecs;
    if(payload==='down'){
        api.setController(1,{primaryButton:true});
        api.submit({slot:2,x:.5,y:.5,held:true,strength:.8,ray:[0,0,0,0,0,1]});
    }else if(payload==='up'){
        api.setController(1,null);
        api.submit({slot:2,x:.5,y:.5,held:false,strength:0,ray:[0,0,0,0,0,1]});
        polyExtension.released=true;
    }else if(payload==='end'&&polyExtension.released)print('[PolySpecs] Input pipeline PASS');
    else throw Error('Input pipeline failed at '+payload);
}
