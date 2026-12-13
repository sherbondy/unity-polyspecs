// Private loopback test. Replies are made only after a native material
// on the expected renderer contains the new uniforms and decoded texture.
let finishStep=0;
function polyExtension(topic,payload,post){
    if(topic!=='finish.check')return;
    const [step,id]=payload.split(" ").map(Number);
    const obj=global.PolySpecs.object(id);
    if(!obj||isNull(obj))return;
    if(step>=8){
        if(!obj.getChildrenCount())return;
        const surface=obj.getChild(0).getComponent("Component.RenderMeshVisual");
        if(!surface||!surface.mainMaterial||!surface.mesh)return;
        const width=surface.mainMaterial.mainPass.baseTex?.getWidth();
        const count=surface.mesh.getIndexBuffer().length;
        const expected=[15,0,180,48,6,6][step-8];
        const size=[8,8,12,12,8,16][step-8];
        if((surface.enabled?count:0)!==expected||width!==size){
            post("finish.progress",[step,count,width,+surface.enabled].join(" "));return;
        }
        accept(step,post);return;
    }
    const visual=obj.getComponent("Component.RenderMeshVisual");
    if(!visual||!visual.mainMaterial)return;
    const p=visual.mainMaterial.mainPass;
    const eq=(a,b)=>Math.abs(a-b)<.001;
    if(step>=6){
        if(!p.fadeOrigin||!p.fadeAxis||!p.grain||!p.digit0||!p.digit1||!p.edgeOptions)return;
        const values=[p.fadeOrigin.x,p.fadeOrigin.w,p.fadeAxis.y,p.fadeAxis.w,p.grain.x,p.grain.y,p.edgeOptions.x,p.digit0.x,p.digit1.y];
        const expected=step===6?[-.07,.141,2.3,.077,177,.31,4.15,.86,.73]:[0,.12,4,0,5000,.5,3,.14,.76];
        if(!values.every((x,i)=>eq(x,expected[i]))){post("finish.progress",step+" "+values.join(" "));return}
        accept(step,post);
        return;
    }
    if(!p.finish||!p.response||!p.power0)return;
    const x=p.response.x,y=p.finish.y,a=p.power0.x,d=p.power0.w;
    const w=step===5?0:(p.normalTex?.getWidth()||0);
    let passed=false;
    if(step===1)passed=eq(x,.37)&&eq(y,.82)&&eq(a,.7)&&eq(d,0)&&w===8;
    if(step===2)passed=eq(x,1)&&eq(y,.17)&&eq(a,2)&&eq(d,.04)&&eq(p.finish.z,.72)&&eq(p.glow.z,.21404)&&p.cone0.w<0;
    if(step===3)passed=eq(x,.37)&&eq(y,.45)&&eq(a,2)&&eq(d,.0625)&&eq(p.baseColor.x,.84)&&p.cone0.w===1;
    if(step===4)passed=w===12&&eq(x,.37)&&eq(y,.45);
    if(step===5)passed=eq(x,0)&&eq(y,.45)&&eq(p.glow.z,.22);
    if(!passed){post("finish.progress",[step,x,y,a,d,w,p.finish.z,p.glow.z,p.baseColor.x].join(" "));return}
    accept(step,post);
}
function accept(step,post){
    if(step!==finishStep){
        finishStep=step;
        print('[PolySpecs] Live lit step '+step+' PASS');
        if(step===13)print('[PolySpecs] Live material, graphic, indexed override, light and asset replacement PASS');
    }
    post('finish.ack',String(step));
}
