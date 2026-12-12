// Synthetic input for a private Simulator conformance Lens.
function polyExtension(topic,payload){
    if(topic!=='check.hands')return;
    if(payload!=='frame'){print('[PolySpecs] XR hand shapes, orientation and skeleton '+payload);return}
    const joints=[];
    for(let i=0;i<26;i++){
        const digit=Math.floor((i-1)/5);
        joints.push(i<2?0:digit*.018,0,(i<2?i:1+(i-1)%5)*.025,0,0,0,1);
    }
    global.PolySpecs.submit({slot:2,mode:1,x:.5,y:.5,held:false,strength:0,mask:67108863,joints,
        point:[.018,0,.125],rotation:[0,0,0,1],ray:[0,0,-.7,0,0,1]});
}
