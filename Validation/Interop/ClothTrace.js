// A measurement-only Lens extension. No Unity reference samples are given
// to the Lens. Read back the buffers bound to each visible draw after upload.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false;
    const fps=50;
    return (s,submit,entries)=>{
        const clock={frameDelta:Math.fround(1/fps)};
        if(done||s.time.frameCount===0)return clock;
        if(s.time.frameCount!==++frame||s.exceptionCount!==0)throw Error('FAIL cloth clock');
        const raw=new Int16Array(143*6*6);
        let p=0;
        for(let i=0;i<6;i++){
            const n=s.find('Sheet '+i),entry=entries[n.id],draw=entry?.visuals[0];
            if(!n||!s.active(n)||n.scripts[0].step!==frame||!draw?.visual.enabled||entry.visuals.length!==1)
                throw Error('FAIL missing cloth draw '+i+' frame '+frame);
            const mesh=draw.visual.mesh;
            const triangles=mesh.getIndexBuffer();
            if(triangles.length!==720)throw Error('FAIL cloth topology '+triangles.length);
            // The reference renderer and its unscaled root share one frame.
            // The Unity mesh has one submesh with a stable vertex order.
            for(const attribute of ['position','normal']){
                const data=mesh.getVertexDataForAttribute(attribute);
                if(data.length!==429)throw Error('FAIL cloth '+attribute+' count '+data.length);
                for(let k=0;k<data.length;k++){
                    const value=Math.round(data[k]*(k%3===2?-32767:32767));
                    if(!(value>=-32767&&value<=32767))throw Error('FAIL cloth readback at '+frame+':'+i+':'+k);
                    raw[p++]=value;
                }
            }
        }
        const block=new Uint8Array(raw.buffer);
        for(let i=0;i<block.length;i+=384)
            print('[PolySpecs] Fabric '+frame+' '+i+' '+Base64.encode(block.slice(i,i+384)));
        if(frame===110){
            print('[PolySpecs] Cloth '+fps+' Hz, 110 frames, 6 visible meshes, 94380 positions and normals sampled');
            done=true;
        }
        return clock;
    };
})();
