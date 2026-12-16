// Sample the original scene with no scene-side driver or package-specific hooks.
// Only path digests and numeric transforms leave the simulator log.
// Additive Unity tests have a shared application clock. Replay that input
// so absolute Time.time expressions sample the same moment in both runs.
// The surface digest is only for differential validation. Hash quantized
// mesh-local positions and UV0, exact Color32 bytes and every index in draw
// order. A hidden or missing glyph can change any one of the four streams.
function surfaceFingerprint(mesh){
    const vertices=mesh.vertices||[],uv=mesh.uv||[],colors=mesh.colors||[];
    const values=new Int32Array(8);
    for(let i=0;i<8;i++)values[i]=(i&1)?0x27d4eb2f:0x811c9dc5;
    function add(k,x){
        if(!Number.isFinite(x))throw Error('Invalid mesh attribute');
        values[k]=Math.imul(values[k]^x,16777619);
        values[k+1]=Math.imul(values[k+1]+x,0x85ebca77);
    }
    const byte=x=>Math.round(Math.max(0,Math.min(1,x))*255);
    for(let j=0;j<vertices.length;j++){
        const v=vertices[j],pair=uv[j],c=colors[j];
        add(0,Math.round(v.x*1024));add(0,Math.round(v.y*1024));add(0,Math.round(v.z*1024));
        add(2,Math.round((pair?pair.x:0)*65536));add(2,Math.round((pair?pair.y:0)*65536));
        add(4,c?(byte(c.r)|(byte(c.g)<<8)|(byte(c.b)<<16)|(byte(c.a)<<24)):-1);
    }
    let indices=0;
    for(const part of mesh.parts||[]){
        for(const value of part.indices){
            const i=value+(part.base||0);
            if(!Number.isInteger(i)||i<0||i>=vertices.length)throw Error('Bad mesh index');
            add(6,i);indices++;
        }
    }
    const sig=k=>(values[k]>>>0).toString(16)+'-'+(values[k+1]>>>0).toString(16);
    return {vertices:vertices.length,indices,position:sig(0),uv:sig(2),color:sig(4),topology:sig(6)};
}
// A static MeshFilter can render from a compressed draw buffer without
// ever asking for a writable Mesh. Decode the buffers actually submitted
// by the player. Material UV transforms belong to the shader, not UV0.
function submittedWorld(s,n){
    if(n.drawMesh)return n.drawMesh.mesh;
    if(n.kind!=='MeshRenderer'||!n.parts||!s.adapter.shadowMesh)return;
    const m={vertices:[],uv:[],colors:[],parts:[],vertexCount:0};
    for(const part of n.parts){
        if(!part.mesh)continue;
        const data=s.adapter.shadowMesh(part.mesh);
        const raw=data.vertices;
        m.parts.push({base:m.vertexCount,indices:data.indices});
        for(let i=0;i<raw.length;i+=8){
            m.vertices.push({x:raw[i],y:raw[i+1],z:-raw[i+2]});
            m.uv.push({x:raw[i+6],y:raw[i+7]});
            m.vertexCount++;
        }
    }
    return m;
}
function submittedCanvas(s,n){
    if(!n.components.CanvasRenderer||!s.canvasUpdates)return null;
    return s.call('CanvasRenderer','GetMesh',n.components.CanvasRenderer,[]);
}
// Unity enumerates the scene roots, then each Transform's children in
// sibling order. Creation order differs after SetSiblingIndex, parenting
// and instantiation. The order disambiguates otherwise identical paths.
function activeHierarchy(s){
    const seen=new Set(),ordered=[],pending=[];
    for(let i=s.nodes.length-1;i>=0;i--)if(!s.nodes[i].parent)pending.push(s.nodes[i]);
    while(pending.length){
        const n=pending.pop();
        if(n.dead||!s.active(n))continue;
        if(seen.has(n))throw Error('Duplicate active transform');
        seen.add(n);ordered.push(n);
        const children=s.childNodes(n);
        for(let i=children.length-1;i>=0;i--){
            if(children[i].parent!==n.id)throw Error('Stale hierarchy link');
            pending.push(children[i]);
        }
    }
    for(const n of s.nodes)if(!n.dead&&s.active(n)&&!seen.has(n))throw Error('Unreachable active transform');
    return ordered;
}
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const geometry=false/*MeshStreams*/;
    const epoch=0/*UnityClock*/;
    const wall=[]/*UnityWall*/;
    let frame=0;
    return function(s){
        if(frame===0){
            if(wall.length)s.time.realtimeSinceStartup=wall[0];
            s.time.loadedAt=s.time.time=s.time.unscaledTime=epoch;
            s.time.fixedTime=s.time.fixedUnscaledTime=0/*UnityFixed*/;
            s.time.captureDeltaTime=1/60;
            if(s.doc.sceneRandom)s.call('Random','InitState',null,[123456789]);
        }
        const step=frame++;
        if(wall.length&&step>0&&step<=wall.length&&Math.abs(s.time.realtimeSinceStartup-wall[step-1])>1e-7)
            throw Error('Wall clock diverged at '+step);
        // Replay frame input. No draw, mesh, transform or control data
        // from the reference is available to the client.
        const next=step<wall.length?{frameDelta:step?wall[step]-wall[step-1]:0}:undefined;
        if(step!==1&&(!step||step>60||step%15!==0))return next;
        const rows=[],seen=Object.create(null);
        let running=0,drawing=0,ambiguous=0,presentation=0;
        for(const n of activeHierarchy(s)){
            if(n.generated){presentation++;continue}
            let path=n.name,ancestor=s.map[n.parent];
            while(ancestor){path=ancestor.name+'/'+path;ancestor=s.map[ancestor.parent]}
            const count=seen[path]||0;
            seen[path]=count+1;
            if(count){ambiguous++;path+='\0'+count}
            let id=2166136261;
            for(let i=0;i<path.length;i++)id=Math.imul(id^path.charCodeAt(i),16777619)>>>0;
            const {p,q,s:scale}=s.unityWorld(n);
            const pose=[p.x,p.y,p.z,q.x,q.y,q.z,q.w,scale.x,scale.y,scale.z];
            if(!pose.every(Number.isFinite))throw Error('Non-finite world transform');
            running+=n.scripts.filter(x=>x.$running).length;
            if((n.kind==='TextMesh'||n.kind?.endsWith('Renderer'))&&n.visible!==false)drawing++;
            rows.push([id,...pose]);
            if(geometry){
                function emit(kind,mesh){
                    if(!mesh||!mesh.vertexCount)return;
                    const payload=surfaceFingerprint(mesh);
                    if(payload.vertices!==mesh.vertexCount)throw Error('Truncated submitted mesh');
                    print('[PolySpecs] Surface data '+step+' '+id+' '+kind+' '+JSON.stringify(payload));
                }
                if(n.visible!==false)emit('world',submittedWorld(s,n));
                emit('canvas',submittedCanvas(s,n));
            }
        }
        if(geometry)print('[PolySpecs] Surface checkpoint '+step);
        const raw=new Uint8Array(44*rows.length),view=new DataView(raw.buffer);
        for(let i=0;i<rows.length;i++){
            view.setUint32(i*44,rows[i][0],true);
            for(let j=1;j<11;j++)view.setFloat32(i*44+4*j,rows[i][j],true);
        }
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Pose data '+step+' '+i+' '+Base64.encode(raw.slice(i,i+384)));
        if(step!==60)return next;
        if(wall.length)print('[PolySpecs] Clock '+wall.length+' wall samples replayed');
        if(!rows.length||!running)throw Error('No running scene');
        // Sample the same endpoint as the final pose and mesh comparison.
        // Only slot occupancy is exported. No argument or library names.
        s.apiUsage.emit(line=>print('[PolySpecs] '+line));
        print('[PolySpecs] Project '+rows.length+' active, '+running+' scripts, '+drawing+' renderers, '+ambiguous+' duplicate paths, '+presentation+' generated, '+(s.time.time-epoch).toFixed(4)+'s sampled');
    };
})();
