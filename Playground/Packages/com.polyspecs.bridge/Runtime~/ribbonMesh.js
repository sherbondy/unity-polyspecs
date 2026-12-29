// Bake the same strip that the Lens host consumes, with Unity's front-face
// winding. World strips return world vertices. For local strips useTransform
// applies rotation and scale without adding the renderer translation.
function polyRibbonMesh(M,S){
    const {v,v2,add,mul,rotate,color,unit}=M;
    return function bake(n,args){
        const [mesh]=args;
        if(!mesh||mesh.$type!=='Mesh')throw S.exception('Expected a writable mesh','System.ArgumentNullException');
        const supplied=args.length===3;
        const cam=(supplied?args[1]:S.cameras.main())?.$node;
        const transform=!!args[supplied?2:1],l=n.line,w=S.world(n);
        if(!cam&&!l.localZ)throw S.exception('Expected a camera to orient the strip','System.ArgumentNullException');
        S.meshes.call('Mesh','Clear',mesh,[]);
        const pose=cam&&!l.localZ?S.cameras.motion(cam):null;
        const back=pose?rotate(pose.q,v(0,0,-1)):v(0,0,-1);
        const eye=pose?M.sub(pose.p,M.scale(back,cam.projection.near)):null;
        const data=S.lines.geometry(n,back,null,w,true,eye);
        if(!data)return;
        const pos=p=>l.world||transform?add(l.world?w.p:v(),rotate(w.q,mul(p,w.s))):p;
        const raw=data.vertices,indices=data.indices;
        const inverse=M.inv(w.q),localBack=M.div(rotate(inverse,back),w.s);
        for(let i=0;i<raw.length;i+=12){
            mesh.vertices.push(pos(v(raw[i],raw[i+1],-raw[i+2])));
            if(l.lighting){
                const normal=v(raw[i+3],raw[i+4],-raw[i+5]);
                if(l.localZ)mesh.normals.push(l.world||transform?unit(rotate(w.q,M.div(normal,w.s))):normal);
                else mesh.normals.push({...((l.world||transform)?back:localBack)});
            }
            mesh.uv.push(v2(raw[i+6],raw[i+7]));
            mesh.colors.push(color(raw[i+8],raw[i+9],raw[i+10],raw[i+11]));
        }
        mesh.vertexCount=mesh.vertices.length;
        for(let i=0;i<indices.length;i+=3)mesh.parts[0].indices.push(indices[i],indices[i+2],indices[i+1]);
        if(data.tangents){
            for(const tangent of data.tangents){
                const t=l.localZ?(transform||l.world?rotate(w.q,tangent):tangent):
                    l.world||transform?tangent:M.div(rotate(inverse,tangent),w.s);
                mesh.tangents.push(M.q(t.x,t.y,t.z,1));
            }
        }
        S.meshes.measure(mesh);S.meshes.dirty(mesh,true);
    };
}
