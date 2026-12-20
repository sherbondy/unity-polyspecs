// Post-process draws before texture batching. A UIMesh is copied by
// value. Its vertex channels and each DrawData entry remain shared.
function polyPanelMeshes(M,S,fail){
    const {copy,v,v2,q,color,clamp}=M;
    const api='UIElements.',slice='Unity.Collections.NativeSlice`1';
    const fields={uv1:32,uv2:64,uv3:128,normal:2,tangent:4},extras=Object.keys(fields);
    const all=['vertices','indices',...extras];
    const value=(kind,props={})=>Object.assign({$type:api+kind,$struct:true},props);
    const bytes={vertices:64,indices:2,normal:12};
    const missing=()=>({$type:slice,$struct:true,$buffer:true,start:0,size:0});
    const length=x=>x?.size||0;
    const fresh=key=>key==='vertices'?value('Vertex',{position:v(),uv:v2(),tint:color(0,0,0,0)}):
        key==='indices'?0:key==='normal'?v():q(0,0,0,0);
    const signature=e=>e.panel?.extra??e.panel?.document?.settings?.extraVertexChannels??0;
    function borrow(ctx,key,array){
        const view=S.buffers.borrow(array,bytes[key]||16);
        view.$type=slice;
        (ctx.transient||(ctx.transient=[])).push(view.block);
        return view;
    }
    function release(ctx){
        if(ctx.transient)for(const block of ctx.transient){
            block.live=false;block.data=null;
        }
        ctx.transient=null;ctx.entries=null;ctx.modifiers=null;
    }
    function channel(ctx,key,n){
        if(!n)return missing();
        ctx.bytes=(ctx.bytes||0)+n*(bytes[key]||16);
        if(ctx.bytes>16777216)fail('temporary geometry exceeds 16 MiB');
        return borrow(ctx,key,S.array(n,fresh(key)));
    }
    function allocate(ctx,mask,n,i){
        if(!Number.isInteger(n)||!Number.isInteger(i)||n<0||i<0||n>65535||i>1048575)
            fail('invalid temporary geometry size');
        const mesh=value('UIMesh',{vertices:channel(ctx,'vertices',n),indices:channel(ctx,'indices',i)});
        for(const k of extras)mesh[k]=mask&fields[k]?channel(ctx,k,n):missing();
        return mesh;
    }
    function valid(ctx,k,x,n){
        const count=length(x);
        if(!count)return true;
        if(!(ctx.mask&fields[k])||n!==count){
            S.adapter.log?.('UI Toolkit: '+k+' must be enabled on the panel and match the vertex count.');
            return false;
        }
        return true;
    }
    function replace(ctx,entry,mesh,channels){
        const n=length(mesh.vertices),i=length(mesh.indices);
        if(!n||!i||i%3){
            S.adapter.log?.('UI Toolkit: expected non-empty vertices and triangle indices.');
            return;
        }
        for(const k of extras)if(!valid(ctx,k,mesh[k],n))return;
        for(const k of channels)entry[k]=copy(mesh[k])||missing();
    }
    function access(ctx,entry,name,a){
        if(name.startsWith('get_'))return copy(entry[name.slice(4)]);
        if(name==='SetMesh')return replace(ctx,entry,S.get(a),all);
        const k=name[3].toLowerCase()+name.slice(4);
        if(name.startsWith('Set'))return replace(ctx,entry,{...entry,[k]:a},[k]);
        if(!length(entry[k])&&a){
            if(ctx.mask&fields[k])entry[k]=channel(ctx,k,length(entry.vertices));
            else S.adapter.log?.('UI Toolkit: '+k+' disabled by the panel.');
        }
        return copy(entry[k]||missing());
    }
    function interpolate(args,bary){
        const count=bary?3:2,items=args.slice(0,count).map(x=>S.get(x));
        const weights=bary?args.slice(3,6):[1-args[2],args[2]],out=args[bary?6:3];
        const vertex=copy(items[0]);
        for(const key of ['position','uv','tint','layoutUV','circle']){
            if(!vertex[key])continue;
            for(const component of Object.keys(vertex[key])){
                let sum=0;
                for(let i=0;i<count;i++)sum+=(items[i][key]?.[component]||0)*weights[i];
                vertex[key][component]=key==='tint'?(bary?Math.round(clamp(sum/255)*255):Math.trunc(sum)&255):Math.fround(sum);
            }
        }
        if(out)return S.write(out,vertex);
        return vertex;
    }
    function call(kind,name,x,args,set){
        const [a,b,c,d]=args;
        if(kind==='Vertex')return interpolate(args,name==='BarycentricInterpolate');
        if(kind==='UIMesh'){
            const k=name.slice(4);
            if(name.startsWith('get_'))return copy(x[k]||missing());
            set({...x,[k]:copy(a)});return;
        }
        const ctx=kind==='MeshGenerationContext'?x:x?.ctx;
        if(!ctx?.active)fail('expired panel geometry');
        if(name==='GetTempMeshAllocator')return S.write(a,value('TempMeshAllocator',{ctx}));
        if(name==='AllocateTempMesh'||name==='AllocateUIMesh'){
            if(c?.$ref){
                const m=allocate(ctx,0,a,b);
                S.write(c,m.vertices);S.write(d,m.indices);
            }else S.write(d,allocate(ctx,a,b,c));
            return;
        }
        if(kind==='MeshModificationContext'){
            if(name==='get_element')return ctx.element;
            if(name==='get_draws')return value('DrawDataEnumerable',{ctx});
            if(name==='AddMeshModificationJob'){
                // The job scheduler here executes each dependency inline.
                if(a?.$type!=='Unity.Jobs.JobHandle')fail('expected a job handle');
                return;
            }
        }
        if(kind==='DrawDataEnumerable')return value('DrawDataEnumerator',{ctx,index:-1});
        if(kind==='DrawDataEnumerator'){
            if(name==='MoveNext'){
                const i=x.index+1;
                set({...x,index:i});return +(i<ctx.entries.length);
            }
            const entry=ctx.entries[x.index];
            if(!entry)throw S.exception('Enumerator has no current draw','System.InvalidOperationException');
            return value('DrawData',{ctx,entry});
        }
        if(kind==='DrawData')return access(ctx,x.entry,name,a);
        fail('unexpected call '+kind+'.'+name);
    }
    let next=0;
    function register(e,name,args,dirty){
        const [fn,recursive,priority]=args;
        let cascade=false;
        if(name==='AddMeshModifier'){
            if(!fn)throw S.exception('callback','System.ArgumentNullException');
            (e.modifiers||(e.modifiers=[])).push({fn,recursive:!!recursive,priority:priority|0,id:++next});
            cascade=!!recursive;
        }else if(!e.modifiers?.length)return;
        else if(name==='RemoveMeshModifier'){
            if(!fn)return;
            const i=e.modifiers.findIndex(m=>S.delegateCall('op_Equality',null,[m.fn,fn]));
            if(i===-1)return;
            cascade=e.modifiers.splice(i,1)[0].recursive;
        }else{
            cascade=e.modifiers.some(m=>m.recursive);
            e.modifiers=null;
        }
        function flag(node){
            node.repaint=true;
            if(cascade)for(const child of node.children)flag(child);
        }
        flag(e);dirty(e);
    }
    function find(e){
        let found;
        for(let p=e;p;p=p.parent)if(p.modifiers)for(const m of p.modifiers){
            if(p===e||m.recursive)(found||(found=[])).push(m);
        }
        return found?.sort((a,b)=>a.priority-b.priority||a.id-b.id);
    }
    function fromBatch(ctx,b){
        const stride=b.stride||8,raw=b.vertices,vertices=[],t=b.ink||color();
        const byte=(i,c)=>Math.round(clamp((stride<12?1:raw[i])*c)*255);
        for(let i=0;i<raw.length;i+=stride){
            const position=v(raw[i]+ctx.w/2,ctx.h/2-raw[i+1],-raw[i+2]);
            const uv=v2(raw[i+6],raw[i+7]);
            const tint=color(byte(i+8,t.r),byte(i+9,t.g),byte(i+10,t.b),byte(i+11,t.a));
            vertices.push(value('Vertex',{position,uv,tint}));
        }
        return {vertices:borrow(ctx,'vertices',vertices),indices:borrow(ctx,'indices',b.indices.slice())};
    }
    function entry(ctx,b){
        const data=b.mesh||fromBatch(ctx,b);
        const item={$type:'$panelDraw',texture:S.visual.texture(b.texture)||null,userData:b.userData||0,
            renderType:b.renderType??(b.texture?1:0),phase:b.phase??2};
        for(const k of all)item[k]=data[k]||missing();
        return item;
    }
    function finish(ctx){
        const out=[];
        for(const item of ctx.entries){
            const count=length(item.vertices),total=length(item.indices);
            if(!count||!total)continue;
            if(count>65535||total>1048575||total%3)fail('bad replacement geometry');
            const texture=item.texture?.id;
            let b=out[out.length-1];
            if(!b||b.texture!==texture||b.vertices.length/12+count>65535||b.indices.length+total>1048575){
                if(out.length>=64)fail('more than 64 texture changes in one element');
                out.push(b={texture,stride:12,vertices:[],indices:[]});
            }
            const offset=b.vertices.length/12,normal=length(item.normal);
            for(let i=0;i<count;i++){
                const {position:p,uv,tint:t}=S.buffers.get(item.vertices,i);
                const n=normal?S.buffers.get(item.normal,i):null;
                b.vertices.push(p.x-ctx.w/2,ctx.h/2-p.y,-p.z,n?n.x:0,n?-n.y:0,n?-n.z:1,
                    uv.x,uv.y,t.r/255,t.g/255,t.b/255,t.a/255);
            }
            for(let i=0;i<total;i++){
                const index=S.buffers.get(item.indices,i);
                if(!Number.isInteger(index)||index>=count||index<0)fail('index outside modified mesh');
                b.indices.push(offset+index);
            }
            for(const key of extras){
                const view=item[key],size=length(view);
                if(!size&&!b.channels?.[key])continue;
                if(size&&size!==count)fail('inconsistent extra channel '+key);
                const channels=b.channels||(b.channels={});
                const values=channels[key]||(channels[key]=[]);
                while(values.length<offset)values.push(fresh(key));
                for(let i=0;i<count;i++)values.push(size?S.buffers.get(view,i):fresh(key));
            }
        }
        return out;
    }
    function quad(n,part){
        const [x,y,w,h]=n.rect,[u,v,s,t]=part.uv||[1,1,0,0];
        return {stride:8,indices:[0,1,2,2,3,0],
            vertices:[x,y+h,0,0,0,1,s,v+t, x+w,y+h,0,0,0,1,s+u,v+t,
                x+w,y,0,0,0,1,s+u,t, x,y,0,0,0,1,s,t]};
    }
    function appearance(e,modifiers,alpha){
        if(!modifiers)return null;
        const {label,parts,rect,ui}=e.node;
        const stamp=[signature(e),...modifiers,alpha,...rect];
        for(const p of parts)stamp.push(p.picture,p.texture,...M.ar(p.color),...(p.uv||[]));
        if(label)stamp.push(label.text,label.size,label.face,label.letterSpacing,label.weight,label.italic,ui.alignment,...M.ar(label.color));
        return stamp;
    }
    function changed(a,b){
        return a!==b&&(!a||!b||a.length!==b.length||a.some((v,i)=>v!==b[i]));
    }
    function generate(ctx,alpha){
        const e=ctx.element,n=e.node;
        const items=ctx.entries=[];
        const ink=c=>color(c.r,c.g,c.b,alpha?c.a/alpha:c.a);
        // Split backgrounds from generated content. Do not mutate any
        // reusable border geometry or cached vector atlas in place.
        n.ui.inkParts=false;n.ui.inkText=false;
        if(ctx.modifiers){
            n.ui.inkParts=true;
            for(let i=0;i<n.parts.length;i++){
                const p=n.parts[i];
                if(p.color.a<=0)continue;
                items.push(entry(ctx,{...p.picture||quad(n,p),ink:ink(p.color),texture:p.texture,phase:i?1:e.kind==='Image'?2:0}));
            }
            if(n.label?.text&&S.worldText){
                const b=S.worldText.caption(n.label,n.ui.alignment,ctx.w,ctx.h,ink(n.label.color));
                if(b){
                    n.ui.inkText=true;
                    if(b.indices.length)items.push(entry(ctx,b));
                }
            }
        }
        for(const b of ctx.batches)if(b.indices.length||b.mesh)items.push(entry(ctx,b));
        if(ctx.modifiers){
            const arg=value('MeshModificationContext',{ctx});
            for(const modifier of ctx.modifiers)S.broadcast(modifier.fn,[arg]);
        }
        return finish(ctx);
    }
    return {call,find,register,appearance,changed,signature,generate,release};
}
