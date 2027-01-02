// Native sprite views are borrowed and read-only. Source data stays in
// Unity units and handedness, separate from the mesh uploaded to Lens.
// A clone can share immutable streams until either sprite replaces one.
function polySpriteStreams(M,S){
    const handles=new WeakMap(),rendererValues=new WeakMap();
    const f=Math.fround,copy=M.copy,BONE='BoneWeight';
    const types=['Vector3','Vector3','Vector4','Color32',...Array(8).fill('Vector2'),BONE];
    const sizes=[12,12,16,4,...Array(8).fill(8),32];
    function fail(message,type='System.InvalidOperationException'){throw S.exception(message,type)}
    function zero(type){
        const item={$struct:true,$type:type};
        if(type===BONE){
            for(let j=0;j<4;j++)item['weight'+j]=item['boneIndex'+j]=0;
            return item;
        }
        return {...item,name:null,guid:null,position:M.v(),rotation:M.q(0,0,0,0),
            length:0,parentId:0,color:M.color(0,0,0,0)};
    }
    function weight(row){
        const w=zero(BONE);
        for(let j=0;j<4;j++){
            w['weight'+j]=f(row[j]);
            w['boneIndex'+j]=row[j+4]|0;
        }
        return w;
    }
    function unpack(k,row){
        if(k===12)return weight(row);
        if(k===3)return M.color(...row);
        if(k===2)return M.q(...row.map(f));
        return k<2?M.v(...row.map(f)):M.v2(...row.map(f));
    }
    function open(s){
        if(!s||s.$dead)fail('A live sprite is required','System.ArgumentNullException');
        if(handles.has(s))return handles.get(s);
        const raw=s.streams,channels={},data={channels,views:{},poses:[],bones:[],automatic:!raw,pending:!raw};
        if(raw){
            for(const key of Object.keys(raw.channels))channels[key]=raw.channels[key].map(row=>unpack(+key,row));
            data.indices=raw.indices;
            data.poses=raw.poses.map(row=>S.values.decode('Matrix4x4',row));
            data.bones=raw.bones.map(bone=>({...zero('U2D.SpriteBone'),...bone,position:M.v(...bone.position.map(f)),
                rotation:M.q(...bone.rotation.map(f)),length:f(bone.length),color:M.color(...bone.color)}));
        }else{
            const {vertices,indices}=S.spriteAssets.geometry(s);
            data.indices=indices;
            channels[0]=[];channels[4]=[];
            for(let i=0;i<vertices.length;i+=8){
                channels[0].push(M.v(vertices[i],vertices[i+1],-vertices[i+2]||0));
                channels[4].push(M.v2(vertices[i+6],vertices[i+7]));
            }
        }
        handles.set(s,data);
        return data;
    }
    function invalidate(data){
        for(const value of Object.values(data.views)){
            value.block.live=false;
            value.block.data=null;
        }
        data.views={};
    }
    function release(s){
        const d=handles.get(s);
        if(d)invalidate(d);
        handles.delete(s);
    }
    function clone(s,next){
        const d=handles.get(s);
        if(d)handles.set(next,{...d,channels:{...d.channels},views:{}});
    }
    function stride(channels,key){
        let n=0;
        for(const k of Object.keys(channels))if((k<3)===(key<3))n+=sizes[k];
        return n;
    }
    function view(data,key){
        if(key===4&&data.pending){
            // Unity builds the initial UV stream lazily. A saved position
            // slice is invalid once the first UV read has materialized it.
            invalidate(data);data.pending=false;
        }
        let result=data.views[key];
        if(!result){
            const slice=typeof key==='number';
            const array=slice?data.channels[key]:data[key];
            if(!array)fail('Check HasVertexAttribute before reading this sprite channel');
            result=S.buffers.borrow(array,slice?stride(data.channels,key):key==='poses'?64:2);
            if(slice)result.$type='Unity.Collections.NativeSlice`1';
            result.readOnly=result.block.spriteStream=true;
            data.views[key]=result;
        }
        return {...result};
    }
    function read(s,key){
        const d=open(s);
        if(key==='indices')return Array.from(d.indices);
        if(key===4&&d.pending)view(d,4);
        return d.channels[key].map(p=>M.v2(p.x,p.y));
    }
    function uv(s,d){
        const tex=S.visual.texture(s.texture);
        if(tex?.$dead||!tex&&(!s.geometrySprite||s.texture))fail('A sprite texture is required','UnityException');
        const [rx,ry,rw,rh]=s.rect,w=tex?.sourceWidth??tex?.width??(rw||1),h=tex?.sourceHeight??tex?.height??(rh||1);
        d.channels[4]=d.channels[0].map(p=>!tex?M.v2():M.v2(f((f(p.x*s.ppu)+s.pivot[0]+rx)/w),
            f((f(p.y*s.ppu)+s.pivot[1]+ry)/h)));
        d.pending=true;
    }
    function skin(d){
        const all=d.channels[12],count=d.poses.length;
        if(!all||!count||count>255)return null;
        // A partially assembled rig remains drawable in its bind pose.
        // Never upload an out-of-range index, even at zero weight.
        const bones=[],weights=[],collapsed=[];
        for(let i=0;i<all.length;i++){
            const w=all[i];
            let total=0;
            for(let j=0;j<4;j++){
                const a=w['weight'+j],b=w['boneIndex'+j];
                if(a<0||a>0&&(!Number.isInteger(b)||b<0||b>=count))return null;
                bones.push(a?b:0);weights.push(a);total+=a;
            }
            if(total===0){
                if(count===255)return null;
                bones[4*i]=count;weights[4*i]=1;collapsed.push(i);
            }else for(let j=4*i;j<4*i+4;j++)weights[j]/=total;
        }
        const inverse=d.poses.map(p=>{
            const m=[];
            for(let j=0;j<4;j++)for(let i=0;i<4;i++)
                m.push(p['m'+i+j]*((i===2)!==(j===2)?-1:1));
            return m;
        });
        if(collapsed.length)inverse.push([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
        return {bones,weights,inverse,collapsed};
    }
    function publish(s,d){
        const c=d.channels,count=c[0].length,ids=d.indices,[,,w,h]=s.rect;
        const valid=count>=3&&ids.length>0&&ids.length%3===0&&ids.every(i=>i>=0&&i<count);
        // SetVertexCount can change the range before SetIndices. Keep the
        // exact index buffer readable, but never draw dangling triangles.
        if(!valid){
            s.incomplete=true;
            S.spriteAssets.users(s,false);
            return;
        }
        delete s.incomplete;
        const vertices=[],quad=[],runtime={vertices,indices:ids};
        if(c[3])runtime.color32=[];
        if(c[2])runtime.tangent=[];
        for(let i=0;i<count;i++){
            const p=c[0][i],n=c[1]?.[i],u=c[4][i],t=c[2]?.[i],color=c[3]?.[i];
            vertices.push(p.x,p.y,-p.z,n?.x??0,n?.y??0,n?-n.z:1,u.x,u.y);
            quad.push(w?f((p.x*s.ppu+s.pivot[0])/w-.5):0,h?f((p.y*s.ppu+s.pivot[1])/h-.5):0,
                0,0,0,1,u.x,u.y);
            if(t)runtime.tangent.push(t.x,t.y,-t.z,-t.w);
            if(color)runtime.color32.push(color.r,color.g,color.b,color.a);
        }
        S.spriteAssets.install(s,runtime,quad);
        const rig=skin(d);
        if(rig){
            runtime.skin=rig;
            s.joints=d.poses.length;
            if(rig.collapsed.length)s.originJoint=true;
            if(d.bones.length===s.joints)s.boneNames=d.bones.map(b=>b.name||'');
        }
        S.spriteAssets.users(s,false);
    }
    function validate(rows,id){
        for(const row of rows){
            if(id===12){
                for(let j=0;j<4;j++)if(!Number.isFinite(row['weight'+j]))fail('Invalid bone weight');
            }else if(id==='poses'){
                for(let j=0;j<4;j++)for(let i=0;i<4;i++)
                    if(!(Math.abs(row['m'+i+j])<=1e8))fail('Invalid bind pose');
            }else if(!M.ar(row).every(Number.isFinite))fail('Non-finite sprite vertex attribute');
        }
    }
    function set(s,d,key,input){
        const B=S.buffers;
        if(!input)fail('A source buffer is required','System.ArgumentNullException');
        const n=B.count(input);
        if(typeof key==='number'&&n!==d.channels[0].length)fail('Source length does not match sprite vertex count');
        const rows=B.toArray(input);
        if(key==='indices'){
            if(rows.length%3||rows.some(i=>!Number.isInteger(i)||i<0||i>=d.channels[0].length))
                fail('Sprite triangle index out of range','System.ArgumentException');
        }else validate(rows,key);
        invalidate(d);
        if(typeof key==='number'){
            d.channels[key]=rows;
            if(key===4)d.automatic=d.pending=false;
            if(key===0&&d.automatic)uv(s,d);
            if(key>=5&&key<12)return;
        }else d[key]=rows;
        publish(s,d);
    }
    function resize(s,d,n){
        if(!Number.isInteger(n)||n<0||n>65535)fail('Invalid sprite vertex count','System.ArgumentOutOfRangeException');
        invalidate(d);
        for(const key of Object.keys(d.channels)){
            const v=+key===3?M.color(255,255,255,255):S.zero(types[key]);
            d.channels[key]=new Array(n).fill(v);
        }
        if(d.automatic)uv(s,d);
        S.spriteBlend?.geometryChanged(s,n);
        publish(s,d);
    }
    function property(name,x,args){
        const key=name.slice(4);
        if(name.startsWith('get_'))return copy(x[key]);
        if(name.startsWith('set_')){x[key]=copy(args[0]);return}
        const a=x??args[0],b=x?args[0]:args[1];
        if(name==='GetHashCode'){
            const h=M.floatHash;
            return a.boneIndex0^(a.boneIndex1<<2)^(a.boneIndex2>>2)^(a.boneIndex3>>1)^
                (h(a.weight0)<<5)^(h(a.weight1)<<4)^(h(a.weight2)>>4)^(h(a.weight3)>>3);
        }
        let eq=!!a&&b?.$type===BONE,norm=0;
        for(let i=0;i<4&&eq;i++){
            eq=a['boneIndex'+i]===b['boneIndex'+i];
            const u=a['weight'+i],v=b['weight'+i];
            if(name==='Equals')eq=eq&&(u===v||Number.isNaN(u)&&Number.isNaN(v));
            else norm=f(norm+f(f(u-v)**2));
        }
        if(name!=='Equals')eq=eq&&norm<1e-10;
        return +(name==='op_Inequality'?!eq:eq);
    }
    function call(type,name,x,args,generic){
        if(type===BONE||type==='U2D.SpriteBone')return property(name,x,args);
        const [s,k,src]=args;
        if(type==='U2D.SpriteRendererDataAccessExtensions'){
            if(!s?.$node)fail('A SpriteRenderer is required','System.ArgumentNullException');
            switch(name){
                case 'GetShaderUserValue':return rendererValues.get(s)??0;
                case 'SetShaderUserValue':rendererValues.set(s,k>>>0);return;
                case 'DeactivateDeformableBuffer':s.$node.skin=null;return;
                default:fail('Unknown sprite renderer operation '+name);
            }
        }
        const d=open(s);
        switch(name){
            case 'HasVertexAttribute':return +!!d.channels[k===13?12:k];
            case 'GetVertexCount':return d.channels[0].length;
            case 'SetVertexCount':return resize(s,d,k);
            case 'GetVertexAttribute':case 'SetVertexAttribute':
                if(!types[k]||types[k]!==generic)fail('Sprite channel '+k+' does not accept '+generic);
                return name==='GetVertexAttribute'?view(d,k):set(s,d,k,src);
            case 'GetIndices':return view(d,'indices');
            case 'SetIndices':return set(s,d,'indices',k);
            case 'GetBindPoses':return view(d,'poses');
            case 'SetBindPoses':return set(s,d,'poses',k);
            case 'GetBones':return d.bones.map(copy);
            case 'SetBones':
                if(!k)fail('Sprite bones are required','System.ArgumentNullException');
                d.bones=k.map(b=>({...copy(b),name:b.name??'',guid:b.guid??''}));
                if(s.joints)publish(s,d);
                return;
            default:fail('Unknown sprite data operation '+name);
        }
    }
    return {call,read,zero,release,clone};
}
