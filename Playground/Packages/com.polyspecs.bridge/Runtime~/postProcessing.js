// Unity's scene volume stack is distinct from the game's spatial bounds
// and from file-system volumes. Keep the defaults immutable between views.
function polyPostProcessing(M,S){
    const R='Rendering.',U=R+'Universal.',profile=R+'VolumeProfile',volume=R+'Volume',
        stackType=R+'VolumeStack',base=R+'VolumeComponent',managerType=R+'VolumeManager';
    const info=S.doc.post,schemas=info.components,keys=Object.keys(schemas);
    const registry=new Set(),manager={$type:managerType,stack:null};
    const {copy,clamp}=M;
    const assetType=t=>t===profile||!!schemas[t];
    const parameterTypes=new Set(['VolumeParameter','VolumeParameter`1','EnumParameter`1','TextureCurveParameter',
        'NoInterpTextureParameter','NoInterpRenderTextureParameter','NoInterpCubemapParameter','MaterialParameter',
        'BoolParameter','LayerMaskParameter','RenderingLayerMaskParameter','TextureParameter','Texture2DParameter',
        'Texture3DParameter','RenderTextureParameter','CubemapParameter','FloatRangeParameter'].map(k=>R+k));
    for(const kind of ['Int','Float','Vector2','Vector3','Vector4','Color']){
        for(const mode of kind==='Int'||kind==='Float'?['','Min','Max','Clamped']:['']){
            parameterTypes.add(R+mode+kind+'Parameter');
            parameterTypes.add(R+'NoInterp'+mode+kind+'Parameter');
        }
    }
    for(const type of keys)for(const field of schemas[type].$keys)parameterTypes.add(schemas[type][field].$type);
    const handles=t=>t===curveType||assetType(t)||t===volume||t===stackType||t===managerType||t===base||
        parameterTypes.has(t);
    const fail=(m,t='InvalidOperationException')=>{throw S.exception(m,'System.'+t)};
    const dead=o=>!o||o.$dead;
    const custom=info.parameters?polyVolumePrograms(S,schemas,info.parameters,fail,value):null;
    const curveType=R+'TextureCurve';
    function invalidateCurve(c){
        c.looping=null;c.dirty=true;c.revision=(c.revision||0)+1;
    }
    function copyCurve(c){
        return {$type:curveType,curve:S.curves.call('AnimationCurve','.ctor',null,[c.curve.keys]),
            loop:c.loop,range:c.range,zero:c.zero,length:c.length};
    }
    function sample(c,t){
        const keys=c.curve.keys;
        c.length=keys.length;
        if(!keys.length)return c.zero;
        if(!c.loop||keys.length===1)return S.curves.evaluate(c.curve,t);
        if(!c.looping){
            const first=keys[0],last=keys[keys.length-1];
            c.looping=S.curves.call('AnimationCurve','.ctor',null,[keys]);
            S.curves.call('AnimationCurve','AddKey',c.looping,[{...last,time:last.time-c.range}]);
            S.curves.call('AnimationCurve','AddKey',c.looping,[{...first,time:first.time+c.range}]);
        }
        return S.curves.evaluate(c.looping,t);
    }
    function curveCall(name,c,args){
        const [a,b,loop,ref]=args;
        if(name==='.ctor'){
            const bounds=S.get(ref);
            return {$type:curveType,curve:S.curves.call('AnimationCurve','.ctor',null,[Array.isArray(a)?a:a.keys]),
                loop,zero:b,length:Array.isArray(a)?a.length:a.keys.length,range:Math.hypot(bounds.x,bounds.y)};
        }
        switch(name){
            case 'get_length':return c.length||0;
            case 'get_Item':return S.curves.call('AnimationCurve',name,c.curve,args);
            case 'Evaluate':return sample(c,a);
            case 'SetDirty':return invalidateCurve(c);
            case 'Dispose':case 'Release':
                if(c.texture)S.pixels.destroy(c.texture);
                c.texture=null;return;
            case 'GetTexture':{
                let t=c.texture;
                if(!t||t.$dead){
                    t=c.texture=S.pixels.call('.ctor',null,[128,1,15,false,true]);
                    t.name='CurveTexture';t.wrap=1;t.filter=1;c.dirty=true;
                }
                if(c.dirty){
                    const texels=[];
                    for(let i=0;i<128;i++)texels.push(M.color(sample(c,i/128),0,0,0));
                    S.pixels.call('SetPixels',t,[texels]);
                    S.pixels.apply(t,false,false);c.dirty=false;
                }
                return t;
            }
            case 'AddKey':case 'MoveKey':case 'RemoveKey':case 'SmoothTangents':{
                const index=S.curves.call('AnimationCurve',name,c.curve,name==='MoveKey'?[a,S.get(b)]:args);
                if(name!=='AddKey'||index>=0)invalidateCurve(c);
                return index;
            }
        }
        fail('Unsupported TextureCurve operation '+name);
    }
    const lanes=['master','red','green','blue','hueVsHue','hueVsSat','satVsSat','lumVsSat'];
    function curveTable(owner,previous){
        if(!owner)return null;
        const tracks=lanes.map(k=>owner[k].value);
        if(previous&&tracks.every((c,i)=>c===previous.tracks[i]&&(c?.revision||0)===previous.revisions[i]))return previous;
        // Two RGBA rows with high bytes, then two with low bytes. Bilinear
        // sampling is linear in each byte, including at a carry boundary.
        const data=new Uint8Array(4*128*4);
        for(let j=0;j<8;j++){
            const c=tracks[j];
            for(let i=0;i<128;i++){
                const x=c?.table?c.table[i]:c?sample(c,i/128):j<4?i/128:.5;
                const bytes=Math.round(clamp(x*.25+.25,0,1)*65535);
                const start=(j<4?0:512)+i*4+(j%4);
                data[start]=bytes>>8;data[start+1024]=bytes&255;
            }
        }
        return {tracks,revisions:tracks.map(c=>c?.revision||0),data};
    }
    function validLookup(x){
        const t=x.texture?.value,size=info.lutSize;
        return !!size&&!!t&&!t.$dead&&!t.sRGB&&t.width===size*size&&t.height===size&&
            (t.$type==='Texture2D'||t.$type==='RenderTexture'&&t.dimension===2);
    }
    function value(v){
        return v==null||typeof v!=='object'||v.$type===curveType||v.$asset||v.$type==='Texture2D'||v.$type==='RenderTexture'?v:copy(v);
    }
    const short=t=>t.slice(t.lastIndexOf('.')+1);
    const stepped=t=>t.startsWith('NoInterp')||!/^(?:(?:Min|Max|Clamped)?(?:Float|Int)|FloatRange|Vector[234]|Color)Parameter$/.test(t);
    function lerp(p,x,y,t){
        const kind=short(custom?custom.nativeKind(p):p.$type);
        if(stepped(kind)||x==null||y==null)return value(t>0?y:x);
        if(typeof x==='number'){
            const n=x+(y-x)*t;
            return kind.endsWith('IntParameter')?Math.trunc(n):n;
        }
        const out=copy(x);
        for(const k of x.r!==undefined?'rgba':'xyzw')if(k in x)out[k]=x[k]+(y[k]-x[k])*t;
        return out;
    }
    function write(p,v){
        if(typeof v==='number'){
            if(p.min!==undefined)v=Math.max(p.min,v);
            if(p.max!==undefined)v=Math.min(p.max,v);
        }
        p.value=value(v);
        if(p.$type.endsWith('FloatRangeParameter')){
            p.value.x=Math.max(p.min,v.x);p.value.y=Math.min(p.max,v.y);
        }
    }
    function parameter(type,args){
        const p={$type:type,value:value(args[0]),overrideState:+!!args[args.length-1]},kind=short(type);
        if(kind.includes('Clamped')||kind.includes('FloatRange')){p.min=args[1];p.max=args[2]}
        else if(kind.includes('Min'))p.min=args[1];
        else if(kind.includes('Max'))p.max=args[1];
        if(kind.endsWith('ColorParameter')){
            const full=args.length>=5;
            p.hdr=full?+!!args[1]:0;p.showAlpha=full?+!!args[2]:1;p.showEyeDropper=full?+!!args[3]:1;
        }
        if(kind==='TextureParameter')p.dimension=args.length===3?args[1]:2;
        if(kind==='BoolParameter')p.displayType=args.length===3?args[1]:0;
        return p;
    }
    function parameterCall(type,name,p,args){
        const [a,b,c]=args;
        switch(name){
            case '.ctor':{
                const fresh=parameter(type,args);
                return custom?custom.construct(p,fresh):fresh;
            }
            case 'OnEnable':case 'OnDisable':case 'Release':return;
            case 'GetValue':return custom?custom.read(p):value(p.value);
            case 'get_value':return value(p.value);
            case 'set_value':return write(p,a);
            case 'Override':if(custom)custom.flag(p,true);else p.overrideState=1;p.value=value(a);return;
            case 'SetValue':p.value=value(a.value);return;
            case 'Interp':p.value=lerp({$type:type},a,b,c);return;
            case 'get_overrideState':return p.overrideState;
            case 'set_overrideState':p.overrideState=+!!a;return;
            case 'Clone':return {...p,value:value(p.value)};
            case 'op_Explicit':return value(a.value);
            case 'op_Inequality':case 'op_Equality':case 'Equals':{
                const x=name==='Equals'?p:a,y=name==='Equals'?a?.value:b;
                const equal=!!x&&(x.value===y||x.value&&y&&typeof y==='object'&&
                    Object.keys(x.value).every(k=>x.value[k]===y[k]));
                return +(name==='op_Inequality'?!equal:!!equal);
            }
        }
        fail('Unsupported volume parameter operation '+type+'.'+name);
    }
    function setup(c){
        const schema=schemas[c.$type];
        if(!schema)return;
        if(schema.$paths){custom.fields(c);return}
        const list=c.parameters=[];
        for(const key of schema.$keys)list.push(c[key]||(c[key]=S.decode(schema[key])));
        c.displayName=c.displayName||'';
    }
    function create(type,original,stack=false){
        if(schemas[type]?.$paths)return S.createAsset(type,original,true);
        const c={$type:type,$asset:true,$clone:true,name:original?original.name+'(Clone)':''};
        if(type===profile){
            c.components=original?original.components.slice():[];
        }else{
            const schema=schemas[type];
            if(!schema)fail('Volume component was not included: '+type);
            c.active=original?.active??schema.active;
            for(const key of schema.$keys){
                const src=original?.[key];
                c[key]=src?{...src,value:src.value?.$type===curveType?copyCurve(src.value):value(src.value)}:S.decode(schema[key]);
            }
            setup(c);
        }
        if(!stack&&S.resources)S.resources.register(c);
        return c;
    }
    function override(c,state,t){
        if(custom)custom.valid(c,state);
        const list=c.parameters,target=state.parameters;
        for(let i=0;i<list.length;i++){
            const param=list[i];
            if(custom){custom.mix(target[i],param,t,lerp);continue}
            if(!param.overrideState)continue;
            const p=target[i];
            p.overrideState=1;
            p.value=lerp(p,p.value,param.value,t);
        }
    }
    function setOverrides(c,on){
        for(const p of c.parameters)if(custom)custom.flag(p,on);else p.overrideState=+!!on;
    }
    function profileCall(name,x,args,generic){
        if(name==='get_isDirty')return +(!!x.$dirty);
        if(name==='set_isDirty'){x.$dirty=(x.$dirty&2)|(+!!args[0]);return}
        if(name==='Reset'){x.$dirty|=2;return}
        const components=x.components;
        const type=generic&&args.length<2?generic:args[0];
        const derived=name.includes('SubclassOf');
        const match=c=>!!c&&!c.$dead&&(derived?c.$type!==type&&(type===base||type==='ScriptableObject'||type==='Object'||S.matches(c,type)):c.$type===type);
        const i=components.findIndex(match);
        switch(name){
            case 'Add':{
                if(i>=0)fail('Component already exists in the volume');
                const c=create(type);
                setOverrides(c,args[generic?0:1]);
                components.push(c);components.$version=(components.$version||0)+1;x.$dirty|=2;
                return c;
            }
            case 'Has':case 'HasSubclassOf':return +(i>=0);
            case 'Remove':
                if(i>=0){components.splice(i,1);components.$version=(components.$version||0)+1;x.$dirty|=2}
                return;
            case 'TryGet':case 'TryGetSubclassOf':
                S.write(args[args.length-1],i<0?null:components[i]);return +(i>=0);
            case 'TryGetAllSubclassOf':{
                const out=args[1],before=out.length;
                for(const item of components)if(match(item))out.push(item);
                if(out.length!==before)out.$version=(out.$version||0)+1;
                return +(out.length!==before);
            }
        }
        fail('Unknown volume profile method '+name);
    }
    function attach(n,row){
        const list=n.volumes||(n.volumes=[]);
        const type=row?.effects==null?volume:'Rendering.PostProcessing.PostProcessVolume';
        const v=n.components[type]?{$node:n,$type:type}:S.attach(n,type);
        if(row?.effects!=null)v.effects=row.effects;
        list.push(v);v.$priority=0;
        v.isGlobal=+(row?.isGlobal!==false);v.weight=row?.weight??1;
        v.blendDistance=row?.blendDistance??0;v.priority=row?.priority??0;
        v.$enabled=row?.enabled!==false;
        v.sharedProfile=v.local=null;
        v.colliders=[];
        if(!row)activate(v,S.active(n));
        return v;
    }
    function gather(v){
        const list=v.colliders;
        list.length=0;
        for(const shape of v.$node.shapes||[])if(!shape.d2)list.push(shape.component);
    }
    function snapshot(n){
        // Unity serializes sharedProfile. Volume.profile is a lazy,
        // per-instance clone and must not leak into the new component.
        return n.volumes.map(c=>({isGlobal:!!c.isGlobal,enabled:!!c.$enabled,weight:c.weight,
            priority:c.priority,blendDistance:c.blendDistance,sharedProfile:c.sharedProfile,effects:c.effects}));
    }
    function hydrate(n,remap){
        for(let i=0;i<n.volumes.length;i++){
            const v=n.volumes[i];
            const row=n.raw.postVolumes[i];
            v.sharedProfile=row.sharedProfile??S.decode(row.profile??null,remap);
            gather(v);
        }
    }
    function volumeCall(name,x,a){
        switch(name){
            case 'get_profile':
                if(dead(x.local)){
                    const p=x.local=create(profile);
                    if(!dead(x.sharedProfile)){
                        p.name=x.sharedProfile.name;
                        for(const c of x.sharedProfile.components)if(!dead(c))p.components.push(create(c.$type,c));
                    }
                }
                return x.local;
            case 'set_profile':x.local=a;return;
            case 'get_isGlobal':return x.isGlobal;
            case 'set_isGlobal':x.isGlobal=+!!a;if(!a)gather(x);return;
            case 'HasInstantiatedProfile':return +!dead(x.local);
            case 'get_colliders':return x.colliders;
            case 'UpdateColliders':return gather(x);
        }
        fail('Unknown volume method '+name);
    }
    const stores=new Set();
    let original,defaults,defaultSlots;
    function dispose(stack){
        if(!stack||!stack.isValid)return;
        for(const c of Object.values(stack.components)){
            if(schemas[c.$type]?.$paths)S.freeAsset(c);
            else c.$dead=true;
        }
        stack.components=Object.create(null);
        stack.slots.length=0;
        stack.isValid=0;
        stores.delete(stack);
        const i=cached.indexOf(stack);
        if(i>=0)cached.splice(i,1);
    }
    function allocate(remember=true){
        const components=Object.create(null),slots=[];
        for(const key of keys){
            const c=components[key]=create(key,null,true);
            slots.push(...c.parameters);
        }
        const stack={$type:stackType,components,slots,isValid:1,initial:true};
        if(remember)stores.add(stack);
        return stack;
    }
    function blend(stack,p,t){
        if(dead(p))return;
        for(const c of p.components){
            if(dead(c)||!c.active)continue;
            const target=stack.components[c.$type];
            if(target){
                const method=schemas[c.$type].$override;
                if(method!=null)S.run(method,[c,target,t]);
                else override(c,target,t);
            }
        }
    }
    function resetDefaults(){
        if(custom&&defaults)dispose(defaults);
        defaults=allocate(false);
        defaultSlots=defaults.slots;
        blend(defaults,manager.globalDefaultProfile,1);
        blend(defaults,manager.qualityDefaultProfile,1);
        for(const p of manager.customDefaultProfiles)blend(defaults,p,1);
        for(const stack of stores)stack.initial=true;
    }
    function initialize(assets){
        for(const c of assets)if(schemas[c.$type])setup(c);
        manager.globalDefaultProfile=info.global?S.decode(info.global):null;
        manager.qualityDefaultProfile=info.quality?S.decode(info.quality):null;
        manager.customDefaultProfiles=[];
        manager.stack=original=allocate();
        manager.isInitialized=1;
        resetDefaults();
    }
    function prepare(stack){
        if(!stack?.isValid)fail('The volume stack was disposed','ObjectDisposedException');
        for(let i=0;i<stack.slots.length;i++){
            const c=stack.slots[i];
            if(custom){
                if(!defaultSlots[i]||c.$type!==defaultSlots[i].$type)fail('Volume stack and defaults use different parameters');
                custom.restore(c,defaultSlots[i],stack.initial);
                continue;
            }
            if(!c.overrideState&&!stack.initial)continue;
            c.overrideState=0;
            c.value=value(defaultSlots[i].value);
        }
        stack.initial=false;
    }
    // Unity caches one sorted volume list per exact layer mask. Writing
    // priority does not invalidate a list until Volume.Update. Registration
    // and removal invalidate the matching layer lists immediately.
    const masks=new Map();
    function invalidate(layer){
        for(const [mask,items] of masks)if(mask&(1<<layer))items.dirty=true;
    }
    function register(item){
        if(registry.has(item))return;
        registry.add(item);
        item.$layer=item.$node.layer;
        for(const [mask,list] of masks)if(mask&(1<<item.$layer)){
            list.push(item);list.dirty=true;
        }
    }
    function unregister(item){
        if(!registry.delete(item))return;
        for(const [mask,list] of masks){
            const i=list.indexOf(item);
            if(i>=0){list.splice(i,1);list.dirty=true}
        }
    }
    function activate(item,on){
        if(on&&item.$enabled&&!item.$node.prefab&&!item.$dead){
            if(!registry.has(item)){register(item);gather(item)}
        }else unregister(item);
    }
    function detach(item){
        unregister(item);
        item.$dead=true;
        const n=item.$node;
        n.volumes.splice(n.volumes.indexOf(item),1);
        const peer=n.volumes.find(v=>v.$type===item.$type);
        if(peer)n.components[item.$type]=peer;
        else delete n.components[item.$type];
    }
    function tick(){
        for(const item of registry){
            if(item.$node.dead||item.$dead){unregister(item);continue}
            if(item.$layer!==item.$node.layer){
                unregister(item);register(item);
            }
            if(item.$priority!==item.priority){
                item.$priority=item.priority;
                invalidate(item.$layer);
            }
        }
    }
    function sorted(mask){
        let result=masks.get(mask);
        if(!result){
            if(masks.size>=256)masks.delete(masks.keys().next().value);
            result=[];
            for(const item of registry)if(mask&(1<<item.$node.layer))result.push(item);
            result.dirty=true;
            masks.set(mask,result);
        }
        if(result.dirty&&result.length>1)result.sort((a,b)=>a.priority-b.priority);
        result.dirty=false;
        return result;
    }
    function localWeight(volume,point,factor=1){
        let nearest=Infinity;
        for(const c of volume.colliders){
            if(dead(c)||!c.shape?.enabled||c.$node.dead)continue;
            const q=S.call('Collider','ClosestPoint',c,[point]);
            const x=point.x-q.x,y=point.y-q.y,z=point.z-q.z;
            nearest=Math.min(nearest,(x*x+y*y+z*z)*factor);
            if(!nearest)break;
        }
        const range=volume.blendDistance*volume.blendDistance;
        return nearest>range?-1:range>0?1-nearest/range:1;
    }
    function reference(v){return !dead(v.local)?v.local:v.sharedProfile}
    function update(stack,trigger,mask){
        if(!manager.isInitialized)return;
        prepare(stack);
        const point=trigger?.$node?S.world(trigger.$node).p:null;
        for(const v of sorted(mask)){
            if(v.effects!=null||v.weight<=0||!v.isGlobal&&!point)continue;
            const p=reference(v);
            if(dead(p))continue;
            const t=v.isGlobal?1:localWeight(v,point);
            if(t>=0)blend(stack,p,clamp(v.weight,0,1)*t);
        }
    }
    // URP returns a camera stack to a LIFO pool when it is cleared.
    // Standalone stacks obtained from VolumeManager have explicit disposal.
    const cached=[];
    function assign(data,next){
        const old=data.volumeStack;
        if(next==null&&old?.isValid&&!cached.includes(old))cached.push(old);
        else if(next){
            const i=cached.indexOf(next);
            if(i>=0)cached.splice(i,1);
        }
        data.volumeStack=next;
    }
    function release(n){
        if(n.universal)assign(n.universal,null);
        if(n.volumes)for(const item of n.volumes)unregister(item);
    }
    function manual(node,data){
        if(!data.volumeStack?.isValid)data.volumeStack=cached.pop()||allocate();
        update(data.volumeStack,data.volumeTrigger||node.components.Transform,data.volumeLayerMask);
    }
    const classic=info.classic?polyImageEffects(M,S,info.classic,sorted,localWeight,compose):null;
    let atProbe=null;
    function exposure(stack){
        if(!info.fixedExposure)return 0;
        const ev=stack.components[U+'ExposureVolume']?.fixedExposure?.value??0;
        return Math.max(-126,Math.min(126,ev));
    }
    function probeExposure(n){
        if(!info.fixedExposure||!manager.isInitialized)return 0;
        if(!atProbe)atProbe=allocate();
        update(atProbe,n.components.Transform,n.universal?.volumeLayerMask??1);
        return exposure(atProbe);
    }
    function camera(n){
        if(classic&&n.imageLayer){
            n.projection.post=classic.camera(n);
            return;
        }
        const data=n.universal;
        if(S.cameras.automatic(data)){
            manager.stack=original;
            update(original,data?.volumeTrigger||n.components.Transform,data?.volumeLayerMask??1);
        }else{
            if(!data.volumeStack?.isValid)manual(n,data);
            manager.stack=data.volumeStack;
        }
        if(info.fixedExposure)n.projection.fixedExposure=exposure(manager.stack);
        n.projection.post=info.color&&data?.renderPostProcessing?uniforms(manager.stack,n):null;
    }
    function managerCall(name,args,generic){
        const [a,b,c]=args;
        switch(name){
            case 'get_instance':return manager;
            case 'get_isInitialized':return manager.isInitialized;
            case 'get_stack':return manager.stack;
            case 'set_stack':manager.stack=a;return;
            case 'get_baseComponentTypes':case 'get_baseComponentTypeArray':return keys.slice();
            case 'get_globalDefaultProfile':case 'get_qualityDefaultProfile':case 'get_customDefaultProfiles':
                return manager[name.slice(4)];
            case 'GetVolumeComponentDefaultState':return defaults.components[a]||null;
            case 'CreateStack':return allocate();
            case 'DestroyStack':return dispose(a);
            case 'ResetMainStack':manager.stack=original;return;
            case 'SetGlobalDefaultProfile':manager.globalDefaultProfile=a;return resetDefaults();
            case 'SetQualityDefaultProfile':manager.qualityDefaultProfile=a;return resetDefaults();
            case 'SetCustomDefaultProfiles':manager.customDefaultProfiles=(a||[]).slice();return resetDefaults();
            case 'OnVolumeProfileChanged':case 'OnVolumeComponentChanged':return resetDefaults();
            case 'Register':register(a);return;
            case 'Unregister':unregister(a);return;
            case 'GetVolumes':return sorted(a).slice();
            case 'IsComponentActiveInMask':return +!!masks.get(a)?.some(v=>!!reference(v)?.components.some(c=>c.$type===generic&&c.active));
            case 'Update':return args.length===3?update(a,b,c):update(manager.stack,a,b);
        }
        fail('Unknown volume manager method '+name);
    }
    function call(t,name,x,args,generic,param){
        const a=args[0];
        if(t===curveType)return curveCall(name,x,args);
        if(t===R+'TextureCurveParameter'&&name==='Release')return curveCall(name,x.value,[]);
        if(t===U+'ColorLookup'&&name==='ValidateLUT')return +validLookup(x);
        if(t===managerType)return managerCall(name,args,generic);
        if(t===profile)return profileCall(name,x,args,generic);
        if(t===volume)return volumeCall(name,x,a);
        if(t===stackType){
            if(name==='get_isValid')return x.isValid;
            if(name==='GetComponent')return x.components[generic||a]||null;
            if(name==='Dispose')return dispose(x);
        }
        if(t===base||schemas[t]){
            switch(name){
                case '.ctor':x.active=1;x.displayName=null;return;
                case 'set_displayName':x.displayName=a;return;
                case 'OnEnable':case 'OnDisable':case 'OnDestroy':case 'Release':return custom?.on(x,name);
                case 'get_parameters':return x.parameters;
                case 'get_displayName':return x.displayName;
                case 'Override':return override(x,a,args[1]);
                case 'SetAllOverridesTo':return setOverrides(x,a);
                case 'AnyPropertiesIsOverridden':return +x.parameters.some(p=>custom?custom.read(p,'overrideState'):p.overrideState);
                case 'IsActive':return +isActive(x);
            }
            fail('Unknown volume override '+t+'.'+name);
        }
        return parameterCall(t,name,x,args);
    }
    function isActive(x){
        const current=k=>x[k]?.value;
        switch(short(x.$type)){
            case 'ChromaticAberration':case 'Vignette':case 'MotionBlur':case 'Bloom':case 'ScreenSpaceLensFlare':return current('intensity')>0;
            case 'LensDistortion':return current('intensity')!==0&&(current('xMultiplier')>0||current('yMultiplier')>0);
            case 'PaniniProjection':return current('distance')>0;
            case 'FilmGrain':return current('intensity')>0&&(current('type')!==10||!!current('texture'));
            case 'Tonemapping':case 'DepthOfField':return current('mode')!==0;
            case 'ColorCurves':return true;
            case 'ColorLookup':return current('contribution')>0&&validLookup(x);
        }
        const schema=schemas[x.$type];
        for(const k of schema.$keys){
            const a=current(k),b=S.decode(schema[k].value);
            if(typeof a!=='object'||!a){if(a!==b)return true}
            else if(Object.keys(a).some(i=>a[i]!==b[i]))return true;
        }
        return false;
    }
    // All values here are per camera, after layer filtering and volume
    // blending. The fragment shader works on linear light before display.
    function linear(x){
        return x<=.04045?x/12.92:x>=1?Math.pow(x,2.2):Math.pow((x+.055)/1.055,2.4);
    }
    function balance(temp,tint){
        const x=.31271-temp*(temp<0?.1:.05)/65;
        const y=2.87*x-3*x*x-.27509507+tint*.05/65,X=x/y,Z=(1-x-y)/y;
        return [.949237/(.7328*X+.4296-.1624*Z),1.03542/(-.7036*X+1.6975+.0061*Z),1.08728/(.003*X+.0136+.9834*Z)];
    }
    function wheel(v,mode){
        const rgb=[linear(v.x),linear(v.y),linear(v.z)];
        if(mode===0)return rgb.map(x=>Math.max(0,x+v.w*(v.w<0?1:4)));
        const mean=.2126729*rgb[0]+.7151522*rgb[1]+.072175*rgb[2];
        return rgb.map(x=>{
            const f=(x-mean)*(mode===1?.15:.8)+v.w;
            return mode===1?f:mode===2?1/Math.max(.001,1+f):1+f;
        });
    }
    function uniforms(stack,n){
        const parts=stack.components;
        if(!parts[U+'ColorAdjustments'])return null;
        const tone=parts[U+'Tonemapping'],lens=parts[U+'LensDistortion'],vig=parts[U+'Vignette'];
        const channels=parts[U+'ChannelMixer'],grade=parts[U+'ColorAdjustments'];
        const white=parts[U+'WhiteBalance'],wheels=parts[U+'LiftGammaGain'],areas=parts[U+'ShadowsMidtonesHighlights'];
        const split=parts[U+'SplitToning'],bloom=parts[U+'Bloom'],grain=parts[U+'FilmGrain'];
        const pano=parts[U+'PaniniProjection'],lookup=parts[U+'ColorLookup'],active=isActive(lookup);
        const mix={};
        for(const channel of ['red','green','blue'])for(const tap of ['Red','Green','Blue']){
            const k=channel+'Out'+tap+'In';
            mix[k]=channels[k].value;
        }
        return compose(n,{
            filter:grade.colorFilter.value,tone:tone.mode.value,mix,curves:parts[U+'ColorCurves'],
            exposure:Math.pow(2,grade.postExposure.value),contrast:grade.contrast.value,saturation:grade.saturation.value,
            hue:grade.hueShift.value,temperature:white.temperature.value,tint:white.tint.value,
            center:vig.center.value,edge:vig.color.value,vignette:vig.intensity.value,smoothness:vig.smoothness.value,
            rounded:vig.rounded.value,roundness:1,
            shadows:areas.shadows.value,midtones:areas.midtones.value,highlights:areas.highlights.value,
            ranges:[areas.shadowsStart.value,areas.shadowsEnd.value,areas.highlightsStart.value,areas.highlightsEnd.value],
            lift:wheels.lift.value,gamma:wheels.gamma.value,gain:wheels.gain.value,
            dark:split.shadows.value,bright:split.highlights.value,split:split.balance.value,splitOn:isActive(split),
            offsetX:2*lens.center.value.x-1,offsetY:2*lens.center.value.y-1,fx:lens.xMultiplier.value,fy:lens.yMultiplier.value,
            amount:lens.intensity.value,scale:lens.scale.value,lensOn:isActive(lens),
            chromatic:parts[U+'ChromaticAberration'].intensity.value,grain:grain.intensity.value,response:grain.response.value,
            threshold:bloom.threshold.value,bloom:bloom.intensity.value,scatter:bloom.scatter.value,limit:bloom.clamp.value,
            glow:bloom.tint.value,knee:.5,panini:pano.distance.value,crop:pano.cropToFit.value,
            lookup:active?lookup.texture.value.id:null,contribution:active?lookup.contribution.value:0
        });
    }
    // Shared Lens shader layout for built-in and SRP camera pipelines.
    function compose(n,p){
        const {mix,filter,dark,bright,edge,amount}=p;
        const theta=M.rad*Math.min(160,Math.max(Math.abs(amount)*160,1.6));
        const data=[
            // Skip a lossy round-trip through the color cube when
            // the original camera only uses lens and screen effects.
            p.exposure,1+p.contrast*.01,1+p.saturation*.01,p.grade===false?2:1,
            linear(filter.r),linear(filter.g),linear(filter.b),p.hue/360,
            ...balance(p.temperature,p.tint),p.tone,
            p.center.x,p.center.y,p.vignette*3,p.smoothness*5,
            edge.r,edge.g,edge.b,+!!p.rounded
        ];
        for(const channel of ['red','green','blue'])data.push(mix[channel+'OutRedIn']*.01,
            mix[channel+'OutGreenIn']*.01,mix[channel+'OutBlueIn']*.01,0);
        data.push(...wheel(p.shadows,0),0,...wheel(p.midtones,0),0,...wheel(p.highlights,0),0,
            ...p.ranges,...wheel(p.lift,1),0,...wheel(p.gamma,2),0,...wheel(p.gain,3),0,
            dark.r,dark.g,dark.b,p.split*.01,bright.r,bright.g,bright.b,+p.splitOn,
            p.offsetX,p.offsetY,Math.max(p.fx,.0001),Math.max(p.fy,.0001),
            theta,2*Math.tan(theta*.5),1/p.scale,p.lensOn?amount:0,
            p.chromatic*.05,p.grain,p.response,p.grain?S.time.frameCount%256:0,
            linear(p.threshold),p.bloom,p.scatter,p.limit);
        const c=p.glow,r=linear(c.r),g=linear(c.g),b=linear(c.b),l=r*.21267+g*.71515+b*.07218;
        if(l>0)data.push(r/l,g/l,b/l,0);else data.push(1,1,1,0);
        const d=p.panini;
        if(d>0){
            const aspect=S.cameras.call('get_pixelWidth',n,[])/Math.max(1,S.cameras.call('get_pixelHeight',n,[]));
            const half=aspect*Math.tan(M.rad*.5*S.cameras.call('get_fieldOfView',n,[]));
            const fit=(1+d)/(1+d*Math.hypot(1,half));
            data.push(d,half,1+p.crop*(fit-1),0);
        }else data.push(0,0,1,0);
        data[87]=2*p.knee-1;
        // SRP leaves alpha alone. A positive exponent selects the
        // Built-in stack's rounded vignette and its edge alpha rule.
        data[91]=p.classic?1+5*(1-p.roundness):0;
        const old=n.projection.post;
        data.lookup=p.lookup;
        data.amount=p.contribution;
        data.curves=p.grade===false?null:curveTable(p.curves,old?.curves);
        return old&&old.curves===data.curves&&old.amount===data.amount&&old.lookup===data.lookup&&old.length===data.length&&old.every((v,i)=>v===data[i])?old:data;
    }
    return {classic,custom,handles,call,probeExposure,assetType,create,attach,activate,detach,tick,hydrate,initialize,camera,manual,dispose,assign,release,snapshot};
}
