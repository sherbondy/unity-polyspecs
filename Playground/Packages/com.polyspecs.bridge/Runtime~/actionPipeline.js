// Compile the serialized Input System expressions once per action. These are
// named operations with numeric parameters, never evaluated JavaScript.
function polyActionPipeline(M,S,settings,control,read,magnitude,available,processors,parameters,resolvePaths,composites,interactions,equal,hasMouse,atDefault){
    // A nonzero raw value can be the exact device default, e.g. a
    // normalized byte axis centered at 127. Use the actual state bytes
    // when deciding whether initial checks or action events can fire.
    function strengthOf(c,v){
        const size=magnitude(v);
        return size&&atDefault?.(c)?0:size;
    }
    const {v,v2,clamp,len}=M;
    function parse(text){
        if(!text||typeof text!=='string'||text.length>4096)return [];
        const chain=[],pattern=/([a-z0-9_.+-]+)\s*(?:\(([^()]*)\))?\s*(?:[,;]|$)/ig;
        let match;
        while((match=pattern.exec(text))){
            const p=Object.create(null);
            p.name=match[1].toLowerCase();
            for(const arg of (match[2]||'').split(',')){
                const pair=arg.trim().toLowerCase().split('='),key=pair[0].trim();
                if(!key||key==='name')continue;
                const raw=(pair[1]||'true').trim(),x=raw==='true'?1:raw==='false'?0:Number(raw);
                if(Number.isFinite(x))p[key]=x;
            }
            chain.push(p);
        }
        return chain;
    }
    function deadzone(x,p){
        const lo=p.min||settings.defaultDeadzoneMin,hi=p.max||settings.defaultDeadzoneMax;
        return polyDeadzone(x,lo,hi,v2);
    }
    function normalize(value,min,max,zero){
        zero=Math.max(zero,min);
        if(value===min)return min<zero?-1:0;
        if(min<zero&&value<zero)return (value-zero)/(zero-min);
        return (value-zero)/(max-zero);
    }
    function prepare(text){
        const chain=parse(text);
        if(processors)for(const p of chain)processors.configure(p);
        return chain;
    }
    function process(chain,value,control){
        for(const p of chain){
            if(p.custom&&typeof p.custom==='object'){value=processors.apply(p.custom,value,control);continue}
            if(settings.compensateForScreenOrientation&&value?.z!==undefined&&
                p.name===(value.w!==undefined?'compensaterotation':'compensatedirection')){
                value=M.orientSensor(S.screen.orientation,value);
                continue;
            }
            if(typeof value==='number'){
                switch(p.name){
                    case 'axisdeadzone':value=deadzone(value,p);break;
                    case 'clamp':value=clamp(value,p.min??0,p.max??0);break;
                    case 'invert':value=-value;break;
                    case 'normalize':{
                        value=normalize(value,p.min??0,p.max??0,p.zero??0);break;
                    }
                    case 'scale':value*=p.factor??1;break;
                }
            }else if(value&&value.x!==undefined&&value.w===undefined){
                const three=value.z!==undefined;
                if(p.name==='stickdeadzone'&&!three)value=deadzone(value,p);
                else if(p.name===(three?'normalizevector3':'normalizevector2')){
                    const d=len(value),factor=d>1e-6?1/d:0;
                    value=three?v(value.x*factor,value.y*factor,value.z*factor):v2(value.x*factor,value.y*factor);
                }else if(p.name===(three?'scalevector3':'scalevector2')){
                    const x=value.x*(p.x??1),y=value.y*(p.y??1);
                    value=three?v(x,y,value.z*(p.z??1)):v2(x,y);
                }else if(p.name===(three?'invertvector3':'invertvector2')){
                    const x=p.invertx===0?value.x:-value.x,y=p.inverty===0?value.y:-value.y;
                    value=three?v(x,y,p.invertz===0?value.z:-value.z):v2(x,y);
                }
            }
        }
        return value;
    }
    function expand(path,action){
        const devices=action?.map?S.actions?.bindings?.devices(action.map):null;
        const resolved=resolvePaths?.(path,devices);
        if(resolved)return resolved;
        if(!/^<touchscreen>\/touch\*(?:\/|$)/i.test(path))return [path];
        return Array.from({length:10},(_,i)=>path.replace('*',String(i)));
    }
    function compile(a,prior){
        // Device changes re-resolve paths without reinitializing surviving
        // controls. Preserve the running interaction, processor state and
        // pass-through history for each exact (binding, control) pair.
        const result=[],bindings=a.bindings;
        const previous=prior&&new Map();
        if(prior)for(const e of prior){
            if(!previous.has(e.binding))previous.set(e.binding,new Map());
            previous.get(e.binding).set(e.c,e);
        }
        const accepts=b=>!S.actions?.bindings||S.actions.bindings.accepts(a,b);
        if(parameters)parameters.begin(a);
        for(let i=0;i<bindings.length;i++){
            const b=bindings[i];
            if(b.part)continue;
            const old=previous?.get(b),source=old?.values().next().value;
            const entry=source?(b.composite?source:{binding:b,pipe:source.pipe,interactions:source.interactions,managed:source.managed}):
                {binding:b,pipe:prepare(b.processors).concat(prepare(a.processors)),
                interactions:parse(b.interaction).concat(parse(a.interaction)).filter(p=>
                    interactions?interactions.configure(p)||p.name==='sector':/^(press|tap|slowtap|hold|multitap|sector)$/.test(p.name))};
            if(interactions&&entry.interactions.length){
                entry.managed=entry.interactions.every(p=>!!p.state);
                if(!entry.managed&&entry.interactions.some(p=>p.state))
                    throw S.exception('Separate a sector and timed interactions into different bindings.','System.NotSupportedException');
            }
            if(!source&&b.composite){
                entry.composite=parse(b.composite)[0];
                if(entry.composite&&composites)composites.configure(entry.composite);
            }
            if(parameters){
                if(entry.composite)parameters.remember(a,b,[entry.composite]);
                parameters.remember(a,b,entry.interactions);
                parameters.remember(a,b,entry.pipe);
            }
            if(b.composite){
                const parts=entry.parts;
                entry.parts=[];
                entry.complexity=1;
                while(i+1<bindings.length&&bindings[i+1].part){
                    const part=bindings[++i];
                    // Shortcut resolution counts part bindings. One part
                    // can resolve to any number of connected controls.
                    ++entry.complexity;
                    if(!part.path||!accepts(part))continue;
                    const pipe=parts?.find(p=>p.binding===part)?.pipe||prepare(part.processors);
                    if(parameters)parameters.remember(a,part,pipe);
                    for(const path of expand(part.path,a)){
                        const c=control(path,a);
                        entry.parts.push(parts?.find(p=>p.binding===part&&p.c===c)||
                            {binding:part,key:part.part.toLowerCase(),c,pipe});
                    }
                }
                if(!entry.composite)continue;
                if(entry.composite.custom?.h)composites.setup(entry,a,process);
            }else if(b.path&&accepts(b)){
                for(const path of expand(b.path,a)){
                    const c=control(path,a);
                    result.push(old?.get(c)||{...entry,c});
                }
                continue;
            }
            else continue;
            result.push(entry);
        }
        // A PassThrough without explicit interactions bypasses magnitude
        // arbitration. Each binding keeps its own change history.
        if(a.kind===2&&result.length&&result.every(e=>e.c&&!e.interactions.length))result.forward=true;
        return result;
    }
    const isButton=c=>c.device==='keyboard'||/(press(ed)?|touched|activated|button|click|touch|firm|tip)$/.test(c.name)||/^button/.test(c.name);
    // Buttons ignore unchanged controls that were already down at Enable().
    // This filter belongs to one action. A second action may opt in to an
    // initial state check on the same device.
    function arm(a,reset=false){
        a.initialPending=!reset&&a.wantsInitialStateCheck;
        a.initial=null;
        if(!reset&&a.wantsInitialStateCheck)return;
        if(!a.plan)a.plan=compile(a);
        function remember(c){
            // A virtual device may already be present before this binding
            // is enabled. External frames only arrive after activation.
            if(!reset&&S.time.frameCount===0&&!c.sourceDevice?.$local)return;
            if(!available(c))return;
            const v=read(c,a);
            if(!strengthOf(c,v))return;
            if(!a.initial)a.initial=new Map();
            a.initial.set(c,v);
        }
        for(const entry of a.plan){
            if(entry.c)remember(entry.c);
            else for(const part of entry.parts)remember(part.c);
        }
    }
    function idle(a,c,raw){
        if(!a.initial?.has(c))return false;
        const v=a.initial.get(c);
        if(raw===v||raw&&v&&typeof v==='object'&&typeof raw==='object'&&
            v.x===raw.x&&v.y===raw.y&&v.z===raw.z&&v.w===raw.w&&v.isTracked===raw.isTracked)return true;
        a.initial.delete(c);if(!a.initial.size)a.initial=null;
        return false;
    }
    function composite(entry,previous,action){
        const spec=entry.composite,kind=spec.name,parts=Object.create(null);
        const custom=spec.custom?.h;
        let used=null,strongest=-1,changed=null;
        for(const p of entry.parts){
            const c=p.c;
            if(!available(c))continue;
            const raw=read(c,action);
            if(idle(action,c,raw))continue;
            if(custom&&!equal(p.previous,raw)){
                if(p.previous!==undefined||strengthOf(c,raw)>0)changed=changed||c;
                p.previous=raw;
            }
            // Custom ReadValue reads and processes each part itself. A second
            // processor call here would duplicate player side effects.
            const value=spec.custom?.h?raw:process(p.pipe,raw,p.c),d=strengthOf(c,value),part=parts[p.key];
            if(!spec.custom?.h&&(!part||d>part.d||d===part.d&&c===previous))parts[p.key]={value,d,c};
            if(d>strongest||d===strongest&&c===previous){strongest=d;used=c}
        }
        if(!used)return null;
        if(custom){
            const result=composites.sample(entry,used,strongest);
            if(result?.unmeasured){
                // There is no distance to compare across these composites.
                // Follow the control which actually changed, even on release.
                result.used=changed||(entry===action.driving&&previous)||used;
                const local=changed&&!changed.sourceDevice&&!changed.physical;
                const mirrored=local&&(changed.device==='mouse'||changed.device==='pointer')&&!hasMouse();
                result.activity=changed?(mirrored?1:2):0;
            }
            return result;
        }
        if(kind.endsWith('fallback')){
            const x=parts.first||parts.second||parts.third;
            return x?{value:x.value,used:x.c,strength:x.d}:null;
        }
        if(kind.endsWith('modifier')||kind.endsWith('modifiers')){
            const target=parts.binding;
            if(!target)return null;
            const ordered=spec.modifiersorder===1||!spec.modifiersorder&&!spec.overridemodifiersneedtobepressedfirst&&settings.shortcutKeysConsumeInput&&!settings.shortcutKeysUseActionPriority;
            const down=p=>p?.c.pressed&&(!ordered||!isButton(target.c)||p.c.down<=target.c.down);
            const ok=kind.endsWith('modifiers')?down(parts.modifier1)&&down(parts.modifier2):down(parts.modifier);
            return {value:ok?target.value:zero(target.value),strength:ok?target.d:0,used:target.c};
        }
        const amount=name=>parts[name]?.d||0;
        if(kind==='1daxis'||kind==='axis'){
            let n=amount('negative'),p=amount('positive');
            const lo=spec.minvalue??-1,hi=spec.maxvalue??1,mid=(lo+hi)/2;
            if(n&&p){
                if(spec.whichsidewins===1)n=0;
                else if(spec.whichsidewins===2)p=0;
                else n=p=0;
            }
            const value=mid+p*(hi-mid)-n*(mid-lo),edge=Math.abs(value<mid?lo:hi);
            return {value,used,strength:edge?Math.abs(value-mid)/edge:0};
        }
        const three=kind==='3dvector';
        if(!three&&kind!=='2dvector'&&kind!=='dpad')return null;
        const mode=spec.mode??(spec.normalize===0&&!three?1:0);
        const analog=mode===(three?0:2),normalize=mode===(three?1:0);
        const get=k=>analog?amount(k):+(!!parts[k]?.c.pressed);
        let x=get('right')-get('left'),y=get('up')-get('down'),z=get('forward')-get('backward');
        const d=normalize?Math.max(1,Math.sqrt(x*x+y*y+z*z)):1;
        const value=three?v(x/d,y/d,z/d):v2(x/d,y/d);
        return {value,used,strength:len(value)};
    }
    function zero(value){
        if(value?.$type==='InputSystem.LowLevel.TouchState')return {$type:value.$type,$struct:true,position:v2(),delta:v2(),startPosition:v2(),radius:v2(),touchId:0,phaseId:0,flags:0,startTime:0,tapCount:0,pressure:0,displayIndex:0};
        if(value?.isTracked!==undefined)return {position:v(),rotation:M.q(0,0,0,0),isTracked:0,trackingState:0};
        if(value&&typeof value==='object')return value.w!==undefined?M.q(0,0,0,0):value.z!==undefined?v():v2();
        return 0;
    }
    // PassThrough observes every independent control. One host pointer
    // can also drive a compatibility touch slot. Keep its state current
    // without dispatching the same physical change twice to one action.
    const field=c=>c.name.replace(/^(?:primarytouch|touch[0-9])\//,'');
    const pointer=c=>!c.sourceDevice&&!c.physical&&
        (c.device==='mouse'&&!hasMouse()||c.device==='pointer');
    function sharedPointer(plan,entry,size){
        const c=entry.c;
        if(!S.contacts)return false;
        if(c.device==='touchscreen'){
            if(c.sourceDevice?.$local||!S.contacts.mirrored(c.name))return false;
            const part=field(c);
            if(part!=='press'&&part!=='position'&&part!=='delta')return false;
            return plan.some(({c:p})=>pointer(p)&&available(p)&&
                (p.name===part||part==='press'&&(p.name==='leftbutton'||p.name==='click')));
        }
        if(!pointer(c))return false;
        const press=c.name==='leftbutton'||c.name==='click'||c.name==='press';
        if(!press&&c.name!=='position'&&c.name!=='delta')return false;
        // A second contact can acquire the compatibility pointer while
        // already held. Its original touch slot owns the release too.
        if(press&&!size){
            const skip=entry.handoff;
            entry.handoff=false;
            return skip;
        }
        const skip=plan.some(({c:t})=>t.device==='touchscreen'&&!t.sourceDevice?.$local&&
            field(t)===(press?'press':c.name)&&available(t)&&S.contacts.promoted(t.name));
        if(press)entry.handoff=skip;
        return skip;
    }
    function forward(a,emit,now){
        const plan=a.plan;
        for(const entry of plan){
            const c=entry.c;
            if(!available(c))continue;
            const raw=read(c,a);
            const initial=a.initial?.has(c);
            if(idle(a,c,raw))continue;
            const size=strengthOf(c,raw);
            const pulse=!c.sourceDevice&&!c.eventDriven&&!size&&c.down===now&&c.up===now&&entry.pulse!==now;
            if(!pulse&&(entry.last===undefined?!initial&&!size:equal(entry.last,raw))){
                entry.last=raw;continue;
            }
            entry.last=raw;
            if(pulse)entry.pulse=c.down;
            if(sharedPointer(plan,entry,size))continue;
            emit(a,{entry,used:c,strength:size,raw,value:process(entry.pipe,raw,c),forward:true});
            if(!a.enabled||a.plan!==plan)return;
        }
    }
    function sample(a){
        if(!a.plan)a.plan=compile(a);
        let best=null;
        for(const entry of a.plan){
            let current;
            if(entry.c){
                if(!available(entry.c))continue;
                const value=read(entry.c,a);
                if(idle(a,entry.c,value))continue;
                current={value,used:entry.c,strength:strengthOf(entry.c,value)};
            }else current=composite(entry,a.activeControl,a);
            if(!current)continue;
            // A projected mouse and the originating contact may change in
            // the same update. Prefer the original source where both are
            // bound. Independently added mice remain real controls.
            const rank=current.unmeasured&&best?.unmeasured?current.activity-best.activity:0;
            if(!best||current.strength>best.strength||
                current.strength===best.strength&&(rank>0||!rank&&entry===a.driving)){
                best=current;best.entry=entry;
            }
        }
        if(!best)return {value:zero(a.value),raw:0,strength:0,used:null,entry:null};
        // Processors affect reads. Unity evaluates button actuation against
        // the underlying control or composite magnitude.
        best.raw=best.value;
        best.value=process(best.entry.pipe,best.value,best.entry.c);
        return best;
    }
    return {normalize,prepare,process,sample,forward,zero,expand,arm,compile,project:(entry,raw)=>process(entry.pipe,raw,entry.c)};
}
