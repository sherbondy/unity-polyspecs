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
        found?.sort((a,b)=>a.priority-b.priority||a.id-b.id);
        const bend=S.toolkit?.curves?.shape(e);
        if(bend)(found??=[]).unshift(bend);
        return found;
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
        const item={$type:'$panelDraw',coverage:b.coverage,texture:S.visual.texture(b.texture)||null,userData:b.userData||0,
            glyphField:b.glyphField,
            renderType:b.renderType??(b.texture?1:0),phase:b.phase??2};
        for(const k of all)item[k]=data[k]||missing();
        return item;
    }
    // Clip after modifiers, in the element's original coverage space.
    // Rebuilding a mesh without coverage coordinates opts out. Do not
    // change the public slices, UVs or tint that the next modifier sees.
    function trim(ctx,item){
        const {get}=S.buffers,n=length(item.vertices);
        if(!n||!get(item.vertices,0).layoutUV)return;
        const vertices=Array.from({length:n},(_,i)=>get(item.vertices,i));
        if(vertices.some(x=>!x.layoutUV))return;
        const data={vertices},present=[];
        for(const k of extras)if(length(item[k])){
            if(length(item[k])!==n)fail('inconsistent extra channel '+k);
            data[k]=Array.from({length:n},(_,i)=>get(item[k],i));
            present.push(k);
        }
        let source=[];
        const count=length(item.indices);
        if(count%3)fail('bad replacement geometry');
        for(let i=0;i<count;i++){
            const id=get(item.indices,i);
            if(!Number.isInteger(id)||id<0||id>=n)fail('index outside modified mesh');
            source.push(id);
        }
        // Reuse shared intersections, including edges between two triangles.
        function cut(key,limit,positive){
            const distance=i=>positive?vertices[i].layoutUV[key]-limit:limit-vertices[i].layoutUV[key];
            const seen=new Map(),output=[];
            function cross(a,b,u,w){
                const edge=Math.min(a,b)*65536+Math.max(a,b);
                if(seen.has(edge))return seen.get(edge);
                const index=vertices.length,t=u/(u-w);
                if(index>=65535)fail('too many clipped panel vertices');
                const vertex=interpolate([vertices[a],vertices[b],t],false);
                vertex.layoutUV[key]=limit;
                vertices.push(vertex);
                for(const k of present){
                    const list=data[k],a0=list[a],a1=list[b],p=copy(a0);
                    for(const f of ['x','y','z','w'])if(f in p)p[f]=Math.fround(a0[f]+(a1[f]-a0[f])*t);
                    list.push(p);
                }
                seen.set(edge,index);return index;
            }
            for(let i=0;i<source.length;i+=3){
                const a=source[i],b=source[i+1],c=source[i+2];
                const x=distance(a),y=distance(b),z=distance(c);
                if(x>=0&&y>=0&&z>=0){output.push(a,b,c);continue}
                if(x<=0&&y<=0&&z<=0)continue;
                const poly=[];
                const line=(i,j,u,w)=>{
                    if(u>=0)poly.push(i);
                    if(u*w<0)poly.push(cross(i,j,u,w));
                };
                line(a,b,x,y);line(b,c,y,z);line(c,a,z,x);
                for(let j=2;j<poly.length;j++)output.push(poly[0],poly[j-1],poly[j]);
            }
            source=output;
        }
        cut('x',0,true);cut('x',ctx.w,false);cut('y',0,true);cut('y',ctx.h,false);
        const used=new Map();
        for(const id of source)if(!used.has(id))used.set(id,used.size);
        const keep=Array.from(used.keys());
        for(const key of Object.keys(data))item[key]=borrow(ctx,key,keep.map(i=>data[key][i]));
        item.indices=borrow(ctx,'indices',source.map(i=>used.get(i)));
    }
    // A user callback may replace a text mesh or bend it into many more
    // triangles. Group the private distance parameters per draw through
    // that operation. Preserve the public extra UV channels.
    function caption(ctx,b,items){
        if(!b.glyphField){items.push(entry(ctx,b));return}
        const raw=b.vertices;
        for(let i=0;i<raw.length;){
            const bias=raw[i+12],softness=raw[i+13];
            let j=i+56;
            while(j<raw.length&&raw[j+12]===bias&&raw[j+13]===softness)j+=56;
            const indices=b.indices.slice(i/56*6,j/56*6).map(k=>k-i/14);
            items.push(entry(ctx,{...b,glyphField:[bias,softness],vertices:raw.slice(i,j),indices}));
            i=j;
        }
    }
    function finish(ctx){
        const out=[];
        for(const item of ctx.entries){
            if(item.coverage)trim(ctx,item);
            const count=length(item.vertices),total=length(item.indices);
            if(!count||!total)continue;
            if(count>65535||total>1048575||total%3)fail('bad replacement geometry');
            const texture=item.texture?.id;
            let b=out[out.length-1];
            const stride=item.glyphField?14:12;
            if(!b||b.texture!==texture||b.stride!==stride||b.vertices.length/stride+count>65535||b.indices.length+total>1048575){
                if(out.length>=64)fail('more than 64 texture changes in one element');
                out.push(b={texture,stride,vertices:[],indices:[]});
                if(item.glyphField)b.glyphField=true;
            }
            const offset=b.vertices.length/stride,normal=length(item.normal);
            for(let i=0;i<count;i++){
                const {position:p,uv,tint:t}=S.buffers.get(item.vertices,i);
                const n=normal?S.buffers.get(item.normal,i):null;
                b.vertices.push(p.x-ctx.w/2,ctx.h/2-p.y,item.bendPixels?p.z*item.bendPixels:-p.z,n?n.x:0,n?-n.y:0,n?-n.z:1,
                    uv.x,uv.y,t.r/255,t.g/255,t.b/255,t.a/255);
                if(item.glyphField)b.vertices.push(...item.glyphField);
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
    // Unity supplies a tessellated border around solid rectangles to mesh
    // modifiers. The fragments outside the source rectangle are coverage
    // samples, not extra area in the solid. Retain the source coordinates
    // independently of UV edits and displacement by user callbacks.
    function solid(ctx,ink){
        const {w,h}=ctx,F=Math.fround,vertices=[];
        const tint=color(...M.ar(ink).map(c=>M.round(F(clamp(c)*255))));
        const iw=F(1/w),ih=F(1/h);
        function point(x,y){
            const position=v(F(x),F(y),0),uv=v2(F(position.x*iw),F(1-F(position.y*ih)));
            vertices.push(value('Vertex',{position,uv,tint:copy(tint),layoutUV:v2(position.x,position.y)}));
        }
        let indices;
        if(w>8&&h>8){
            for(let i=0;i<2;i++){
                point(2,2);point(w-2,2);point(w-2,h-2);point(2,h-2);
            }
            for(const [x,y] of [[-2,-2],[w+2,-2],[w+2,h+2],[-2,h+2]]){
                point(x,y);point(x,y);
            }
            indices=[0,1,2,0,2,3,9,10,4,4,10,5,11,12,5,5,12,6,13,14,6,6,14,7,15,8,7,7,8,4];
        }else if(w<=8&&h<=8){
            const length=F(Math.hypot(w,h)),x=F(2*w/length),y=F(2*h/length);
            const corners=[[-x,-y],[w+x,-y],[w+x,h+y],[-x,h+y]];
            for(let i=0;i<4;i++){
                point(...corners[(i+3)%4]);point(...corners[i]);point(w/2,h/2);
            }
            indices=vertices.map((_,i)=>i);
        }else{
            if(h<=8){
                point(-2,-2);point(w+2,-2);point(w+2,h+2);point(-2,h+2);
                for(let i=0;i<2;i++){point(h/2,h/2);point(w-h/2,h/2)}
            }else{
                point(w+2,-2);point(w+2,h+2);point(-2,h+2);point(-2,-2);
                for(let i=0;i<2;i++){point(w/2,w/2);point(w/2,h-w/2)}
            }
            indices=[0,1,4,4,1,5,2,3,5,5,3,4,3,0,6,1,2,7];
        }
        return {coverage:true,mesh:{vertices:borrow(ctx,'vertices',vertices),indices:borrow(ctx,'indices',indices)}};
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
        if(label)stamp.push(label.text,label.size,label.face,label.letterSpacing,label.panelLayout,label.glyphPaint,label.weight,label.italic,ui.alignment,...M.ar(label.color));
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
                const solidColor=!i&&!p.picture&&!p.texture&&ctx.w>0&&ctx.h>0&&ctx.modifiers.some(m=>!m.chain);
                const geometry=p.picture||(solidColor?solid(ctx,ink(p.color)):quad(n,p));
                items.push(entry(ctx,{...geometry,ink:ink(p.color),texture:p.texture,phase:i?1:e.kind==='Image'?2:0}));
            }
            if(n.label?.text&&S.worldText){
                const b=S.worldText.caption(n.label,n.ui.alignment,ctx.w,ctx.h,ink(n.label.color));
                if(b){
                    n.ui.inkText=true;
                    if(b.indices.length)caption(ctx,b,items);
                }
            }
        }
        for(const b of ctx.batches)if(b.indices.length||b.mesh)items.push(entry(ctx,b));
        if(ctx.modifiers){
            const arg=value('MeshModificationContext',{ctx});
            for(const modifier of ctx.modifiers){
                if(modifier.chain)S.toolkit.curves.deform(ctx,modifier,allocate,replace,all,interpolate);
                else S.broadcast(modifier.fn,[arg]);
            }
        }
        return finish(ctx);
    }
    return {call,find,register,appearance,changed,signature,generate,release};
}
