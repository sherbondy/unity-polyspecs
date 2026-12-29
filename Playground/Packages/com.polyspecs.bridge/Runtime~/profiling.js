// CPU markers are measured on the Lens update thread. No synthetic GPU,
// memory, renderer, or GC counters. The catalog is private to this mount.
function polyRecorders(M,S,stamp,reportStage){
    const ns='Unity.Profiling.',low=ns+'LowLevel.Unsafe.ProfilerRecorder';
    const markers=new Map(),names=new Map(),categories=new Map(),alias=new Map();
    const legacy=new Map(),running=new Set(),enabled=new Set();
    const colors=[[123,158,5,255],[52,136,167,255],[46,204,113,255],[122,123,30,255],[204,112,0,255],[90,178,188,255],[80,160,93,255],[113,66,183,255],[162,66,183,255],[136,40,7,255],[114,104,12,255],[197,162,6,255],[178,25,76,255],[100,100,100,191],[97,73,133,255],[78,201,176,255],[78,201,240,255]];
    const bad=(reason='Recorder is not initialized',type='InvalidOperationException')=>{throw S.exception(reason,'System.'+type)};
    const assign=(type,target,data)=>{
        const v={$type:type,$struct:true,...data};
        if(target?.$ref)S.write(target,v);
        else if(target)Object.assign(target,v);
        return v;
    };
    const byId=new Map(),disabled=new Set();
    function category(name,id=categories.size+64,color=1){
        if(!name)bad('Expected a category name','ArgumentException');
        if(!categories.has(name)){
            if(id>=65535)bad('Profiler category capacity reached');
            const cat={$type:ns+'ProfilerCategory',$struct:true,name,id,color,m_CategoryId:id};
            categories.set(name,cat);byId.set(id,cat);
        }
        return categories.get(name);
    }
    const catId=c=>c?.m_CategoryId??c?.id??0;
    function registered(c){
        const cat=byId.get(catId(c));
        if(!cat)bad('Argument should be a valid category','ArgumentException');
        return cat;
    }
    function controls(name,args){
        const [c,on]=args;
        switch(name){
            case 'GetCategoriesCount':return categories.size;
            case 'GetAllCategories':{
                if(!c)bad('categories','NullReferenceException');
                const count=c.$buffer?S.buffers.count(c):c.length;
                let i=0;
                for(const cat of categories.values()){
                    if(i>=count)break;
                    if(c.$buffer)S.buffers.put(c,i,M.copy(cat));
                    else c[i]=M.copy(cat);
                    i++;
                }
                return;
            }
            case 'IsCategoryEnabled':return +!disabled.has(registered(c).id);
            case 'SetCategoryEnabled':{
                const id=registered(c).id;
                if(on)disabled.delete(id);
                else disabled.add(id);
                return;
            }
        }
        bad('Unknown profiler category operation','NotSupportedException');
    }
    for(const [prop,name,id,color] of [
        ["Render","Render",0,0],
        ["Scripts","Scripts",1,1],
        ["Gui","Gui",4,3],
        ["Physics","Physics",5,4],
        ["Physics2D","Physics2D",33,3],
        ["PhysicsCore2D","Physics Core 2D",42,4],
        ["U2D","U2D",39,14],
        ["UIToolkit","UI Toolkit",40,14],
        ["Animation","Animation",6,5],
        ["Ai","Ai",7,3],
        ["Audio","Audio",8,6],
        ["Video","Video",11,3],
        ["Particles","Particles",12,3],
        ["Lighting","Lighting",13,9],
        ["Network","Network",14,3],
        ["Loading","Loading",15,3],
        ["Vr","Vr",22,3],
        ["Input","Input",30,16],
        ["Memory","Memory",23,12],
        ["VirtualTexturing","Virtual Texturing",31,3],
        ["FileIO","FileIO",25,3],
        ["Internal","Internal",24,13],
        ["PlayerLoop","PlayerLoop",20,3]
    ])alias.set(prop,category(name,id,color));
    function register(name,cat=alias.get('Scripts'),flags=2){
        name=String(name??'');
        if(names.has(name))return names.get(name);
        const entry={id:markers.size+1,name,cat:registered(cat),flags,active:new Set()};
        markers.set(entry.id,entry);names.set(name,entry);
        if(legacy.has(name))entry.legacy=legacy.get(name);
        return entry;
    }
    const main=register('Main Thread',alias.get('Internal'),8);
    const player=register('PlayerLoop',alias.get('PlayerLoop'),8);
    const stages={
        Update:register('Update.ScriptRunBehaviourUpdate',alias.get('PlayerLoop'),0),
        LateUpdate:register('PreLateUpdate.ScriptRunBehaviourLateUpdate',alias.get('PlayerLoop'),0),
        FixedUpdate:register('FixedUpdate.ScriptRunBehaviourFixedUpdate',alias.get('PlayerLoop'),0),
        Render:register('PolySpecs.SceneSync',alias.get('Render'),0),
        Planar:register('PolySpecs.Physics2D',alias.get('Physics2D'),0),
        Spatial:register('PolySpecs.Physics3D',alias.get('Physics'),0),
        Core2D:register('PolySpecs.PhysicsCore2D',alias.get('PhysicsCore2D'),0),
        Motion:register('PolySpecs.Animation',alias.get('Animation'),0),
        Input:register('PolySpecs.Input',alias.get('Input'),0),
        UI:register('PolySpecs.UI',alias.get('Gui'),0),
        Hands:register('PolySpecs.Interaction',alias.get('Vr'),0),
        Navigation:register('PolySpecs.Navigation',alias.get('Ai'),0),
        Effects:register('PolySpecs.Effects',alias.get('Particles'),0)
    };
    const fill=(list,fn)=>{
        if(list){list.length=0;list.$version=(list.$version||0)+1;for(const m of markers.values())list.push(fn(m))}
        return markers.size;
    };
    const handle=m=>({$type:low+'Handle',$struct:true,key:m?.id||0});
    // The legacy API shares an enabled flag by stat name, including when
    // Recorder.Get precedes the first marker. Sampler.Get only sees live names.
    function subscribe(name){
        if(!name)bad('A stat name is required','ArgumentException');
        if(!legacy.has(name)){
            const meter={enabled:true,last:0,count:0,sum:0,hits:0};
            legacy.set(name,meter);enabled.add(meter);
            const current=names.get(name);
            if(current)current.legacy=meter;
        }
        return legacy.get(name);
    }
    const record=(m,ns)=>{
        // The profiler's category switch hides samples from the
        // timeline. An explicit recorder attached to a live marker
        // continues collecting independently of that switch.
        const meter=m.legacy;
        if(meter?.enabled){meter.sum+=ns;meter.hits++}
        if(m?.active.size)for(const r of m.active){
            if(r.gpu)continue;
            if(r.sum){r.current+=ns;r.calls++}
            else append(r,ns,1);
        }
    };
    const fromKey=x=>markers.get(x?.key)||names.get(x?.label);
    function sampler(type,name,x,a,b){
        const m=fromKey(x);
        switch(name){
            case 'Create':return {$type:type,key:register(a,undefined,b?258:2).id};
            case 'Get':return {$type:type,key:names.get(a)?.id||0};
            case 'get_isValid':return +!!m;
            case 'get_name':return m?.name??null;
            case 'GetRecorder':return {$type:'Profiling.Recorder',meter:m?subscribe(m.name):null};
            case 'GetNames':return fill(a,e=>e.name);
        }
    }
    function recorder(type,name,x,a){
        const r=x?.meter;
        switch(name){
            case 'Get':return {$type:type,meter:subscribe(a)};
            case 'get_isValid':return +!!r;
            case 'get_enabled':if(!r)bad();return +r.enabled;
            case 'set_enabled':
                if(!r)bad();
                if(r.enabled!==!!a){
                    r.enabled=!!a;
                    r.last=r.count=r.sum=r.hits=0;
                    if(a)enabled.add(r);else enabled.delete(r);
                }
                return;
            case 'get_sampleBlockCount':return r?.count||0;
            case 'get_elapsedNanoseconds':return r?.last||0;
            case 'get_gpuElapsedNanoseconds':case 'get_gpuSampleBlockCount':return 0;
            // All recorded CPU callbacks run on the same thread.
            case 'FilterToCurrentThread':case 'CollectFromAllThreads':return;
        }
    }
    function append(r,value,count){
        if(!r.capacity)return;
        if(r.cursor===r.capacity){
            if(!r.wrap){deactivate(r);return}
            r.wrapped=true;r.cursor=0;
        }
        r.data[r.cursor++]={$type:ns+'ProfilerRecorderSample',$struct:true,value,count};
        if(!r.wrap&&r.cursor===r.capacity)deactivate(r);
    }
    const last=r=>r.data[r.cursor-1]?.value||0;
    function commit(r){
        append(r,r.current,r.calls);
        r.current=r.calls=0;
    }
    function reset(r){
        r.cursor=r.current=r.calls=0;
        r.wrapped=false;r.data.length=0;
    }
    function activate(r){
        if(r.on)return;
        r.on=true;running.add(r);
        r.marker?.active.add(r);
    }
    function deactivate(r){
        r.on=false;running.delete(r);
        r.marker?.active.delete(r);
    }
    function create(args,start){
        let [src,capacity=1,options=24]=args;
        let marker,cat,label;
        if(typeof src==='string'&&typeof args[1]==='string'||src?.$type===ns+'ProfilerCategory'){
            cat=typeof src==='string'?src:registered(src).name;
            if(args.length===5){
                label=S.pointers.readString(args[1],0,args[2]);capacity=args[3];options=args[4];
            }else [,label,capacity=1,options=24]=args;
        }else if(typeof src==='string')label=src;
        else {
            marker=fromKey(src);
            if(!marker)bad('Invalid profiler handle','ArgumentException');
            label=marker.name;
        }
        if(!label||capacity<0)bad('Invalid recorder arguments','ArgumentException');
        if(!(options&20))bad('A marker requires frame summation or thread-local collection','NotSupportedException');
        marker=marker||names.get(label);
        if(cat&&marker?.cat.name!==cat)marker=null;
        const r={marker,cat,label,capacity,sum:!!(options&16),wrap:!!(options&8),
            gpu:!!(options&64),on:false,data:[]};
        reset(r);
        if(start||options&1)activate(r);
        return r;
    }
    function sample(type,name,target,x,args){
        if(name==='.ctor'||name==='StartNew')
            return assign(type,target,{meter:create(args,name==='StartNew')});
        const [a,b]=args,r=x?.meter;
        if(name==='get_Valid')return +!!(r?.marker&&!r.dead);
        if(name==='Dispose'){
            if(r&&!r.dead){deactivate(r);reset(r);r.dead=true}
            return;
        }
        if(!r||r.dead)bad();
        switch(name){
            case 'get_DataType':return 4;
            case 'get_UnitType':return 1;
            case 'Start':activate(r);return;
            case 'Stop':if(r.on){if(r.sum)commit(r);deactivate(r)}return;
            case 'Reset':deactivate(r);reset(r);return;
            case 'get_CurrentValue':case 'get_CurrentValueAsDouble':return r.current;
            case 'get_LastValue':case 'get_LastValueAsDouble':return last(r);
            case 'get_Capacity':return r.capacity;
            case 'get_Count':return r.cursor;
            case 'get_IsRunning':return +r.on;
            case 'get_WrappedAround':return +r.wrapped;
            case 'GetSample':
                if(!Number.isInteger(a)||a<0||a>=r.data.length)bad('Invalid sample index','IndexOutOfRangeException');
                return M.copy(r.data[a]);
            // Count is the write cursor, while bulk reads expose all
            // occupied slots in storage order, even after wraparound.
            case 'ToArray':return r.data.map(M.copy);
            case 'CopyTo':{
                if(!a)bad('A sample list is required','ArgumentNullException');
                const size=r.data.length;
                if(args.length===3){
                    if(!Number.isInteger(b)||b<0)bad('destSize','ArgumentOutOfRangeException');
                    const amount=Math.min(size,b);
                    // The player lays out value, count and reference value as
                    // three int64 fields in each ProfilerRecorderSample.
                    S.pointers.check(a,amount*24,true);
                    for(let i=0;i<amount;i++){
                        const row=r.data[i];
                        const address=S.pointers.add(a,i*24);
                        S.pointers.store(address,'Int64',row.value);
                        S.pointers.store(S.pointers.add(address,8),'Int64',row.count);
                        S.pointers.store(S.pointers.add(address,16),'Int64',row.refValue??0);
                    }
                    if(args[2])reset(r);
                    return amount;
                }
                a.length=0;a.$version=(a.$version||0)+1;
                for(let i=0;i<size;i++)a.push(M.copy(r.data[i]));
                if(b)reset(r);
                return;
            }
        }
    }
    function call(type,name,target,args){
        const [a,b]=args,x=S.get(target);
        if(type==='Profiling.Recorder')return recorder(type,name,x,a);
        if(type==='Profiling.CustomSampler'||type==='Profiling.Sampler')return sampler(type,name,x,a,b);
        if(type===ns+'ProfilerRecorder')return sample(type,name,target,x,args);
        if(type===ns+'ProfilerRecorderSample')return name==='get_Count'?x?.count||0:x?.value||0;
        if(type===low+'Handle'){
            if(name==='get_Valid')return +!!fromKey(x);
            if(name==='GetAvailable'){if(!a)bad('Provide a handle list','ArgumentNullException');fill(a,handle);return}
            const entry=fromKey(a);
            if(!entry)bad('Invalid profiler handle','ArgumentException');
            return {$type:low+'Description',$struct:true,key:entry.id};
        }
        if(type===low+'Description'){
            const entry=fromKey(x);
            switch(name){
                case 'get_Flags':return entry?.flags||0;
                case 'get_DataType':return entry?4:0;
                case 'get_UnitType':return entry?1:0;
                case 'get_Category':return M.copy(entry?.cat||alias.get('Render'));
                case 'get_Name':return entry?.name||'';
                case 'get_NameUtf8Len':return polyUtf8(entry?.name||'').length;
            }
        }
        if(type===ns+'ProfilerCategory'){
            if(name==='.ctor')return assign(type,target,category(a,undefined,b));
            if(name==='op_Implicit')return catId(a);
            if(name==='get_Name'||name==='ToString')return registered(x).name;
            if(name==='get_Color')return M.color(...(colors[registered(x).color]||colors[1]));
            return M.copy(alias.get(name.slice(4)));
        }
        throw Error('Unhandled profiler call '+type+'.'+name);
    }
    function finish(dt){
        record(main,dt);record(player,dt);
        for(const r of enabled){
            r.last=r.sum;r.count=r.hits;r.sum=r.hits=0;
        }
        for(const r of running){
            if(!r.marker){
                const m=names.get(r.label);
                if(!m||r.cat&&m.cat.name!==r.cat)continue;
                r.marker=m;m.active.add(r);
            }
            if(r.sum&&!r.gpu)commit(r);
        }
    }
    return {register,record,call,finish,controls,
        command(key){
            if(typeof key==='string')return names.get(key)||register(key,alias.get('Render'),0);
            if(!key)bad('sampler','ArgumentNullException');
            const value=fromKey(key);
            if(!value)bad('Invalid profiler marker','ArgumentException');
            return value;
        },
        sampling:m=>!disabled.has(m.cat.id),
        start(phase){
            const m=stages[phase];
            if(m)m.at=(m.active.size||m.legacy?.enabled||reportStage&&!disabled.has(m.cat.id))?stamp():-1;
        },
        end(phase){
            const m=stages[phase];
            if(!m||!(m.at>=0))return;
            const ns=Math.max(0,stamp()-m.at);
            m.at=-1;
            record(m,ns);
            if(disabled.has(m.cat.id))return;
            reportStage?.(phase,ns);
        }};
}
