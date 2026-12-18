// Sparse sprite deltas use a separate topology from a Renderer or a Mesh.
// Keep authored records immutable across Instantiate. A renderer owns only
// its weights. Rebuild the upload data when a frame changes, never per tick.
function polySpriteBlend(M,S){
    const cache=new WeakMap();
    const fail=(message,type='System.ArgumentException')=>{throw S.exception(message,type)};
    const finite=value=>Number.isFinite(Math.fround(value))?Math.fround(value):fail('Non-finite blend shape value');
    const entry=(list,index,kind)=>Number.isInteger(index)&&index>=0&&index<list.length?
        list[index]:fail(kind+' index '+index+' out of range [0, '+list.length+')');
    const names=s=>s?.blendChannels||[];
    function valid(s){
        const mesh=S.doc.meshes?.[s.mesh];
        if(!mesh)fail('Sprite mesh is missing');
        return mesh.runtime?mesh.runtime.vertices.length/8:geometryCount(s,mesh);
    }
    const counts=new WeakMap();
    function geometryCount(s,mesh){
        if(s.vertexPoints)return s.vertexPoints.length/2;
        if(!counts.has(mesh))counts.set(mesh,polyDecode(mesh,S.adapter.bytes).vertices.length/8);
        return counts.get(mesh);
    }
    function pack(s,input,count){
        const B=S.buffers;
        B.check(input);
        const size=B.count(input);
        if(!size)fail('Vertex count must be greater than 0');
        if(count!=null&&size!==count)fail('Cannot update frame with different vertex count');
        const length=valid(s);
        if(size>length)fail('Too many sprite blend shape vertices');
        const values=[];
        for(let i=0;i<size;i++){
            const point=B.get(input,i);
            const index=point.index??0;
            if(!Number.isInteger(index)||index<0||index>=length)fail('Blend shape vertex index out of range');
            values.push(index);
            for(const v of [point.vertex,point.normal,point.tangent])
                values.push(finite(v?.x??0),finite(v?.y??0),finite(v?.z??0));
        }
        return values;
    }
    function write(frame,dst){
        const B=S.buffers,v=frame.values;
        B.check(dst,true);
        if(B.count(dst)!==v.length/10)fail('Output array size does not match frame vertex count');
        const vector=i=>M.v(v[i],v[i+1],v[i+2]);
        for(let i=0;i<v.length;i+=10)
            B.put(dst,i/10,{$type:'U2D.SpriteBlendShapeVertex',$struct:true,index:v[i],
                vertex:vector(i+1),normal:vector(i+4),tangent:vector(i+7)});
    }
    function prepare(frame,total){
        const v=frame.values,n=v.length/10;
        if(!Number.isInteger(n)||n<1||n>total)fail('Invalid sprite blend shape data');
        const indices=new Uint16Array(n),delta=new Float32Array(n*6),tangent=new Float32Array(n*3);
        for(let i=0;i<n;i++){
            const k=v[10*i];
            if(!Number.isInteger(k)||k<0||k>=total)fail('Invalid sprite blend shape index');
            indices[i]=k;
            for(let j=0;j<6;j++)delta[i*6+j]=finite(v[10*i+1+j]);
            for(let j=0;j<3;j++)tangent[i*3+j]=finite(v[10*i+7+j]);
        }
        return {weight:finite(frame.weight),indices,delta,tangent};
    }
    function compiled(s){
        const source=names(s);
        if(!cache.has(source)){
            const total=valid(s);
            const sets=source.map(row=>{
                const frames=row.frames.map(frame=>prepare(frame,total));
                if(!frames.some(frame=>frame.weight===0))frames.push({weight:0});
                frames.sort((a,b)=>a.weight-b.weight);
                return frames;
            });
            cache.set(source,{names:source.map(row=>row.name),sets});
        }
        return cache.get(source);
    }
    function bind(n){
        const s=n.sprite,channels=names(s);
        if(!channels.length){
            if(n.morph?.spriteFrames)n.morph=null;
            return;
        }
        const def=compiled(s),weights=n.spriteWeights||(n.spriteWeights=[]);
        while(weights.length<channels.length)weights.push(0);
        if(n.morph?.spriteFrames===def.sets)return;
        n.morph={spriteFrames:def.sets,mesh:{names:def.names},weights,version:1};
    }
    function weight(n,index,value,assign){
        if(!Number.isInteger(index)||index<0||index>=names(n.sprite).length)return assign?undefined:0;
        if(!assign)return n.spriteWeights?.[index]??0;
        S.morphs.set(n,index,finite(value));
    }
    // PerShape concatenates frames in authoring order. PerVertex starts
    // with V+1 word offsets. Its records address the flattened frame index
    // instead of the vertex index. Both layouts store nine float deltas.
    const handles=new WeakMap();
    function release(s){
        const views=handles.get(s);
        if(views)for(const item of views)if(item)item.live=false;
        handles.delete(s);
    }
    function graphics(s,layout=0){
        if(layout!==0&&layout!==1)fail('Invalid blend shape buffer layout');
        const storage=S.compute.storage;
        const views=handles.get(s)||[];
        if(views[layout])return storage.meshBuffer(views[layout]);
        const total=valid(s),frames=[];
        let n=0;
        for(const row of names(s))for(const frame of row.frames){
            n+=frame.values.length/10;frames.push(frame.values);
        }
        if(!n)fail('Cannot access an empty sprite blend shape buffer');
        const header=layout?total+1:0,words=header+10*n;
        if(!Number.isSafeInteger(words)||words>4194304)
            fail('Sprite blend buffer exceeds 16 MiB','System.OutOfMemoryException');
        const data=new Uint8Array(words*4),u=new Uint32Array(data.buffer),f=new Float32Array(data.buffer);
        const offsets=layout?new Uint32Array(total):null;
        if(layout){
            for(const v of frames)for(let j=0;j<v.length;j+=10)offsets[v[j]]+=10;
            let at=header;
            for(let i=0;i<total;i++){
                const size=offsets[i];
                u[i]=offsets[i]=at;
                at+=size;
            }
            u[total]=at;
        }
        let next=0;
        for(let k=0;k<frames.length;k++){
            const v=frames[k];
            for(let i=0;i<v.length;i+=10){
                const index=v[i];
                const offset=layout?offsets[index]:next;
                u[offset]=layout?k:index;
                for(let j=1;j<10;j++)f[offset+j]=v[i+j];
                if(layout)offsets[index]+=10;
                else next+=10;
            }
        }
        views[layout]={data,flags:16,stride:layout?4:40,live:true};
        handles.set(s,views);
        return storage.meshBuffer(views[layout]);
    }
    function commit(s,channels){
        release(s);
        s.blendChannels=channels;
        for(const n of S.nodes)if(!n.dead&&n.kind==='SpriteRenderer'&&n.sprite===s)bind(n);
    }
    function geometryChanged(s,total){
        release(s);
        for(const row of names(s))for(const frame of row.frames)
            for(let i=0;i<frame.values.length;i+=10)if(frame.values[i]>=total){commit(s,[]);return}
    }
    function call(name,s,args){
        const [a,b,c]=args,channels=names(s);
        switch(name){
            case 'GetBlendShapeBuffer':return graphics(s,a);
            case 'get_blendShapeCount':return channels.length;
            case 'GetBlendShapeIndex':return channels.findIndex(row=>row.name===a);
            case 'ClearBlendShapes':commit(s,[]);return;
            case 'AddBlendShape':
                if(a==null)fail('A shape name is required','System.ArgumentNullException');
                if(channels.some(row=>row.name===a))fail('Blend shape already exists');
                commit(s,[...channels,{name:a,frames:[]}]);
                return channels.length;
        }
        const row=entry(channels,a,'Shape'),frames=row.frames;
        switch(name){
            case 'GetBlendShapeName':return row.name;
            case 'GetBlendShapeFrameCount':return frames.length;
            case 'GetBlendShapeFrameWeight':return entry(frames,b,'Frame').weight;
            case 'GetBlendShapeFrameVertexCount':return entry(frames,b,'Frame').values.length/10;
            case 'GetBlendShapeFrame':return write(entry(frames,b,'Frame'),c);
            case 'UpdateBlendShapeFrame':
            case 'AddBlendShapeFrame':{
                const adding=name==='AddBlendShapeFrame';
                const prior=adding?null:entry(frames,b,'Frame');
                const weight=prior?prior.weight:finite(b);
                if(adding&&a!==channels.length-1)fail('Can only add frames to the last channel');
                if(adding&&frames.length&&weight<=frames[frames.length-1].weight)
                    fail('Frame weight must be greater than previous frame weight');
                const values=pack(s,c,prior?prior.values.length/10:null);
                const next=channels.slice(),items=frames.slice();
                const at=adding?items.length:b;
                items[at]={weight,values};next[a]={name:row.name,frames:items};
                commit(s,next);
                return adding?at:undefined;
            }
            default:fail('Unknown sprite blend shape operation '+name);
        }
    }
    return {call,weight,bind,geometryChanged,release};
}
