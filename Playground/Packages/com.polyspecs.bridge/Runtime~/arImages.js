// AR Foundation image libraries are immutable authoring assets. A runtime
// library owns an independent list. Keep the tracking source separate from
// XRReferenceImage.texture, which Unity may omit from the player.
function polyARImages(M,S,C){
    const V=C.values,{ar,sub,value,guid,compose,fromGuid,status,result}=V,{copy,v2}=M;
    const asset=sub+'XRReferenceImageLibrary',runtime=sub+'RuntimeReferenceImageLibrary';
    const mutable=sub+'MutableRuntimeReferenceImageLibrary',iterator=mutable+'+Enumerator';
    const reference=sub+'XRReferenceImage',job=sub+'AddReferenceImageJobState',iface=sub+'IReferenceImageLibrary';
    const subsystem=sub+'XRImageTrackingSubsystem',manager=ar+'ARTrackedImageManager',tracked=ar+'ARTrackedImage';
    const types=new Set([iface,asset,runtime,mutable,iterator,reference,job,subsystem,manager,tracked]);
    const libraries=new Map(),provider=C.host.images,limit=10;
    const available=()=>!!provider&&provider.available!==false;
    const fail=(name,message)=>{throw S.exception(message,'System.'+name+'Exception')};
    const invalid=message=>fail('InvalidOperation',message);
    const id=item=>compose(item.m_SerializedGuid).id;
    const empty=S.guids.value();
    function zero(type){
        if(type===reference)return value(type,{m_SerializedGuid:guid(),m_SerializedTextureGuid:guid(),
            m_Size:v2(),m_SpecifySize:0,m_Name:null,m_Texture:null,m_MovingImageType:0});
        if(type===job)return state(null,0,0);
        if(type===iterator)return value(type,{m_Library:null,m_Index:0});
    }
    function describe(d){
        const ready=available();
        Object.assign(d,{requiresPhysicalImageDimensions:true,supportsMovingImages:ready,
            supportsRuntimeLibrary:ready,supportsMutableLibrary:ready,supportsImageValidation:false});
    }
    function initialize(c,raw){
        if(c.rows){
            c.imageLibrary=null;c.serialized=null;c.requestedMaxNumberOfMovingImages=raw.moving??0;
            c.markers=new Map();
        }else{
            c.size=v2();c.referenceImage=zero(reference);c.sourceImageId=copy(empty);
        }
    }
    const assetLibrary=(name,libraryId,rows,moving=0,data=null)=>({
        $type:asset,$asset:true,name,guid:S.guids.value(libraryId),movingImageType:moving,rows,
        entries:S.collections.create('List',rows.map(row=>row.ref)),data
    });
    function library(key){
        let item=libraries.get(key);
        if(item)return item;
        const spec=S.doc.ar.libraries?.[key];
        if(!spec)invalid('Unknown reference image library '+key);
        item=assetLibrary(spec.name,spec.guid,spec.images.map(image=>{
            const ref=value(reference,{m_SerializedGuid:fromGuid(S.guids.value(image.guid)),
                m_SerializedTextureGuid:fromGuid(S.guids.value(image.textureGuid)),
                m_Size:v2(...image.size),m_SpecifySize:+image.specifySize,m_Name:image.name,
                m_Texture:image.keep?S.visual.texture(image.texture):null,m_MovingImageType:image.movingImageType||0});
            return {ref,texture:image.texture};
        }),spec.movingImageType,spec.data);
        libraries.set(key,item);
        return item;
    }
    function dataStore(x){
        if(x.store)return x.store;
        const map=S.collections.create('Dictionary',null,false,'System.String');
        if(x.data){
            const codec=polyByteText(S);
            for(const [key,encoded] of x.data){
                const bytes=S.boxes.tag(Array.from(codec.binary(encoded)),'System.Byte[]');
                S.collections.call('System.Collections.Generic.Dictionary`2','Add',map,[key,bytes]);
            }
        }
        return x.store=map;
    }
    function fromSpan(span,moving){
        const start=span['<Start>k__BackingField'],count=span['<Count>k__BackingField'];
        const list=span.m_List,rows=[];
        for(let i=0;i<count;i++){
            S.step();
            const j=i+start;
            const ref=copy(list==null?S.buffers.get(span.m_NativeArray,j):
                Array.isArray(list)?list[j]:S.collections.call('System.Collections.Generic.IReadOnlyList`1','get_Item',list,[j]));
            rows.push({ref,texture:ref.m_Texture?.id});
        }
        return assetLibrary('',null,rows,moving);
    }
    function index(lib,i){
        const rows=lib.rows;
        if(!Number.isInteger(i)||i<0||i>=rows.length)fail(lib.$type===asset?'IndexOutOfRange':'ArgumentOutOfRange','Image index is outside of the library.');
        return copy(rows[i].ref);
    }
    // Fail before swapping libraries so failed requests preserve live tracking.
    function validate(rows){
        if(rows.length>limit)return -9;
        const ids=new Set();
        for(const row of rows){
            const ref=row.ref,key=id(ref),size=ref.m_Size;
            if(key===empty.id||ids.has(key)||!ref.m_SpecifySize||!dimensions(size)||!row.texture&&!row.pixels)return -5;
            ids.add(key);
        }
        return 0;
    }
    const dimensions=size=>size&&size.x>0&&size.y>0&&Number.isFinite(size.x)&&Number.isFinite(size.y);
    function make(source){
        if(source!=null&&source.$type!==asset)return result(-5,null);
        const rows=source?source.rows.slice():[],code=validate(rows);
        if(code)return result(code,null);
        return result(0,{$type:mutable,rows});
    }
    function bind(c,source){
        c.serialized=source;
        if(!available())return;
        const r=make(source);
        if(r.value)swap(c,r.value);
        else provider.warn?.('Image library '+source.name+' rejected ('+r.status.statusCode+').');
    }
    function apply(c,lib){
        if(!lib||lib.$type!==mutable)return -5;
        if(!available()||c.subsystem.destroyed||c.$dead)return -3;
        const code=validate(lib.rows);
        if(code)return code;
        return swap(c,lib);
    }
    function asyncLibrary(c,source,token,assign){
        const task=S.awaits.make(true);
        if(token?.owner?.canceled){
            const error=S.exception('The operation was canceled.','System.OperationCanceledException');
            error.token=token;S.awaits.finish(task,null,error);
        }else{
            let r=available()&&!c.subsystem.destroyed&&!c.$dead?make(source):result(-3,null);
            if(assign&&r.value){
                const code=apply(c,r.value);
                if(code)r=result(code,null);
                else c.serialized=source;
            }
            S.awaits.finish(task,r,null);
        }
        return task;
    }
    // A native marker belongs to the camera. Two enabled managers may
    // use the same source, but must never parent or sample each other's
    // trackable, nor register two copies of that marker with the camera.
    const live=new Map();
    function fits(c,rows){
        if(!live.size)return rows.length<=limit;
        const used=new Set(rows);
        for(const [row,slot] of live)if(slot.refs>1||!c.markers.has(row))used.add(row);
        return used.size<=limit;
    }
    function stop(handle){
        try{handle?.close()}catch(err){provider.warn?.('Cannot close a marker: '+err.message)}
    }
    function drop(m){
        for(const [row,binding] of m.markers){
            if(binding.slot&&!--binding.slot.refs){
                live.delete(row);stop(binding.slot.handle);
            }
            binding.slot=null;
        }
    }
    function release(m){
        drop(m);
        for(const c of Array.from(m.rows.values()))C.remove(c);
        m.markers.clear();m.blocked=false;
    }
    function swap(c,lib){
        if(c.imageLibrary===lib)return 0;
        if(lib&&C.enabled(c)&&!fits(c,lib.rows))return -9;
        release(c);c.imageLibrary=lib;
        return 0;
    }
    function detach(c){
        const b=c.imageBinding;
        if(b?.target===c)b.target=null;
        c.imageBinding=null;
    }
    function limited(c){
        if(c&&c.trackingState===2){c.trackingState=1;C.update(c)}
    }
    function suspend(m){
        drop(m);
        for(const c of m.rows.values())limited(c);
    }
    function pause(){
        for(const m of C.managers)if(m.markers)suspend(m);
    }
    function reset(){
        for(const m of C.managers)if(m.markers)release(m);
    }
    function activate(m){
        const rows=m.imageLibrary.rows;
        if(m.markers.size===rows.length&&(!rows.length||m.markers.get(rows[0])?.slot))return true;
        if(!fits(m,rows)){
            suspend(m);
            if(!m.blocked)provider.warn?.('Active image libraries exceed the ten-marker Lens limit.');
            m.blocked=true;
            return false;
        }
        m.blocked=false;
        for(const row of rows){
            let b=m.markers.get(row);
            if(!b){b={target:null,slot:null};m.markers.set(row,b)}
            if(!b.slot){
                let slot=live.get(row);
                if(!slot){slot={refs:0,handle:undefined};live.set(row,slot)}
                b.slot=slot;slot.refs++;
            }
        }
        return true;
    }
    function sample(row,slot){
        if(slot.handle===null)return null;
        try{
            if(slot.handle===undefined)slot.handle=provider.open(row);
            return slot.handle?.read()||null;
        }catch(error){
            stop(slot.handle);slot.handle=null;
            provider.warn?.('Cannot track '+row.ref.m_Name+': '+error.message);
            return null;
        }
    }
    function sync(m,row,b,pose){
        if(!pose){limited(b.target);return}
        let c=b.target;
        const size=pose.size||row.ref.m_Size;
        if(!c){
            C.spawn(m,pose,item=>{
                b.target=item;item.imageBinding=b;
                item.sourceImageId=compose(row.ref.m_SerializedGuid);
                item.referenceImage=copy(row.ref);
                item.trackingState=2;item.size=copy(size);
            });
        }else{
            C.setPose(c,pose);c.trackingState=2;c.size=copy(size);C.update(c);
        }
    }
    function running(m){
        return !!(m.imageLibrary&&C.enabled(m)&&!m.subsystem.destroyed);
    }
    function tick(on){
        if(!on||!available()||!C.tracking()){pause();return}
        // Release disabled libraries first so a handoff at the limit can
        // succeed within one frame, regardless of component order.
        for(const m of C.managers)if(m.markers&&!running(m))suspend(m);
        for(const m of C.managers)if(m.markers&&running(m))activate(m);
        for(const [row,slot] of live)slot.pose=sample(row,slot);
        for(const m of C.managers)if(m.markers&&running(m)&&!m.blocked){
            for(const [row,b] of m.markers)sync(m,row,b,b.slot?.pose);
        }
    }
    // Jobs are synchronous in the Lens runtime. A successful add means
    // that the library owns its own copy of the input, not a feature-quality
    // prediction. Lens exposes tracking, not a marker validation API.
    const formats=[4,3,5,14,63]; // RGBA32, RGB24, ARGB32, BGRA32, R8
    function state(lib,handle,code){
        return value(job,{m_Library:lib,m_Handle:handle,code,
            '<jobHandle>k__BackingField':S.jobs.done(0)});
    }
    function add(lib,bytes,pixels,format,ref,deps){
        const count=S.buffers.count(bytes),{x:width,y:height}=pixels;
        if(!count)fail('Argument','imageBytes does not contain any bytes.');
        if(id(ref)!==empty.id)fail('Argument','referenceImage.guid must be empty.');
        if(!ref.m_Name)fail('ArgumentNull','referenceImage.name');
        if(ref.m_SpecifySize&&ref.m_Size.x<=0)fail('ArgumentOutOfRange','referenceImage.size');
        if(!formats.includes(format))invalid('Unsupported image tracking texture format.');
        if(width<=0||height<=0)fail('ArgumentOutOfRange','Image dimensions must be positive.');
        if(!ref.m_SpecifySize||!dimensions(ref.m_Size))fail('Argument','Image markers require a physical size.');
        if(lib.rows.length>=limit)invalid('A Lens can use at most ten image markers.');
        for(const m of C.managers)if(m.imageLibrary===lib&&running(m)&&!fits(m,[...lib.rows,{}]))
            invalid('Active image libraries exceed the ten-marker Lens limit.');
        const length=width*height,stride=format===3?3:format===63?1:4;
        if(length>4194304)fail('ArgumentOutOfRange','Image upload exceeds 16 MiB.');
        if(count<length*stride)fail('Argument','Image data is shorter than its pixel dimensions.');
        if(deps)S.jobs.handle('Complete',copy(deps),[]);
        const rgba=new Uint8Array(length*4);
        const src=S.buffers.check(bytes).data,start=bytes.start||0;
        const read=src.loadItem?i=>src.loadItem(start+i):i=>src[start+i];
        for(let i=0,j=0;i<length;i++,j+=4){
            const k=stride*i;
            if(format===63){
                rgba[j]=rgba[j+1]=rgba[j+2]=read(k);rgba[j+3]=255;
            }else if(format===5){
                rgba[j]=read(k+1);rgba[j+1]=read(k+2);rgba[j+2]=read(k+3);rgba[j+3]=read(k);
            }else{
                rgba[j]=read(k+(format===14?2:0));rgba[j+1]=read(k+1);
                rgba[j+2]=read(k+(format===14?0:2));rgba[j+3]=format===3?255:read(k+3);
            }
        }
        const item=copy(ref);
        item.m_SerializedGuid=fromGuid(S.guids.call('NewGuid',null,[]));
        lib.rows.push({ref:item,pixels:{width,height,rgba}});
        return state(lib,0,2);
    }
    function structCall(type,name,x,a,b){
        const iter=type===iterator;
        const hash=h=>h==null?0:S.boxes.hash(h);
        const equal=(l,r)=>{
            if(r?.$box)r=r.value;
            return r?.$type===type&&l.m_Library===r.m_Library&&
                (iter?l.m_Index===r.m_Index:l.m_Handle===r.m_Handle);
        };
        switch(name){
            case 'MoveNext':return +(++x.m_Index<x.m_Library.rows.length);
            case 'get_Current':return index(x.m_Library,x.m_Index);
            case 'Dispose':return;
            case 'get_jobHandle':return copy(x['<jobHandle>k__BackingField']);
            case 'get_status':return x.code;
            case 'AsIntPtr':return x.m_Handle;
            case 'op_Explicit':return a.m_Handle;
            case 'ToString':return '(handle: '+x.m_Handle+', status: '+(x.code===2?'Success':'None')+')';
            case 'GetHashCode':return iter?(Math.imul(hash(x.m_Library),486187739)+x.m_Index)|0:
                (Math.imul(x.m_Handle,486187739)+hash(x.m_Library))|0;
            case 'Equals':return +equal(x,a);
            case 'op_Equality':return +equal(a,b);
            case 'op_Inequality':return +!equal(a,b);
        }
        throw Error(type+'.'+name);
    }
    function matches(x,type){
        if(x?.$type===asset)return type===iface||type==='ScriptableObject'||type==='Object'||
            type==='System.Collections.IEnumerable'||type==='System.Collections.Generic.IEnumerable`1';
        if(x?.$type===mutable)return type===iface||type===runtime;
        return false;
    }
    function call(type,name,target,args){
        const x=S.get(target),[a,b]=args;
        if(type===iterator||type===job)return structCall(type,name,x,a,b);
        if(type===manager||type===subsystem){
            const c=type===manager?x:x.manager;
            switch(name){
                case 'get_referenceLibrary':return c.imageLibrary||c.serialized;
                case 'get_imageLibrary':return c.imageLibrary;
                case 'set_imageLibrary':case 'set_referenceLibrary':{
                    if(a==null){
                        if(running(c))fail(type===manager?'InvalidOperation':'ArgumentNull','Cannot clear an active image library.');
                        c.serialized=null;swap(c,null);return;
                    }
                    const serialized=a.$type===asset;
                    if(serialized&&type===manager&&!available()){c.serialized=a;return}
                    const r=serialized?make(a):result(0,a);
                    if(!r.value||apply(c,r.value))invalid('Cannot activate this reference image library.');
                    c.serialized=serialized?a:null;return;
                }
                case 'TrySetReferenceLibrary':{
                    const code=apply(c,a);
                    if(!code)c.serialized=null;
                    return status(code);
                }
                case 'CreateRuntimeLibrary':{
                    if(!available()||c.$dead||c.subsystem.destroyed)invalid('No image tracking subsystem is available.');
                    const r=make(a);
                    if(!r.value)invalid('Cannot create an image library ('+r.status.statusCode+').');
                    return r.value;
                }
                case 'TryCreateRuntimeLibraryAsync':case 'TrySetReferenceLibraryAsync':
                    return asyncLibrary(c,a,b,name==='TrySetReferenceLibraryAsync');
                case 'get_requestedMaxNumberOfMovingImages':return c.requestedMaxNumberOfMovingImages;
                case 'set_requestedMaxNumberOfMovingImages':c.requestedMaxNumberOfMovingImages=a;return;
                case 'get_currentMaxNumberOfMovingImages':
                    return available()&&c.requestedMaxNumberOfMovingImages>0?1:0;
            }
        }
        switch(name){
            case 'get_referenceImage':return copy(x.referenceImage);
            case 'get_size':return copy(x.size);
            case 'get_extents':return v2(x.size.x*.5,x.size.y*.5);
            case 'Create':return fromSpan(a,b);
            case 'get_dataStore':return dataStore(x);
            case 'get_count':return x.rows.length;
            case 'get_Item':return index(x,a);
            case 'get_guid':return copy(x.guid);
            case 'get_movingImageType':return x.movingImageType;
            case 'indexOf':return x.rows.findIndex(row=>id(row.ref)===id(a));
            case 'GetEnumerator':return x.$type===asset?
                S.collections.call('System.Collections.Generic.List`1','GetEnumerator',x.entries,[]):
                value(iterator,{m_Library:x,m_Index:-1});
            case 'get_supportsValidation':return 0;
            case 'get_supportedTextureFormatCount':return formats.length;
            case 'GetSupportedTextureFormatAt':
                if(a<0||a>=formats.length)fail('ArgumentOutOfRange','Invalid texture format index.');
                return formats[a];
            case 'IsTextureFormatSupported':return +formats.includes(a);
            case 'ScheduleAddImageWithValidationJob':return add(x,...args);
        }
        throw Error(type+'.'+name);
    }
    return {handles:t=>types.has(t),matches,call,zero,describe,initialize,bind,library,available,
        tick,detach,pause,reset,release,close:reset};
}
