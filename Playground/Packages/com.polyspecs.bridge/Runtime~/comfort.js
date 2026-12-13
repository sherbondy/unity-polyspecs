// XR Interaction Toolkit tunneling vignette. Use the most restrictive
// active locomotion provider. Effects are view-relative, independent of
// the XR Origin transform and the position of any in-world canvases.
function polyComfort(M,S){
    const controllers=new Set();
    let current=null;
    function attach(n,data){
        const c=n.vignette=S.attach(n,data.type);
        c.$enabled=data.enabled;
        controllers.add(c);
    }
    function hydrate(n,remap){
        n.vignette.inputs=S.decode(n.raw.vignette.inputs,remap);
        for(const input of n.vignette.inputs){input.amount=0;input.hold=0}
    }
    function dispose(n){controllers.delete(n.vignette)}
    function tick(){
        current=null;
        const dt=Math.max(0,S.time.deltaTime);
        let strongest=0;
        for(const c of controllers){
            const active=c.$enabled&&S.active(c.$node);
            for(const input of c.inputs){
                const p=input.provider;
                const moving=active&&p?.$enabled&&!p.$node.dead&&S.active(p.$node)&&
                    (p.locomotionState===2||p.motionFrame===S.time.frameCount);
                if(!active){input.amount=0;input.hold=0;input.lock=false;continue}
                if(moving||input.lock){
                    input.amount=input.inTime>0?M.clamp(input.amount+dt/input.inTime):1;
                    input.lock=input.lockIn&&input.amount<1;
                    input.hold=input.delay;
                }else{
                    const elapsed=Math.max(0,dt-input.hold);
                    input.hold=Math.max(0,input.hold-dt);
                    if(elapsed>0)input.amount=input.outTime>0?M.clamp(input.amount-elapsed/input.outTime):0;
                }
                const strength=(1-M.clamp(input.aperture))*input.amount;
                if(strength>strongest){strongest=strength;current=input}
            }
        }
    }
    return {attach,hydrate,dispose,tick,effect:()=>current};
}
// A single alpha-feathered annulus outside a clear central aperture.
// The optical display can attenuate virtual pixels, never ambient light.
function polyComfortVisual(camera,child,white){
    let obj=null,visual=null,builder=null,last=-1,source=null;
    const segments=64;
    function setup(){
        obj=child(camera.getSceneObject(),'PolySpecs • Motion vignette');
        visual=obj.createComponent('Component.RenderMeshVisual');
        const mat=script.vertex.clone(),pass=mat.mainPass;
        pass.baseTex=white;pass.baseColor=new vec4(1,1,1,1);
        pass.depthTest=false;pass.depthWrite=false;pass.blendMode=BlendMode.Normal;
        visual.mainMaterial=mat;visual.setRenderOrder(32000);
        builder=new MeshBuilder([{name:'position',components:3},{name:'normal',components:3},
            {name:'texture0',components:2},{name:'color',components:4}]);
        builder.topology=MeshTopology.Triangles;builder.indexType=MeshIndexType.UInt16;
    }
    function draw(input){
        if(!input){if(obj)obj.enabled=false;return}
        if(!obj)setup();
        obj.enabled=true;
        if(source===input&&last===input.amount)return;
        source=input;last=input.amount;
        const inv=camera.getTransform().getInvertedWorldTransform();
        const edge=inv.multiplyPoint(camera.screenSpaceToWorldSpace(new vec2(1,0),40));
        const width=Math.abs(edge.x),height=Math.abs(edge.y);
        const radius=Math.max(width,height);
        const outer=Math.hypot(width,height)+radius*.25;
        const inner=outer+(radius*input.aperture-outer)*last;
        const soft=Math.max(.001,Math.min(inner-.001,radius*input.feather*last));
        const data=[],indices=[];
        for(let j=0;j<3;j++){
            const r=j===0?Math.max(.001,inner-soft):j===1?inner:outer;
            for(let k=0;k<segments;k++){
                const a=k*2*Math.PI/segments,x=Math.cos(a),y=Math.sin(a);
                const base=input.color,t=(y+1)*.5;
                const channel=i=>base[i]+(input.blend[i]-base[i])*t;
                data.push(x*r,y*r+height*input.offset,edge.z,0,0,1,0,0,channel(0),channel(1),channel(2),j===0?0:channel(3));
                if(j<2&&!builder.getIndicesCount()){
                    const p=j*segments+k,q=j*segments+(k+1)%segments;
                    indices.push(p,p+segments,q,q,p+segments,q+segments);
                }
            }
        }
        if(builder.getVerticesCount())builder.eraseVertices(0,builder.getVerticesCount());
        builder.appendVerticesInterleaved(data);
        if(indices.length)builder.appendIndices(indices);
        builder.updateMesh();
        if(indices.length)visual.mesh=builder.getMesh();
    }
    function close(){if(obj&&!isNull(obj))obj.destroy()}
    return {draw,close};
}
