// Read back actual MeshBuilder positions, including the GPU-skinned
// renderer's pre-skin vertex buffer, on two independently weighted meshes.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let last=0,checks=0,error=0,done=false;
    return s=>{
        if(done||!global.PolySpecs)return;
        const probe=s.find("Morphs").scripts[0];
        if(probe.frame<3||last===probe.frame)return;
        last=probe.frame;
        for(const shape of [probe.pad,probe.skinned,probe.driven]){
            const n=shape.$node;
            const obj=global.PolySpecs.object(n.id);
            const w=n.morph.weights[0],side=n.morph.weights[1]*.01;
            const t=w<=40?w/40:(w-40)/60;
            const mix=(a,b)=>w<=40?a*t:a+(b-a)*t;
            const points=[[-.2-.1*side,-.2,0],[-.2,.2,0],
                [mix(-.02,.01),-.2+mix(.05,.1),-mix(.02,-.12)],
                [mix(0,.04),.2+mix(.12,.35),-mix(.03,-.15)],
                [.2+.12*side,-.2-.06*side,.1*side],[.2,.2,0]];
            let other;
            for(let i=0;i<obj.getChildrenCount();i++)if(obj.getChild(i).name==="Submesh 1")other=obj.getChild(i);
            for(const [part,surface] of [obj,other].entries()){
                const visual=surface.getComponent('Component.RenderMeshVisual');
                const positions=visual.mesh.getVertexDataForAttribute("position");
                const indices=visual.mesh.getIndexBuffer(),order=[0,1,2,2,1,3];
                if(indices.length!==order.length)throw Error("FAIL index count "+indices.length);
                for(let i=0;i<indices.length;i++){
                    const want=points[part*2+order[i]];
                    for(let axis=0;axis<3;axis++){
                        const actual=positions[3*indices[i]+axis];
                        const diff=Math.abs(actual-want[axis]);
                        if(!(diff<.00004))throw Error("FAIL blend "+n.name+" "+w+" part "+part+" corner "+i+" got "+actual+" expected "+want[axis]);
                        checks++;error=Math.max(diff,error);
                    }
                }
            }
        }
        if(last>=51){
            if(!probe.catalog||probe.reported!==82||checks!==5292)throw Error("FAIL morph weights");
            done=true;
            print("[PolySpecs] Blend shapes "+checks+" mesh reads, max "+(error*1000).toFixed(4)+" mm PASS");
        }
    };
})();
