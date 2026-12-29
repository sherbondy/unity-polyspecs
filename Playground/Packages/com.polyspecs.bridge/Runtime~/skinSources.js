// Source-space skinning for Mesh reads and BakeMesh. The upload path
// can split submeshes, drop unused vertices and flip handedness. None of
// those changes affect CPU topology, weights or blend shape deltas.
function polySkinSources(M,S,api){
    const {channels,dirty,fill,bounds}=api;
    const {v,copy,add,scale,single,localMatrix,composeMatrix,transformColumn}=M;
    const fail=message=>{throw S.exception('Skinned mesh: '+message)};
    const f=Math.fround;
    const finite=x=>Number.isFinite(x)?x:fail('non-finite channel');
    function data(text){
        const bytes=S.adapter.bytes(text);
        return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    }
    function matrix(p){
        const m={$type:'Matrix4x4'};
        for(let k=0;k<16;k++)m['m'+(k%4)+(k>>2)]=f(p[k]);
        return m;
    }
    function rows(m,source){
        const poses=source.poses||[],shapes=source.shapes||[];
        if(poses.length>65536||!poses.every(p=>p.length===16&&p.every(Number.isFinite)))fail('invalid bind poses');
        m.names=shapes.map(item=>item.name);
        m.frames=shapes.map(item=>item.frames.map(frame=>frame[0]));
        const record={poses,shapes,layout:source.layout,padding:new Map(source.padding||[])};
        m.deformation=record;
        if(source.influences==null)return;
        const buffer=data(source.influences);
        const offset=new Uint32Array(m.vertexCount+1);
        if(buffer.byteLength<m.vertexCount||(buffer.byteLength-m.vertexCount)%6)fail('invalid influence table');
        const joints=new Uint16Array((buffer.byteLength-m.vertexCount)/6);
        const weights=new Float32Array(joints.length);
        let k=0,i=0;
        for(let j=0;j<m.vertexCount;j++){
            offset[j]=i;
            const count=buffer.getUint8(k++);
            let total=0;
            if(i+count>joints.length)fail('short influence table');
            for(let h=0;h<count;h++,i++,k+=6){
                const id=buffer.getUint16(k,true),w=buffer.getFloat32(k+2,true);
                if(!Number.isFinite(w)||w<0)fail('invalid bone weight');
                joints[i]=id;weights[i]=w;total+=w;
            }
            if(count&&!(total>0))fail('empty joint weights');
        }
        if(i!==joints.length||k!==buffer.byteLength)fail('extra bone weights');
        offset[m.vertexCount]=i;
        Object.assign(record,{offset,joints,weights});
    }
    function weights(m){
        const d=m.deformation,output=[];
        if(!d?.offset)return output;
        for(let i=0;i<m.vertexCount;i++){
            const value={$type:'BoneWeight',$struct:true};
            const raw=d.fixed&&fixed(d,i);
            const base=d.offset[i],end=Math.min(base+4,d.offset[i+1]);
            let sum=0;
            for(let j=base;j<end;j++)sum+=d.weights[j];
            for(let j=0;j<4;j++){
                value['boneIndex'+j]=raw?raw.ids[j]||0:j+base<end?d.joints[base+j]:d.padding?.get(4*i+j)||0;
                value['weight'+j]=raw?raw.weights[j]||0:j+base<end&&sum?f(d.weights[base+j]/sum):0;
            }
            output.push(value);
        }
        return output;
    }
    // These views point into the source mesh. A struct copy still refers
    // to the same storage. Editing a channel invalidates only views of
    // that channel, including slices and copies, never views of a clone.
    const views=new WeakMap();
    function expire(m,record){
        retire(m,record);
        const cache=views.get(m);
        if(!cache)return;
        for(const [key,entry] of cache){
            if(record&&entry.owner===record[key])continue;
            const block=entry.view.block;
            block.live=false;block.data=null;
            cache.delete(key);
        }
    }
    function native(m,key){
        const d=m.deformation,owner=d?.[key];
        const length=key==='offset'?(owner?owner.length-1:0):owner?.length||0;
        if(!length)return {$type:'Unity.Collections.NativeArray`1',$struct:true,$buffer:true,start:0,size:0};
        let cache=views.get(m);
        if(!cache)views.set(m,cache=new Map());
        let entry=cache.get(key);
        if(!entry){
            const poses=key==='poses',counts=key==='offset';
            const view=S.buffers.borrow({length,loadItem:i=>poses?matrix(owner[i]):counts?
                owner[i+1]-owner[i]:{$type:'BoneWeight1',$struct:true,weight:owner[i],boneIndex:d.joints[i]}},
                poses?64:counts?1:8);
            view.readOnly=view.block.meshStream=true;
            entry={owner,view};
            cache.set(key,entry);
        }
        return {...entry.view};
    }
    function one(name,x,args){
        const [v,w]=args;
        switch(name){
            case 'get_weight':return x.weight;
            case 'get_boneIndex':return x.boneIndex;
            case 'set_weight':x.weight=f(v);return;
            case 'set_boneIndex':x.boneIndex=v|0;return;
            case 'GetHashCode':return M.floatHash(x.weight)^x.boneIndex;
            case 'Equals':return +(v?.$type==='BoneWeight1'&&x.boneIndex===v.boneIndex&&
                (x.weight===v.weight||Number.isNaN(x.weight)&&Number.isNaN(v.weight)));
            case 'op_Equality':case 'op_Inequality':{
                const equal=v.weight===w.weight&&v.boneIndex===w.boneIndex;
                return +(name==='op_Equality'?equal:!equal);
            }
            default:fail(name);
        }
    }
    function setWeights(next,count,counts,values,legacy){
        if(!counts||!values||counts.length!==count&&counts.length)fail('expected counts for every vertex');
        if(!counts.length){
            if(values.length)fail('weights without vertex counts');
            next.offset=null;next.joints=null;next.weights=null;next.layout=0;
            return;
        }
        const offset=new Uint32Array(count+1),joints=[],weights=[];
        let cursor=0,max=0;
        for(let i=0;i<count;i++){
            const n=legacy?4:counts[i];
            if(!Number.isInteger(n)||n<0||n>255||!legacy&&cursor+n>values.length)fail('invalid influence count');
            const group=[];
            let sum=0;
            for(let j=0;j<n;j++){
                const w=legacy?values[i]:values[cursor++];
                const v=finite(legacy?(w['weight'+j]??0):w.weight),id=legacy?w['boneIndex'+j]:w.boneIndex;
                if(!v)continue;
                if(v<0||!Number.isInteger(id)||id<0||id>65535)fail('invalid joint weight or index');
                group.push({id,v});sum=f(sum+v);
            }
            if(!sum&&n)fail('empty vertex weights');
            group.sort((a,b)=>b.v-a.v);
            for(const q of group){joints.push(q.id);weights.push(f(q.v/sum))}
            offset[i+1]=joints.length;
            max=Math.max(max,group.length);
        }
        if(!legacy&&cursor!==values.length)fail('extra bone weights');
        if(max>4){
            // The variable-width representation stores UNorm16 values.
            // Normalize in float32, round each influence, then give any
            // deficit to the largest influence and trim excess from the
            // smallest. Preserve order, including equal-weight joints.
            for(let i=0;i<count;i++){
                const start=offset[i],end=offset[i+1];
                if(start===end)continue;
                let correction=65535;
                for(let j=start;j<end;j++){
                    weights[j]=Math.round(f(65535*weights[j]));
                    correction-=weights[j];
                }
                if(correction>0)weights[start]+=correction;
                else for(let j=end-1;j>=start&&correction<0;j--){
                    const take=Math.min(weights[j],-correction);
                    weights[j]-=take;correction+=take;
                }
                for(let j=start;j<end;j++)weights[j]=f(weights[j]/65535);
            }
        }
        next.layout=legacy?4:width(max);
        Object.assign(next,{offset,joints:new Uint16Array(joints),weights:new Float32Array(weights)});
    }
    function width(n){return n>4?255:n>2?4:n}
    function layout(m){
        const d=m.deformation;
        if(d?.layout!==undefined)return d.layout;
        const row=m.layout?.find(attr=>attr[0]===13);
        return row?(row[1]===8?255:row[2]):0;
    }
    function attributes(d,stream){
        const size=d?.layout;
        if(!size)return [];
        if(size===1)return [[13,10,1,stream]];
        return size===255?[[12,4,4,stream],[13,8,4,stream]]:
            [[12,0,size,stream],[13,10,size,stream]];
    }
    // The compute and vertex streams use different representations when
    // variable influences are active. Keep the full array as the authority.
    function group(d,i,cap){
        const from=d.offset[i],to=Math.min(d.offset[i+1],from+cap);
        const ids=[],weights=[];
        let sum=0;
        for(let j=from;j<to;j++)sum=f(sum+d.weights[j]);
        for(let j=0;j<cap;j++){
            const at=from+j;
            ids.push(at<to?d.joints[at]:d.padding?.get(i*4+j)||0);
            weights.push(at<to&&sum?f(d.weights[at]/sum):0);
        }
        return {ids,weights};
    }
    function channel(m,index,width,i){
        const d=m.deformation;
        if(!d?.offset||d.offset.length!==m.vertexCount+1)return null;
        const g=d.fixed?fixed(d,i):group(d,i,width);
        return index===13?g.ids:g.weights;
    }
    // A fixed vertex stream preserves empty lanes and the caller's order.
    // GetAllBoneWeights exposes a separate, dense, normalized view. Convert
    // once at the write boundary so draws, baking and jobs share the same
    // influences, including edits made through writable MeshData.
    function direct(m,reconfigure=false,count=m.vertexCount){
        const prior=m.deformation;
        const indices=m.layout?.find(([a])=>a===13);
        if(!indices){
            if(reconfigure&&prior)m.deformation={poses:prior.poses,shapes:prior.shapes,layout:0};
            return;
        }
        const size=indices[2],weight=m.layout.find(([a])=>a===12);
        if((size!==1&&size!==2&&size!==4)||size>1&&weight?.[2]!==size)
            fail('expected a joint index or matching weight and joint channels');
        const offset=new Uint32Array(count+1),ids=new Uint16Array(size*count),raw=new Float32Array(size*count);
        let used=0;
        for(let i=0;i<count;i++){
            let back;
            if(!reconfigure&&prior?.offset&&i+1<prior.offset.length)
                back=prior.fixed?fixed(prior,i):group(prior,i,size);
            const js=m.extraChannels?.[13]?.[i],ws=m.extraChannels?.[12]?.[i];
            const bones=js?M.ar(js):back?.ids,values=ws?M.ar(ws):back?.weights;
            for(let j=0;j<size;j++){
                const id=bones?.[j]??0,w=size===1?1:values?.[j]??0;
                if(!Number.isInteger(id)||id<0||id>65535||!Number.isFinite(w)||w<0)
                    fail('invalid joint stream');
                ids[size*i+j]=id;raw[size*i+j]=w;
                if(w>0)used++;
            }
            offset[i+1]=used;
        }
        const joints=new Uint16Array(used),weights=new Float32Array(used);
        used=0;
        for(let i=0;i<count;i++){
            let sum=0;
            for(let j=0;j<size;j++)sum=f(sum+raw[i*size+j]);
            for(let j=0;j<size;j++){
                const k=i*size+j;
                if(!raw[k])continue;
                joints[used]=ids[k];weights[used++]=f(raw[k]/sum);
            }
        }
        m.deformation={shapes:prior?.shapes||[],poses:prior?.poses||[],layout:size,offset,joints,weights,
            fixed:{ids,raw,size}};
    }
    function fixed(d,i){
        const {ids,raw,size}=d.fixed;
        return {ids:ids.subarray(i*size,i*size+size),weights:raw.subarray(i*size,i*size+size)};
    }
    function resize(m,n){
        const d=m.deformation;
        if(!d||!d.layout||n===m.vertexCount)return;
        if(m.extraChannels)for(const index of [12,13]){
            const lane=m.extraChannels[index];
            if(lane&&lane.length>n)lane.length=n;
        }
        if(d.layout===255||!m.layout){
            // Changing vertex count preserves the overlapping prefix and
            // initializes new rows with no influences.
            const offset=new Uint32Array(n+1);
            if(d.offset){
                const k=Math.min(n,d.offset.length-1);
                offset.set(d.offset.subarray(0,k+1));
                offset.fill(offset[k],k+1);
            }
            m.deformation={...d,offset,joints:(d.joints||new Uint16Array()).slice(0,offset[n]),
                weights:(d.weights||new Float32Array()).slice(0,offset[n])};
        }else direct(m,false,n);
    }
    function setLayout(m,d){
        const buffer=S.meshes?.buffers;
        if(!buffer){m.layout=null;return}
        const entries=buffer.layout(m).filter(row=>row[0]<12);
        const stream=Math.min(3,entries.reduce((best,row)=>Math.max(best,row[3]+1),0));
        m.layout=entries.concat(attributes(d,stream));
        m.vertexBytes=null;
        if(m.extraChannels){delete m.extraChannels[12];delete m.extraChannels[13]}
    }
    function boneBuffer(m,size){
        const d=m.deformation;
        const unlimited=size===255;
        if(!d?.weights?.length||d.offset.length!==m.vertexCount+1||
            !(size===1||size===2||size===4||unlimited&&layout(m)===255))
            throw S.exception('Missing bone weight buffer for layout '+size,'System.ArgumentException');
        const stride=unlimited||size===1?4:size*8;
        const length=unlimited?(m.vertexCount+1+d.weights.length)*4:stride*m.vertexCount;
        if(length>16777216)throw S.exception('Weight buffer exceeds 16 MiB','System.OutOfMemoryException');
        const data=new Uint8Array(length),u=new Uint32Array(data.buffer),values=new Float32Array(data.buffer);
        let at=0;
        if(unlimited){
            const extra=m.vertexCount+1;
            for(const offset of d.offset)u[at++]=extra+offset;
            for(let j=0;j<d.weights.length;j++)
                u[at++]=(Math.round(65535*d.weights[j])<<16)|d.joints[j];
        }else for(let i=0;i<m.vertexCount;i++){
            const {weights,ids}=group(d,i,size);
            if(size>1)for(const w of weights)values[at++]=w;
            for(const id of ids)u[at++]=id;
        }
        return {data,stride,flags:17,live:true};
    }
    function frameData(m){
        const frames=[];
        for(const row of m.deformation?.shapes||[])
            for(const frame of row.frames)frames.push(delta(frame,m.vertexCount));
        return frames;
    }
    function range(m,index){
        const frames=frameData(m);
        if(!Number.isInteger(index)||index<0||index>=frames.length)
            throw S.exception('Invalid blend shape buffer index','System.ArgumentOutOfRangeException');
        let start=0;
        for(let i=0;i<index;i++)start+=frames[i].ids.length;
        return {$type:'BlendShapeBufferRange',$struct:true,startIndex:start,endIndex:(start+frames[index].ids.length-1)>>>0};
    }
    const buffers=new WeakMap();
    function retire(m,record){
        const owners=buffers.get(m);
        if(!owners)return;
        for(const [key,item] of owners){
            if(record&&item.source===record[item.field])continue;
            item.owner.live=false;
            owners.delete(key);
        }
    }
    function buffer(m,blend,size){
        const storage=S.compute.storage;
        const key=(blend?'m':'w')+size;
        let owners=buffers.get(m);
        if(!owners)buffers.set(m,owners=new Map());
        let item=owners.get(key);
        if(!item){
            const owner=blend?storage.blendBuffer(m.vertexCount,frameData(m),size):boneBuffer(m,size);
            const field=blend?'shapes':'weights';
            item={owner,source:m.deformation[field],field};
            owners.set(key,item);
        }
        return storage.meshBuffer(item.owner);
    }
    function clear(m,keep){
        const record=m.deformation;
        if(record)m.deformation={poses:record.poses,shapes:[],layout:keep?layout(m):0};
    }
    const decoded=new WeakMap();
    function delta(frame,count){
        if(decoded.has(frame))return decoded.get(frame);
        const src=data(frame[1]);
        if(src.byteLength%40||src.byteLength>40*count)fail('invalid shape size');
        const ids=new Uint32Array(src.byteLength/40),values=new Float32Array(ids.length*9);
        for(let i=0;i<ids.length;i++){
            const id=src.getUint32(40*i,true);
            if(id>=count||i&&id<=ids[i-1])fail('invalid shape index');
            ids[i]=id;
            for(let j=0;j<9;j++)values[i*9+j]=finite(src.getFloat32(40*i+4*j+4,true));
        }
        const item={ids,values};
        decoded.set(frame,item);
        return item;
    }
    // The same permutation must be applied to sparse blend deltas, bone
    // influences, zero-weight padding and any retained fixed-size lanes.
    function remap(m,used,ids){
        const src=m.deformation,next={...src};
        if(src.offset){
            const offset=new Uint32Array(used.length+1);
            let count=0;
            for(const i of used)count+=src.offset[i+1]-src.offset[i];
            const joints=new Uint16Array(count),weights=new Float32Array(count);
            for(let i=0;i<used.length;i++){
                const k=used[i],lo=src.offset[k],hi=src.offset[k+1];
                joints.set(src.joints.subarray(lo,hi),offset[i]);
                weights.set(src.weights.subarray(lo,hi),offset[i]);
                offset[i+1]=offset[i]+hi-lo;
            }
            Object.assign(next,{offset,joints,weights});
        }
        if(src.fixed){
            const {size,raw,ids:old}=src.fixed;
            const take=rows=>{
                const x=new rows.constructor(size*used.length);
                for(let i=0;i<used.length;i++)x.set(rows.subarray(size*used[i],size*(used[i]+1)),i*size);
                return x;
            };
            next.fixed={size,raw:take(raw),ids:take(old)};
        }
        if(src.padding){
            next.padding=new Map();
            for(const [key,n] of src.padding){
                const i=ids[key>>2];
                if(i>=0)next.padding.set(i*4+(key&3),n);
            }
        }
        next.shapes=src.shapes.map(shape=>({...shape,frames:shape.frames.map(frame=>{
            const buf=delta(frame,m.vertexCount),active=[];
            for(let j=0;j<buf.ids.length;j++)if(ids[buf.ids[j]]>=0)active.push(j);
            active.sort((a,b)=>ids[buf.ids[a]]-ids[buf.ids[b]]);
            const names=new Uint32Array(active.length),values=new Float32Array(active.length*9);
            active.forEach((j,i)=>{
                names[i]=ids[buf.ids[j]];
                values.set(buf.values.subarray(j*9,j*9+9),i*9);
            });
            const target=[frame[0]];
            decoded.set(target,{ids:names,values});
            return target;
        })}));
        m.deformation=next;
    }
    function accumulate(frame,count,dst,factor){
        if(!frame||!factor)return;
        const {ids,values}=delta(frame,count);
        for(let c=0;c<3;c++){
            const points=dst[c];
            if(!points?.length)continue;
            for(let i=0;i<ids.length;i++){
                const p=points[ids[i]],j=i*9+c*3;
                if(!p)continue;
                p.x=f(p.x+factor*values[j]);p.y=f(p.y+factor*values[j+1]);p.z=f(p.z+factor*values[j+2]);
            }
        }
    }
    function frameVertices(m,args){
        const [a,b,...dst]=args,frame=m.deformation?.shapes[a]?.frames[b],count=m.vertexCount;
        if(!frame)fail('blend shape or frame index outside mesh');
        if(!dst[0]||dst.some(values=>values!=null&&values.length!==count))fail('expected one delta per vertex');
        for(const values of dst)if(values)for(let j=0;j<count;j++)values[j]=v();
        accumulate(frame,count,dst,1);
    }
    function mesh(name,m,args){
        const [a]=args;
        switch(name){
            case 'get_skinWeightBufferLayout':return layout(m);
            case 'GetBoneWeightBuffer':return buffer(m,false,a);
            case 'GetBlendShapeBuffer':return buffer(m,true,a??0);
            case 'GetBlendShapeBufferRange':return range(m,a);
            case 'get_boneWeights':return weights(m);
            case 'GetBoneWeights':return fill(a,weights(m));
            case 'get_bindposeCount':return m.deformation?.poses.length||0;
            case 'get_bindposes':return m.deformation?.poses.map(matrix)||[];
            case 'GetBindposes':return args.length?fill(a,m.deformation?.poses.map(matrix)||[]):native(m,'poses');
            case 'GetAllBoneWeights':return native(m,'weights');
            case 'GetBonesPerVertex':return native(m,'offset');
            case 'GetBlendShapeFrameVertices':return frameVertices(m,args);
        }
        fail(name);
    }
    function morph(src,dst,blend){
        if(!blend)return;
        const shapes=src.deformation?.shapes;
        for(let i=0;i<(shapes?.length||0);i++){
            const x=blend[i]||0,frames=shapes[i].frames;
            if(!frames.length)continue;
            const keys=frames.map(frame=>({frame,value:frame[0]}));
            if(!keys.some(k=>k.value===0))keys.push({value:0});
            keys.sort((a,b)=>a.value-b.value);
            if(keys.length===1){accumulate(keys[0].frame,src.vertexCount,dst,1);continue}
            let j=0;
            while(j<keys.length-2&&keys[j+1].value<x)j++;
            const a=keys[j],b=keys[j+1];
            const t=f((x-a.value)/(b.value-a.value));
            accumulate(a.frame,src.vertexCount,dst,b.frame?Math.max(0,1-t):1-t);
            accumulate(b.frame,src.vertexCount,dst,a.frame?Math.max(0,t):t);
        }
    }
    function dynamic(n,mesh,blend){
        if(n.cloth)fail('disable Cloth before replacing a skinned mesh');
        if(mesh?.$dead)mesh=null;
        if(mesh&&(!mesh.users||!Array.isArray(mesh.parts)))fail('expected a readable mesh asset');
        if(n.sourceMesh)n.sourceMesh.skinReaders?.delete(n);
        n.sourceMesh=null;
        const count=mesh?.names.length||0;
        const previous=blend||n.morph?.weights;
        n.morph=count?{mesh,version:1,weights:Array.from({length:count},(_,i)=>previous?.[i]??0)}:null;
        S.meshes.assign(n,mesh,false);
        n.shapeCache=null;
    }
    function track(n){
        if(n.drawMesh)return n.drawMesh.mesh;
        if(n.raw.skinSource==null)return n.morph?.mesh||n.meshInfo||null;
        const m=S.meshes.load(n.raw.skinSource);
        if(!n.sourceMesh){
            n.sourceMesh=m;
            (m.skinReaders||(m.skinReaders=new Set())).add(n);
            if(m.revision>1&&!n.cloth)dynamic(n,m);
        }
        return m;
    }
    function touched(m){
        expire(m,m.deformation);
        if(m.skinReaders)for(const n of m.skinReaders){
            if(n.dead)m.skinReaders.delete(n);
            else if(!n.cloth)dynamic(n,m);
        }
        for(const n of Array.from(m.users))if(n.kind==='SkinnedMeshRenderer'){
            if((n.morph?.weights.length||0)!==m.names.length)dynamic(n,m);
            n.shapeCache=null;
        }
    }
    function quality(n){return n.quality??n.raw.skinQuality??0}
    function limit(n){return quality(n)||S.host?.level?.skinWeights||n.raw.skinDefault||n.raw.skinInfluences||S.doc.skinLimit||4}
    function applyBudget(n){
        if(!n.skin||quality(n)||n.cloth||n.dead||n.kind!=='SkinnedMeshRenderer')return;
        if(n.drawMesh)n.drawMesh.draws=null;
        else if(n.raw.skinSource!=null&&Math.min(limit(n),4)!==Math.min(S.doc.skinLimit||4,4))
            dynamic(n,track(n));
    }
    function budget(){for(const n of S.nodes)applyBudget(n)}
    function change(n,name,value){
        switch(name){
            case 'set_sharedMesh':return dynamic(n,value);
            case 'set_quality':
                if(![0,1,2,4].includes(value))fail('invalid skin quality');
                if(quality(n)===value)return;
                n.quality=value;
                if(n.skin&&!n.cloth)dynamic(n,track(n));
                return;
            case 'set_bones':{
                if(n.skin?.optimized)fail('optimized rigs own their joint list');
                if(!value||value.length>255)fail('expected up to 255 bones');
                const bones=value.map(t=>{
                    if(!t?.$node||t.$node.dead)fail('missing joint');
                    return t.$node.id;
                });
                const mesh=track(n);
                if((n.skin?.bones.length??0)!==bones.length)dynamic(n,mesh);
                n.skin={root:n.skin?.root||0,bones};
                if(n.drawMesh)n.drawMesh.draws=null;
                return;
            }
        }
        fail(name);
    }
    function drawView(n,source){
        if(!n.morph||!source.deformation)return source;
        const cached=n.shapeCache;
        if(cached?.source===source&&cached.revision===source.revision&&cached.version===n.morph.version)return cached.view;
        const view={...source};
        const vectors=['vertices','normals','tangents'].map(key=>view[key]=source[key].map(copy));
        morph(source,vectors,n.morph.weights);
        n.shapeCache={source,revision:source.revision,version:n.morph.version,view};
        return view;
    }
    function changedShape(n){
        if(!n.drawMesh)return false;
        const state=n.drawMesh,changed=state.version!==(n.morph?.version||0);
        if(changed)state.version=n.morph?.version||0;
        return changed;
    }
    function palette(n,mesh){
        const d=mesh.deformation;
        if(!n.skin?.bones.length)return d?.offset&&d.poses.length>1?false:null;
        if(d?.offset&&d.joints.some(index=>index>=d.poses.length))return false;
        if(!d?.offset)return null;
        if(d.poses.length!==n.skin?.bones.length||d.poses.length===0||d.poses.length>255||
            d.offset.length!==mesh.vertexCount+1||n.skin.bones.some(id=>!S.map[id]||S.map[id].dead))
            return false;
        const inverse=d.poses.map(p=>p.map((value,i)=>((i>>2)===2)!==(i%4===2)?-value:value));
        return {source:d,inverse,cap:Math.min(4,limit(n))};
    }
    function interleave(draw,source){
        const {source:d,cap}=draw.skin;
        const ids=draw.data.source,count=ids?ids.length:draw.mesh.vertexCount;
        if(!count)return [];
        const stride=source.length/count;
        const result=new Array(source.length+4*count);
        let from=0,to=0;
        for(let j=0;j<count;j++){
            for(let k=0;k<stride;k++)result[to++]=source[from++];
            const index=ids?ids[j]:j;
            const first=d.offset[index],end=Math.min(first+cap,d.offset[index+1]);
            let sum=0;
            for(let k=first;k<end;k++)sum+=d.weights[k];
            for(let k=first;k<first+4;k++)
                result[to++]=k<end?d.joints[k]+Math.min(.99998,d.weights[k]/sum):0;
        }
        return result;
    }
    function edit(m,name,args){
        if(!m?.readable)fail('cannot edit an unreadable mesh');
        const [value,weight,p,n,t]=args;
        const next={poses:[],shapes:[],...m.deformation};
        if(name==='set_bindposes'||name==='SetBindposes'){
            if(!value||value.length>255)fail('expected at most 255 bind poses');
            next.poses=value.map(item=>{
                const row=[];
                for(let j=0;j<16;j++)row.push(f(finite(item['m'+(j%4)+(j>>2)])));
                return row;
            });
        }else if(name==='set_boneWeights'||name==='SetBoneWeights'){
            const legacy=name==='set_boneWeights';
            setWeights(next,m.vertexCount,value,legacy?value:weight,legacy);
            next.fixed=null;next.padding=new Map();
            if(legacy)for(let i=0;i<value.length;i++)for(let k=0;k<4;k++){
                const w=value[i],id=w['boneIndex'+k];
                if(id&&!w['weight'+k])next.padding.set(4*i+k,id);
            }
            setLayout(m,next);
        }else if(name==='ClearBlendShapes')next.shapes=[];
        else if(name==='AddBlendShapeFrame'){
            if(!value||!Number.isFinite(weight)||!p||[p,n,t].some(a=>a!=null&&a.length!==m.vertexCount))
                fail('expected a name, frame weight and one delta per vertex');
            const shapes=next.shapes.slice(),slot=shapes.findIndex(s=>s.name===value);
            if(slot>=0&&slot!==shapes.length-1)fail('append frames to the last shape');
            const list=slot<0?[]:shapes.pop().frames.slice();
            if(list.length&&weight<=list[list.length-1][0])fail('frame weights must increase');
            const frame=[weight],ids=[],values=[];
            const zero=v();
            for(let j=0;j<p.length;j++){
                const a=p[j]||zero,b=n?.[j]||zero,c=t?.[j]||zero;
                const d=[a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z];
                if(!d.every(Number.isFinite))fail('non-finite shape delta');
                if(d.some(x=>x!==0)){ids.push(j);values.push(...d)}
            }
            decoded.set(frame,{ids:new Uint32Array(ids),values:new Float32Array(values)});
            list.push(frame);
            shapes.push({name:value,frames:list});
            next.shapes=shapes;
        }else fail(name);
        m.names=next.shapes.map(x=>x.name);
        m.frames=next.shapes.map(x=>x.frames.map(frame=>frame[0]));
        m.deformation=next;
        dirty(m,true);
    }
    // Unity's baked bounds include the authored envelope of every
    // influenced vertex, including currently inactive blend frames.
    // Cache the source envelopes. Only the transforms change per bake.
    const envelopes=new WeakMap();
    function envelope(src,d,poses){
        const cached=envelopes.get(src);
        if(cached?.revision===src.revision)return cached.boxes;
        const limits=poses.map(()=>null);
        function include(i,p){
            for(let j=d.offset[i];j<d.offset[i+1];j++){
                if(d.weights[j]<=0)continue;
                const id=d.joints[j],pose=poses[id];
                const value=add(pose[3],transformColumn(pose,p));
                if(!limits[id])limits[id]={min:copy(value),max:copy(value)};
                const {min,max}=limits[id];
                for(const key of ['x','y','z']){
                    min[key]=Math.min(min[key],value[key]);max[key]=Math.max(max[key],value[key]);
                }
            }
        }
        for(let i=0;i<src.vertexCount;i++)include(i,src.vertices[i]);
        for(const shape of d.shapes)for(const frame of shape.frames){
            const {ids,values}=delta(frame,src.vertexCount);
            for(let k=0;k<ids.length;k++){
                const j=k*9,p=src.vertices[ids[k]];
                if(!p)continue;
                include(ids[k],v(p.x+values[j],p.y+values[j+1],p.z+values[j+2]));
            }
        }
        const boxes=limits.map(x=>x&&bounds(scale(add(x.min,x.max),.5),M.sub(x.max,x.min)));
        envelopes.set(src,{revision:src.revision,boxes});
        return boxes;
    }
    function animatedBox(src,d,poses,bones){
        const boxes=envelope(src,d,poses);
        let min,max;
        for(let i=0;i<boxes.length;i++){
            if(!boxes[i])continue;
            const box=remapBox(boxes[i],bones[i]);
            if(!min){min=box.min;max=box.max;continue}
            for(const key of ['x','y','z']){
                min[key]=Math.min(min[key],box.min[key]);max[key]=Math.max(max[key],box.max[key]);
            }
        }
        return min?bounds(single(scale(add(min,max),.5)),single(M.sub(max,min))):bounds();
    }
    function remapBox(local,transform){
        const center=add(transform[3],transformColumn(transform,local.center));
        const size=local.size;
        const span=k=>f(Math.abs(transform[0][k])*size.x+Math.abs(transform[1][k])*size.y+Math.abs(transform[2][k])*size.z);
        return bounds(single(center),v(span('x'),span('y'),span('z')));
    }
    // Unity submits a skinned vertex stream in root-bone space. Keep a
    // palette per completed render, then build the float stream lazily if
    // C# actually requests it. Plain GPU draws never allocate CPU snapshots.
    const draws=new Map();
    function discard(row){
        if(row?.owner)row.owner.live=false;
    }
    function retain(){
        if(!S.doc.skinBuffers)return;
        for(const [n,slots] of draws)if(n.dead){
            discard(slots.current);discard(slots.prior);draws.delete(n);
        }
        const motion=S.nodes.some(n=>n.projection&&S.active(n)&&(n.projection.depthTextureMode&4));
        for(const n of S.nodes){
            if(n.kind!=='SkinnedMeshRenderer'||n.dead||n.prefab||!n.visible||!S.active(n)||n.cloth)continue;
            if((n.culled||n.forceRenderingOff)&&!(n.updateOffscreen??n.raw.updateOffscreen))continue;
            const m=track(n),slots=draws.get(n)||{};
            const src=S.meshes.buffers?.graphics(m)||m;
            if(!src?.vertexCount||src.$dead){
                discard(slots.current);discard(slots.prior);draws.delete(n);continue;
            }
            const d=src.deformation,b=n.skin?.bones;
            if(d?.offset&&(b?.length?d.poses.length!==b.length||b.some(id=>!S.map[id]||S.map[id].dead):d.poses.length>1)){
                discard(slots.current);discard(slots.prior);draws.delete(n);continue;
            }
            const history=motion&&(n.motionVectorGenerationMode??1)===1&&!!(n.skinMotion??n.raw.skinMotion??true);
            const before=history&&slots.current?.count===src.vertexCount?slots.current:null;
            if(slots.prior!==before)discard(slots.prior);
            if(slots.current!==before)discard(slots.current);
            const root=S.map[n.skin?.root];
            const space=root&&!root.dead?root:n;
            const pose=poseTable(n,src,false,space);
            const data={vertexCount:src.vertexCount,deformation:d,vertices:src.vertices,normals:src.normals,
                tangents:src.tangents};
            // Blending starts with a copy of the base stream. Unity
            // requests CopyDestination only on frames using a shape.
            const blend=n.morph?.weights.slice();
            const flags=(n.skinTarget??n.raw.skinTarget??1)|16|(blend?.some(w=>w!==0)?8:0);
            const slotsNow={pose,src:data,cap:limit(n),flags,blend,count:src.vertexCount};
            draws.set(n,{current:slotsNow,prior:before});
        }
    }
    function vertexBuffer(n,previous){
        const pair=draws.get(n);
        const frame=(previous?pair?.prior:null)||pair?.current;
        if(!frame)return null;
        if(!frame.owner){
            const {src,pose,cap,blend,flags,count}=frame;
            const size=3+(src.normals.length?3:0)+(src.tangents.length?4:0);
            if(size*count>4194304)throw S.exception('Deformed vertex stream exceeds 16 MiB','System.OutOfMemoryException');
            const layout=['vertices','normals','tangents'];
            const points=deform(src,layout,pose,cap,blend);
            const array=new Float32Array(size*count);
            let k=0;
            for(let i=0;i<count;i++){
                for(const name of layout){
                    const p=points[name][i];
                    if(!p)continue;
                    array[k++]=p.x;array[k++]=p.y;array[k++]=p.z;
                    if(name==='tangents')array[k++]=p.w;
                }
            }
            frame.owner={data:new Uint8Array(array.buffer),stride:4*size,flags,live:true};
        }
        return S.compute.storage.meshBuffer(frame.owner);
    }
    function poseTable(n,src,useScale,space){
        const skin=src.deformation;
        const world=S.unityWorld(space);
        const inverse=useScale?S.unityMatrix(n,true):localMatrix({p:world.p,q:world.q,s:v(1,1,1)},true);
        // With no palette, Unity copies source-space positions, normals
        // and tangents. It still evaluates blend shapes in that space.
        const basis=n.skin?.bones.length&&skin?.offset?composeMatrix(inverse,S.unityMatrix(n)):
            [v(1,0,0),v(0,1,0),v(0,0,1),v()];
        const poses=[],bones=[];
        const table=n.skin?.bones.length&&skin?.offset&&skin.poses.map((data,i)=>{
            const bone=S.map[n.skin?.bones[i]];
            if(!bone||bone.dead)fail('missing bone '+i);
            const columns=[];
            for(let j=0;j<16;j+=4)columns.push(v(data[j],data[j+1],data[j+2]));
            const m=composeMatrix(inverse,S.unityMatrix(bone));
            bones.push(m);poses.push(columns);
            return composeMatrix(m,columns);
        });
        return {table,basis,inverse,bones,poses};
    }
    function deform(src,layout,{table,basis},cap,blend){
        const count=src.vertexCount,skin=src.deformation;
        // Build an independent snapshot before touching the destination.
        // Reusing a target must remove channels, old blend shapes and LOD
        // buffers without replacing material users or the Mesh object.
        const next={};
        for(const c of layout)next[c]=src[c].map(copy);
        const attrs=[next.vertices,next.normals,next.tangents];
        morph(src,attrs,blend);
        for(let i=0;i<count;i++){
            const first=table?skin.offset[i]:0,end=table?Math.min(first+cap,skin.offset[i+1]):0;
            let sum=0;
            for(let j=first;j<end;j++)sum+=skin.weights[j];
            for(let a=0;a<3;a++){
                const p=attrs[a][i];
                if(!p)continue;
                let value;
                if(first===end){
                    value=transformColumn(basis,p);
                    if(a===0)value=add(value,basis[3]);
                }else{
                    value=v();
                    for(let j=first;j<end;j++){
                        const m=table[skin.joints[j]];
                        let q=transformColumn(m,p);
                        if(a===0)q=add(q,m[3]);
                        value=add(value,scale(q,f(skin.weights[j]/sum)));
                    }
                }
                p.x=f(value.x);p.y=f(value.y);p.z=f(value.z);
            }
        }
        return next;
    }
    function bake(n,dst,useScale,local){
        const src=track(n);
        if(!src?.vertices||!src.parts)fail('missing source mesh');
        if(!dst||!dst.users||dst.$dead||dst===src)fail('a distinct destination Mesh is required');
        if(!dst.readable)fail('the destination Mesh is no longer writable');
        const count=src.vertexCount,skin=src.deformation;
        if(src.vertices.length!==count||n.skin?.bones.length&&skin?.offset&&
            (skin.offset.length!==count+1||skin.joints.some(id=>id>=skin.poses.length)))fail('mesh topology changed');
        if(!n.skin?.bones.length&&skin?.offset&&skin.poses.length>1)
            fail('missing bone transforms for a mesh with multiple bind poses');
        const pose=poseTable(n,src,useScale,n);
        const {table,basis,poses,bones,inverse}=pose;
        const next=deform(src,channels,pose,limit(n),n.morph?.weights);
        const box=table?animatedBox(src,skin,poses,bones):copy(n.lastBakeBox||local);
        if(table)n.lastBakeBox=box;
        const parts=src.parts.map(({indices,base,mode,start,meta})=>({indices:indices.slice(),base,mode,start,meta:meta&&copy(meta)}));
        Object.assign(dst,next,{vertexCount:count,parts,format:src.format,bounds:box,
            names:[],frames:[],deformation:null,lodCount:1,lodCurve:null,extraChannels:[],
            layout:src.layout?.filter(d=>d[0]<12).map(d=>d.slice()),vertexBytes:null,indexBytes:null});
        dirty(dst,true);
    }
    return {rows,direct,remap,resize,retain,vertexBuffer,mesh,one,expire,clear,attributes,channel,shared:track,bake,edit,dynamic,change,budget,applyBudget,touched,drawView,changedShape,palette,interleave};
}
