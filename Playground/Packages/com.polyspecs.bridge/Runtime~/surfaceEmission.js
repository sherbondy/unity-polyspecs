// Mesh, sprite and renderer emission. Keep topology on the emitter so a
// procedural mesh revision, submesh change or sprite swap invalidates it.
// The source stays in Unity metres until the final Lens renderer upload.
function polySurfaceEmission(M,S,rand,times){
    const {v,v2,color,sub,add,scale,len,unit,cross,clamp,composeMatrix,transformColumn}=M;
    const point=(matrix,p)=>add(transformColumn(matrix,p),matrix[3]);
    const geometry=new Map();
    const bindings={meshRenderer:'MeshRenderer',skinnedMeshRenderer:'SkinnedMeshRenderer',spriteRenderer:'SpriteRenderer'};
    const source=s=>s.type==='Mesh'||s.type==='Sprite'||s.type.endsWith('Renderer');
    function hydrate(n,remap){
        const shape=n.fx.cfg.shape;
        if(shape&&remap)for(const key in bindings)if(shape[key])shape[key]=remap[shape[key]]||shape[key];
    }
    function field(s,k,read,a){
        if(bindings[k]){
            if(read){
                const node=S.map[s[k]];
                return node&&!node.dead?S.component(node,bindings[k]):null;
            }
            s[k]=a?.$node?.id||0;return;
        }
        if(k==='mesh'||k==='sprite'||k==='texture'){
            if(read)return s[k]?.$dead?null:s[k]||null;
            s[k]=a;return;
        }
        if(k==='meshScale'){
            if(read)return s.scale[0];
            s.scale=[a,a,a];return;
        }
        if(read){
            const value=s[k]??0;
            return typeof value==='boolean'?+value:value;
        }
        if(k.startsWith('use')||k.endsWith('AffectsParticles')||k==='textureBilinearFiltering')s[k]=!!a;
        else if(k==='meshSpawnSpread'||k==='textureClipThreshold')s[k]=clamp(a);
        else s[k]=a;
    }
    function unpack(id){
        if(geometry.has(id))return geometry.get(id);
        const d=S.doc.meshes?.[id];
        if(!d)return;
        const b=d.runtime||polyDecode(d,S.adapter.bytes);
        const m={vertices:[],normals:[],uv:[],colors:[],parts:[{mode:b.mode??0,base:0,indices:b.indices}]};
        for(let i=0;i<b.vertices.length;i+=8){
            const w=b.vertices;
            m.vertices.push(v(w[i],w[i+1],-w[i+2]));
            m.normals.push(v(w[i+3],w[i+4],-w[i+5]));
            m.uv.push(v2(w[i+6],w[i+7]));
        }
        if(b.skin){
            const {bones,weights,inverse}=b.skin;
            // The packed inverse-bind columns use Lens handedness.
            const bind=inverse.map(data=>[0,1,2,3].map(i=>{
                const read=j=>(i===2)!==(j===2)?-data[i*4+j]:data[i*4+j];
                return v(read(0),read(1),read(2));
            }));
            m.rig={bones,weights,bind};
        }
        geometry.set(id,m);
        return m;
    }
    function fromRenderer(s){
        if(!s.type.endsWith('Renderer'))return;
        const key=s.type[0].toLowerCase()+s.type.slice(1);
        const n=S.map[s[key]];
        if(n&&!n.dead)return n;
    }
    function meshes(s,n){
        if(s.type==='Mesh')return s.mesh&&!s.mesh.$dead?[s.mesh]:[];
        if(s.type==='MeshRenderer'&&n&&(n.drawMesh||n.filterId!=null)){
            const mesh=n.drawMesh?n.drawMesh.mesh:S.meshes?.load(n.filterId);
            return mesh&&!mesh.$dead?[mesh]:[];
        }
        if(s.type==='Sprite'||s.type==='SpriteRenderer'){
            const sprite=s.type==='Sprite'?s.sprite:n?.sprite;
            return sprite&&!sprite.$dead?[unpack(sprite.mesh)].filter(Boolean):[];
        }
        return (n?.parts||[]).map(p=>unpack(p.mesh)).filter(Boolean);
    }
    function build(s,list){
        const type=s.meshShapeType||0;
        const entries=[],revisions=list.map(m=>m.revision),slot=s.useMeshMaterialIndex?s.meshMaterialIndex|0:-1;
        let total=0,group=0;
        function push(m,i,j,k,weight){
            if(weight>0){total+=weight;entries.push({m,i,j,k,end:total})}
        }
        for(const m of list){
            if(!type&&slot<0){
                for(let i=0;i<m.vertices.length;i++)push(m,i,i,i,1);
                continue;
            }
            for(const part of m.parts){
                if(slot!==-1&&slot!==group++)continue;
                const tri=part.mode===0&&!part.base?part.indices:S.meshes?.triangles(part)||[];
                if(!type){
                    for(const i of new Set(tri))push(m,i,i,i,1);
                    continue;
                }
                const edges=type===1?new Set():null;
                const e=(i,j)=>{
                    const key=Math.min(i,j)*m.vertices.length+Math.max(i,j);
                    if(!edges.has(key)){
                        edges.add(key);
                        push(m,i,j,j,len(sub(m.vertices[i],m.vertices[j])));
                    }
                };
                for(let t=0;t+2<tri.length;t+=3){
                    const i=tri[t],j=tri[t+1],k=tri[t+2],a=m.vertices[i],b=m.vertices[j],c=m.vertices[k];
                    if(!a||!b||!c)continue;
                    if(edges){e(i,j);e(j,k);e(k,i)}
                    else push(m,i,j,k,len(cross(sub(b,a),sub(c,a))));
                }
            }
        }
        return {entries,total,list,revisions,type,slot,cursor:0};
    }
    function prepare(f,s){
        const node=fromRenderer(s),list=meshes(s,node);
        let table=f.emitterTable;
        if(!table||table.type!==(s.meshShapeType||0)||table.slot!==(s.useMeshMaterialIndex?s.meshMaterialIndex|0:-1)||
            list.length!==table.list.length||list.some((m,i)=>m!==table.list[i]||m.revision!==table.revisions[i])){
            const before=table?.list[0]===list[0]?table?.cursor||0:0;
            f.emitterTable=table=build(s,list);table.cursor=before;
        }
        if(!table.total)return null;
        const basis=node?S.unityMatrix(f.n,true):null;
        const local=node&&composeMatrix(basis,S.unityMatrix(node));
        const palette=new Map();
        if(node?.skin)for(const m of list)if(m.rig){
            palette.set(m,m.rig.bind.map((mat,i)=>{
                const bone=S.map[node.skin.bones[i]];
                return bone?composeMatrix(basis,composeMatrix(S.unityMatrix(bone),mat)):local;
            }));
        }
        return {table,palette,local,node};
    }
    function vertex(m,i,frame){
        let p=m.vertices[i],d=m.normals[i]||v(0,0,1);
        if(frame.palette.has(m)){
            const matrices=frame.palette.get(m);
            let sum=v(),normal=v();
            for(let j=i*4;j<i*4+4;j++){
                const w=m.rig.weights[j];
                if(!(w>0))continue;
                const matrix=matrices[m.rig.bones[j]];
                sum=add(sum,scale(point(matrix,p),w));
                normal=add(normal,scale(transformColumn(matrix,d),w));
            }
            return [sum,unit(normal)];
        }
        if(frame.local){
            if(frame.node?.sprite){
                const x=frame.node.flipX?-1:1,y=frame.node.flipY?-1:1;
                p=v(p.x*x,p.y*y,p.z);
            }
            p=point(frame.local,p);d=unit(transformColumn(frame.local,d));
        }
        return [p,d];
    }
    function take(table,at){
        let lo=0,hi=table.entries.length-1;
        while(lo<hi){
            const mid=lo+hi>>1;
            if(at<table.entries[mid].end)hi=mid;
            else lo=mid+1;
        }
        return table.entries[lo];
    }
    function choose(f,s,frame){
        const {table}=frame;
        const mode=s.meshSpawnMode||0;
        let cursor;
        if(table.type===2||!mode)cursor=rand(f);
        else if(table.type===0){
            const count=table.entries.length,wrap=mode===1?count:2*count;
            const next=table.cursor++%wrap;
            cursor=(next<count?next:wrap-1-next)/count;
        }else{
            const turns=f.shapeTravel||0;
            cursor=turns-Math.floor(turns);
            if(mode!==1&&(Math.floor(turns)&1))cursor=1-cursor;
        }
        const spread=s.meshSpawnSpread;
        if(spread>0&&table.type!==2)cursor=Math.floor(cursor/spread+1e-6)*spread;
        const at=cursor*table.total;
        const {m,i,j,k,end}=take(table,at);
        let x=1,y=0,z=0;
        if(table.type===1){
            const length=len(sub(m.vertices[j],m.vertices[i]));
            x=clamp((end-at)/length);y=1-x;
        }else if(table.type===2){
            const t=Math.sqrt(rand(f));x=1-t;y=t*rand(f);z=t-y;
        }
        let [p,d]=vertex(m,i,frame);
        if(table.type){
            const [pb,db]=vertex(m,j,frame);
            p=add(scale(p,x),scale(pb,y));
            d=add(scale(d,x),scale(db,y));
            if(z){
                const [pc,dc]=vertex(m,k,frame);
                p=add(p,scale(pc,z));d=add(d,scale(dc,z));
            }
        }
        // Unity offsets along the interpolated normal before normalizing
        // the velocity and applying the shape's local transform.
        if(s.normalOffset)p=add(p,scale(d,s.normalOffset));
        const blend=(data,key)=>data[i][key]*x+data[j][key]*y+data[k][key]*z;
        const c=s.useMeshColors&&m.colors.length===m.vertices.length?
            color(blend(m.colors,'r'),blend(m.colors,'g'),blend(m.colors,'b'),blend(m.colors,'a')):null;
        const uv=m[s.textureUVChannel?'uv'+(s.textureUVChannel+1):'uv'];
        return [p,len(d)>1e-8?unit(d):v(0,0,1),c,uv?.length===m.vertices.length&&s.texture?
            v2(blend(uv,'x'),blend(uv,'y')):null];
    }
    function texture(s,p,uv,base){
        const t=s.texture;
        if(!t||t.$dead||!S.pixels?.readable(t))return base;
        const size=s.type==='Rectangle'||s.type?.startsWith('Box')?1:(s.radius||.5)*2;
        const u=uv?.x??p.x/size+.5,w=uv?.y??p.y/size+.5;
        const rgba=s.textureBilinearFiltering?S.pixels.call('GetPixelBilinear',t,[u,w]):
            S.pixels.call('GetPixel',t,[Math.floor(u*t.width),Math.floor(w*t.height)]);
        if(rgba['rgba'[s.textureClipChannel??3]]<(s.textureClipThreshold||0))return false;
        if(!s.textureColorAffectsParticles&&!s.textureAlphaAffectsParticles)return base;
        const tint=s.textureColorAffectsParticles?rgba:color();
        return times(base||color(),color(tint.r,tint.g,tint.b,s.textureAlphaAffectsParticles?rgba.a:1));
    }
    return {hydrate,source,field,prepare,choose,texture};
}
