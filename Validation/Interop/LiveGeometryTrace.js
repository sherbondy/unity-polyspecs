// Native geometry readback for the private development Lens.
let geometryStep=0;
function polyExtension(topic,payload,post,entries,native){
    if(topic!=='geometry.check'||!native)return;
    const [step,left,right]=payload.split(' ').map(Number);
    if(step<1||step>8)return;
    const x=[-.1,-.08,-.06,-.06,-.06,-.06,-.06,-.11][step-1];
    const original=step>=6?[1,0,1]:[1,0,0];
    // Unity 6000.2 Color.yellow converts to Color32(255,235,4,255).
    const override=step>=7?original:step>=4?[1,235/255,4/255]:step===3?[0,0,1]:[0,1,0];
    for(const id of [left,right]){
        const object=global.PolySpecs.object(id);
        if(!object||isNull(object))return;
        const part=object.getComponent('Component.RenderMeshVisual');
        if(!part||!part.enabled||!part.mesh)return;
        const p=part.mesh.getVertexDataForAttribute('position');
        const c=part.mesh.getVertexDataForAttribute('color');
        const indices=part.mesh.getIndexBuffer();
        const target=id===left?override:original;
        if(!p||!c||!indices||p.length!==4608*3||c.length!==4608*4||indices.length!==(step>=5?6:3)||
            Math.abs(p[0]-x)>.00001||!target.every((v,i)=>Math.abs(v-c[i])<.00001)){
            post('geometry.progress',[step,+(id===left),p?.length,c?.length,indices?.length,p?.[0],c?.[0],c?.[1],c?.[2]].join(' '));
            return;
        }
    }
    if(step!==geometryStep){
        geometryStep=step;
        print('[PolySpecs] Live geometry step '+step+' PASS');
        if(step===8)print('[PolySpecs] Live shared geometry and vertex stream PASS');
    }
    post('geometry.ack',String(step));
}
