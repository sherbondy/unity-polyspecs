// Shader-independent resource binding. Both backends consume reflection
// from the exact kernel variant, including offsets, strides and numthreads.
function polyCompute(M,S){
    const storage=polyComputeStorage(S),images=polyComputeImages(M,S);
    const driver=S.adapter.compute,metal=!!driver?.metal;
    const assets=new Map(),globals=new Map();
    const error=(msg,type='System.InvalidOperationException')=>{throw S.exception(msg,type)};
    const invalid=msg=>error(msg,'System.ArgumentException');
    const prop=k=>S.visual.propertyName(k);
    const command=name=>name.startsWith('SetCompute')||name==='DispatchCompute'||name==='SetBufferData'||
        name==='SetBufferCounterValue'||name==='CopyCounterValue'||name==='CopyBuffer'||name==='SetGlobalBuffer'||name==='SetGlobalConstantBuffer';
    let reason=null;
    function supported(){
        if(reason==null)reason=driver?driver.run():'No native compute device';
        return !reason;
    }
    function asset(id){
        if(assets.has(id))return assets.get(id);
        const data=S.doc.compute.shaders[id];
        if(!data)error('Missing compute shader '+id);
        const x={$type:'ComputeShader',$asset:true,name:data.name,id,values:new Map(),keys:new Set(data.enabled),
            keywords:data.keywords,kernels:new Map(),lookup:new Map(),
            local:new Set((data.keywordInfo||[]).filter(k=>!(k[2]&1)).map(k=>k[0]))};
        for(const key of Object.keys(data.kernels)){
            const k=data.kernels[key];
            x.kernels.set(+key,{...k,bound:new Map()});
            x.lookup.set(k.name,+key);
        }
        assets.set(id,x);
        return x;
    }
    function kernel(x,i){
        const k=x?.kernels?.get(i);
        if(!k)invalid('Missing compute kernel index '+i);
        return k;
    }
    function variant(x,k){
        const name=(k.keywords||x.keywords).filter(key=>x.keys.has(key)||!x.local.has(key)&&S.visual.keyword(key)).join(' ');
        const v=k.variants[name];
        if(!v)invalid('Invalid keyword combination for '+k.name+': '+name);
        return metal?v.metal:v.vulkan;
    }
    function indirect(args,offset=0){
        const t=storage.requireBuffer(args);
        if(!(t.flags&256)||offset<0||offset%4||offset+12>t.data.length)invalid('Invalid indirect dispatch offset or buffer');
        return [0,4,8].map(i=>t.view.getUint32(offset+i,true));
    }
    function uniform(slot,x){
        const entry=x.values.get(slot.name)||globals.get(slot.name);
        if(entry?.buffer){
            const buf=storage.requireBuffer(entry.buffer);
            if(entry.size<slot.bytes||entry.offset<0||entry.offset+entry.size>buf.data.length)
                invalid('Constant buffer range is too small for '+slot.name);
            return buf.data.subarray(entry.offset,entry.offset+slot.bytes);
        }
        const bytes=new Uint8Array(slot.bytes),view=new DataView(bytes.buffer);
        for(const f of slot.fields){
            const value=x.values.get(f.key)??S.visual.globalParameter(f.key);
            if(value==null)continue;
            const array=Array.isArray(value),n=f.count??1;
            const unit=f.columns*f.rows;
            for(let i=0;i<n;i++){
                const a=array?value[i]:value;
                if(a==null)break;
                const vector=typeof a==='object'&&f.columns===1?M.ar(a):null;
                for(let col=0;col<f.columns;col++)for(let row=0;row<f.rows;row++){
                    const p=f.at+i*(f.step||0)+col*(f.pitch||0)+row*4;
                    const m=f.rowMajor?'m'+row+col:'m'+col+row;
                    const v=vector?vector[row]:typeof a==='object'?a[m]:
                        array?value[unit*i+col*f.rows+row]:row||col?0:a;
                    if(p+4>bytes.length)invalid('Uniform extends past '+slot.name);
                    if(f.type==='f')view.setFloat32(p,v??0,true);
                    else if(f.type==='i')view.setInt32(p,v??0,true);
                    else view.setUint32(p,v??0,true);
                }
            }
        }
        return bytes;
    }
    function dispatch(x,index,groups){
        const k=kernel(x,index);
        if(!supported())error(reason,'System.NotSupportedException');
        const v=variant(x,k);
        if(!groups.every(n=>Number.isInteger(n)&&n>=0&&n<=65535))invalid('Invalid thread group count');
        if(groups.includes(0))return;
        const entry=metal?v.metalEntry:v.entry;
        if(entry.length>=256)invalid('Kernel name too long');
        const header=new Uint8Array(296+32*v.slots.length),words=new Uint32Array(header.buffer);
        words.set([1,v.slots.length,v.sizes,0,...groups,...v.threads]);
        for(let i=0;i<entry.length;i++)header[40+i]=entry.charCodeAt(i);
        const inputs=[],updates=[],live=new Map();
        const bound=new Map(k.bound);
        for(const [key,value] of globals)if(!bound.has(key))bound.set(key,value);
        for(let i=0;i<v.slots.length;i++){
            const s=v.slots[i],offset=74+8*i;
            let kind=0,bytes,fields=[];
            if(s.kind==='c')bytes=uniform(s,x);
            else if(s.kind==='s'){
                kind=5;bytes=new Uint8Array(1);
                fields=[0,0,0,0,images.sampler(s.name,bound)];
            }else if(s.kind==='b'){
                const counter=s.name.startsWith('counter.var.');
                const key=counter?s.name.slice(12):s.name;
                const rec=bound.get(key);
                if(!rec?.buffer)error('Bind '+key+' before dispatching '+k.name);
                const buf=storage.requireBuffer(rec.buffer);
                kind=s.write?2:1;
                fields=[s.stride];
                if(counter)bytes=storage.counter(buf);
                else{
                    if(!storage.raw(buf)&&buf.stride!==s.stride)
                        invalid('Structured stride mismatch for '+key+': '+buf.stride+' expected '+s.stride);
                    bytes=buf.data;
                    if(s.write&&buf.owner)updates.push(buf.owner.commit);
                }
            }else{
                const rec=bound.get(s.name);
                const t=rec?.global?S.visual.shaderValue('GetGlobalTexture',rec.global):
                    rec?.texture??S.visual.shaderValue('GetGlobalTexture',s.name);
                const item=images.bind(s,t,rec?.mip,rec?.custom);
                kind=s.kind==='w'?4:3;bytes=item.data;fields=item.fields;
                if(item.commit)updates.push(item.commit);
            }
            // Two read-only slots can alias. A writable alias requires an
            // explicit in-place read/write declaration in the kernel.
            if(live.has(bytes)&&(live.get(bytes)||kind===2||kind===4))
                invalid('Conflicting writable kernel bindings for '+s.name);
            live.set(bytes,kind===2||kind===4);
            words.set([kind,s.binding,s.metal,...fields],offset);
            inputs.push(bytes);
        }
        if(!v.binary)v.binary=new Uint8Array(S.adapter.bytes(metal?v.metal:v.spirv));
        const failure=driver.run(header,v.binary,...inputs);
        if(failure)error(k.name+': '+failure);
        for(const commit of updates)commit();
    }
    function property(type,name,x,args){
        const [key,value,offset,size]=args,k=prop(key),constant=name.includes('Constant');
        const values=type==='Shader'?globals:x.values;
        const field=type==='Shader'?k:(constant?'$constant:':'$buffer:')+k;
        const read=()=>type==='Shader'?values.get(field):values[field];
        if(name.startsWith('Has'))return +!!read()?.buffer;
        if(name.startsWith('Get'))return read()?.buffer||null;
        if(value!=null)storage.requireBuffer(value);
        const record={buffer:value,offset:offset??0,size:size??value?.data.length};
        if(type==='Shader')values.set(field,record);
        else if(!value)delete values[field];
        else values[field]=record;
    }
    function shader(name,x,args){
        const [a,b,c,d,e]=args;
        switch(name){
            case 'FindKernel':if(!x.lookup.has(a))invalid('Kernel '+a+' not found');return x.lookup.get(a);
            case 'HasKernel':return +x.lookup.has(a);
            case 'GetKernelThreadGroupSizes':{
                const t=variant(x,kernel(x,a)).threads;
                S.write(b,t[0]);S.write(c,t[1]);S.write(d,t[2]);return;
            }
            case 'IsSupported':return +(x.kernels.has(a)&&supported());
            case 'SetBuffer':kernel(x,a).bound.set(prop(b),{buffer:c});return;
            case 'SetTextureFromGlobal':kernel(x,a).bound.set(prop(b),{global:prop(c)});return;
            case 'SetTexture':
                if(e!==undefined&&e!==0&&e!==3)invalid('A compute texture must use the game color attachment');
                kernel(x,a).bound.set(prop(b),{texture:c,mip:d??0});return;
            case 'SetConstantBuffer':x.values.set(prop(a),{buffer:b,offset:c,size:d});return;
            case 'SetFloat':case 'SetInt':case 'SetBool':case 'SetVector':case 'SetMatrix':
                x.values.set(prop(a),M.copy(b));return;
            case 'SetFloats':case 'SetInts':case 'SetVectorArray':case 'SetMatrixArray':
                x.values.set(prop(a),b.map(M.copy));return;
            case 'EnableKeyword':if(x.keywords.includes(a))x.keys.add(a);return;
            case 'DisableKeyword':x.keys.delete(a);return;
            case 'IsKeywordEnabled':return +x.keys.has(a);
            case 'get_shaderKeywords':return Array.from(x.keys);
            case 'set_shaderKeywords':x.keys=new Set((a||[]).filter(k=>x.keywords.includes(k)));return;
            case 'Dispatch':return dispatch(x,a,[b,c,d]);
            case 'DispatchIndirect':return dispatch(x,a,indirect(b,c));
        }
        error('Unknown kernel operation '+name);
    }
    function capture(name,args,mode){
        if(name==='CopyBuffer'){
            storage.copyBuffer(args[0],args[1],true);
            return [name,args.slice()];
        }
        if(name==='SetBufferData'||name==='SetComputeBufferData')
            return ['SetBufferBytes',storage.transfer(args[0],false,args.slice(1),mode,true)];
        return null;
    }
    function execute(name,args,image){
        const [x,a,b,c,d,e]=args;
        switch(name){
            case 'SetBufferBytes':storage.requireBuffer(x).data.set(a,b);x.owner?.commit(b,a.length);return;
            case 'SetBufferCounterValue':case 'SetComputeBufferCounterValue':
                return storage.call(x.$type,'SetCounterValue',x,[a]);
            case 'CopyBuffer':return storage.copyBuffer(x,a);
            case 'CopyCounterValue':return storage.copyCounter(x,a,b);
            case 'SetGlobalBuffer':return property('Shader',name,null,args);
            case 'SetGlobalConstantBuffer':return property('Shader',name,null,[a,x,b,c]);
            case 'SetComputeTextureParam':return shader('SetTexture',x,[a,b,image(c),d,e]);
            case 'SetComputeBufferParam':return shader('SetBuffer',x,[a,b,c]);
            case 'SetComputeConstantBufferParam':return shader('SetConstantBuffer',x,[a,b,c,d]);
            case 'DispatchCompute':return shader(typeof b==='number'?'Dispatch':'DispatchIndirect',x,args.slice(1));
            case 'SetComputeParamsFromMaterial':{
                const v=variant(x,kernel(x,a));
                for(const slot of v.slots){
                    if(slot.kind==='b'){
                        const rec=b.values['$buffer:'+slot.name];
                        if(rec)kernel(x,a).bound.set(slot.name,rec);
                    }else if(slot.kind==='t'||slot.kind==='w'){
                        const t=S.visual.call('Material','GetTexture',b,[slot.name]);
                        if(t)shader('SetTexture',x,[a,slot.name,t]);
                    }else if(slot.kind==='c')for(const field of slot.fields){
                        const get=field.columns>1?'GetMatrix':field.rows>1?'GetVector':field.type==='f'?'GetFloat':'GetInt';
                        x.values.set(field.key,S.visual.call('Material',get,b,[field.key]));
                    }
                }
                return;
            }
        }
        return shader(name.replace('Compute','').replace(/Param(s?)$/,'$1'),x,args.slice(1));
    }
    return {command,execute,capture,asset,shader,property,supported,storage,images,dispatch,variant};
}
