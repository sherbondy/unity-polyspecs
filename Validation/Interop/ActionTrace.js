// Local acceptance fixture for the action-events Lens. Simulate two valid hands,
// then drop only the right hand. The C# script reports the result on frame 14.
function polyExtension(topic,payload,post,objects){
    if(topic==='checks.result')print('[PolySpecs] XR Input Actions '+payload);
    if(topic!=='checks.input')return;
    if(payload!=='start'){
        global.PolySpecs.submit({slot:payload==='release'?2:1,cancel:true});return;
    }
    for(let slot=1;slot<=2;slot++){
        const x=slot===1?-.4:0,y=0,z=1,joints=[];
        for(let i=0;i<26;i++)joints.push(x,y,z-.11,0,0,0,1);
        for(let d=0;d<5;d++)for(let i=0;i<4;i++){
            const k=7*(5*d+i+2),bent=slot===2&&d>=3&&i>=2;
            joints[k+1]=y+(bent?.02:0);
            joints[k+2]=z+.02*(bent?-i:i-3);
        }
        global.PolySpecs.submit({slot,x:.5,y:.5,mode:1,held:slot===2,strength:+(slot===2),ray:[0,0,0,0,0,1],
            rotation:[0,0,0,1],point:[x,y,z],joints,mask:67108863,estimated:2});
    }
}
