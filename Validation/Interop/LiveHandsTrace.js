// Local Studio acceptance only. Unity sends the object IDs from the running
// scene. Every sample alternates across a large gap so that even a single
// display frame of delay is detectable on the following UpdateEvent.
let trace=null;
function polyExtension(topic,payload,receive,entries){
    if(topic!=='validation.hands')return;
    const ids=JSON.parse(payload);
    trace={receive,frame:0,ids,error:0};
}
script.createEvent('UpdateEvent').bind(()=>{
    const test=trace;
    if(!test||!global.PolySpecs)return;
    const x=n=>(n%2?-.41:.33)+n*.0003;
    const y=n=>-.34+n*.002;
    const object=k=>global.PolySpecs.object(test.ids[k]);
    try{
        const f=test.frame++;
        if(f>0&&f<=64){
            for(const key of ['beam','index','thumb']){
                const node=object(key),p=node.getTransform().getLocalPosition();
                if(!node.enabled||!object('art').enabled)throw Error('Hidden '+key+' at '+f);
                const offset=key==='index'?0:key==='beam'?.023:.046;
                const e=Math.hypot(p.x-x(f-1)-offset,p.y-y(f-1),p.z-.94);
                if(!Number.isFinite(e)||e>.00001)throw Error(key+' frame '+f+' mismatch '+e);
                test.error=Math.max(test.error,e);
            }
        }
        if(f<64){
            const joints=[];
            for(let k=0;k<26;k++)joints.push(x(f)+(k===5?.046:0),y(f),-.94,0,0,0,1);
            global.PolySpecs.submit({slot:2,x:.51,y:.47,id:0,mode:1,held:false,strength:0,mask:67108863,estimated:2,
                ray:[-.176,-.52,-2,0,0,1],rotation:[0,0,0,1],joints});
        }else if(f===64)global.PolySpecs.submit({slot:2,cancel:true});
        else if(f===72){
            if(object('art').enabled)throw Error('Stale pointer after cancellation');
            const result='PASS 64 local frames, both tips + ray, loss, worst error '+test.error;
            test.receive('validation.local',result);print('[PolySpecs] '+result);trace=null;
        }
    }catch(error){
        trace=null;test.receive('validation.local','FAIL '+String(error));print('[PolySpecs] FAIL '+error);
    }
});
