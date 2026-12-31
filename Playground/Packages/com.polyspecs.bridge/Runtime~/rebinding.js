// Rebinding operates on the copied action graph owned by one Lens instance.
// Snapshot input, queued device state and replay events share scoring and completion.
function polyRebinding(M,S,h,B){
    const active=new Set(),mutations=new Set(),blocked=new Map();
    const lower=value=>String(value||'').toLowerCase();
    const fail=message=>{throw S.exception('Input rebinding: '+message)};
    const owner=a=>a.map?.asset||a.map||a.asset||a;
    const keys=[['path','Path'],['interaction','Interactions'],['processors','Processors']];
    function item(a,index){
        const b=a?.bindings?.[index];
        if(!b||!Number.isInteger(index))fail('binding index out of range');
        return b;
    }
    function change(records){
        if(!records.length)return 0;
        const actions=new Set(records.map(v=>v.action)),owners=new Set(Array.from(actions,owner));
        for(const o of owners)if(mutations.has(o))fail('cannot change a binding during resolution');
        for(const {value} of records)for(const [,k] of keys){
            const v=value?.['override'+k];
            if(v!=null&&(typeof v!=='string'||v.length>4096))fail('invalid override');
        }
        try{
            const snapshot=new Map();
            for(const o of owners){mutations.add(o);snapshot.set(o,h.beforeBindings(o))}
            for(const {binding:b,value} of records)for(const [raw,suffix] of keys){
                const key=raw==='path'&&b.composite!==undefined?'composite':raw;
                const original='original'+suffix,next=value?.['override'+suffix];
                if(next!=null){
                    if(!(original in b))b[original]=b[key]??null;
                    b[key]=next;
                }else if(original in b){
                    b[key]=b[original];delete b[original];
                }
            }
            for(const o of owners)h.afterBindings(o,snapshot.get(o));
        }finally{for(const o of owners)mutations.delete(o)}
        return records.length;
    }
    function apply(a,index,value){
        return change([{action:a,binding:item(a,index),value:typeof value==='string'?{overridePath:value}:value}]);
    }
    function changes(target,filter,value){
        return change(B.entries(target).filter(r=>B.matches(filter,B.view(r.binding))).map(r=>({...r,value})));
    }
    const saved=x=>x==null?'null':x;
    const field=x=>x==='null'||x==null?null:x;
    function save(target){
        const rows=[];
        for(const {action,binding:b} of B.entries(target)){
            const v=B.view(b);
            if(v.overridePath==null&&v.overrideProcessors==null&&v.overrideInteractions==null)continue;
            rows.push({action:action.map?.name?action.map.name+'/'+action.name:'',id:b.id||'',
                path:saved(v.overridePath),interactions:saved(v.overrideInteractions),processors:saved(v.overrideProcessors)});
        }
        return rows.length?JSON.stringify({bindings:rows}):'';
    }
    function load(target,json,replace=true){
        if(typeof json!=='string'||json.length>1048576)fail('invalid binding JSON');
        let rows;
        try{rows=json?JSON.parse(json).bindings:[]}catch{fail('malformed binding JSON')}
        if(!Array.isArray(rows)||rows.length>4096)fail('invalid binding list');
        const byId=new Map();
        for(const r of rows){
            if(!r||typeof r.id!=='string')fail('missing binding id');
            if(r.id)byId.set(lower(r.id),r);
        }
        const changes=[];
        for(const row of B.entries(target)){
            const r=byId.get(lower(row.binding.id));
            if(r)changes.push({...row,value:{overridePath:field(r.path),overrideProcessors:field(r.processors),
                overrideInteractions:field(r.interactions)}});
            else if(replace)changes.push(row);
        }
        if(changes.length)change(changes);
    }
    function display(action,index,opts){
        const b=item(action,index);
        if(!b.composite)return B.display(b,opts,action.interaction);
        const parts=new Map();
        for(let i=index+1;action.bindings[i]?.part;i++){
            const v=action.bindings[i],name=lower(v.part);
            const entry=parts.get(name)||[];
            entry.push(B.display(v,opts,action.interaction)[0]||' ');parts.set(name,entry);
        }
        const order=/^(Dpad|2DVector)/i.test(b.composite)?['up','left','down','right']:
            /^(Axis|1DAxis)/i.test(b.composite)?['negative','positive']:Array.from(parts.keys());
        const separator=/modifier/i.test(b.composite)?'+':'/';
        return [order.map(k=>parts.get(k)?.filter(Boolean).join('|')||' ').join(separator),null,null];
    }
    function labels(action,selector,filter,control,options){
        if(typeof selector==='number'&&typeof filter!=='string'&&filter!=null){
            const info=display(action,selector,filter?.$ref?options:filter);
            if(filter?.$ref){S.write(filter,info[1]);S.write(control,info[2])}
            return info[0];
        }
        const mask=typeof selector==='number'?(filter?{groups:filter}:action.mask||action.map?.mask||action.map?.asset?.mask):selector,opts=typeof selector==='number'?selector:filter;
        let result='';
        action.bindings.forEach((b,i)=>{
            if(b.part||!B.matches(mask,B.view(b)))return;
            const label=display(action,i,opts)[0];
            result=result?result+' | '+label:label;
        });
        return result;
    }
    function call(type,name,x,args,generic){
        const [a,b,c,d,e]=args;
        if(type.endsWith('+RebindingOperation'))return operation(x,name,args,generic);
        switch(name){
            case 'GetBindingIndex':{
                const mask=b?.$struct?b:{groups:b,path:c};
                return B.entries(a).findIndex(r=>B.matches(mask,B.view(r.binding)));
            }
            case 'GetBindingForControl':
            case 'GetBindingIndexForControl':{
                const index=a.bindings.findIndex(v=>v.path&&B.accepts(a,v)&&
                    (h.paths?h.pipeline.expand(v.path,a).some(path=>h.control(path,a)===b):lower(v.path)===lower(b?.path)));
                if(name==='GetBindingForControl')return index<0?null:B.view(a.bindings[index]);
                return index;
            }
            case 'GetBindingDisplayString':return labels(a,b,c,d,e);
            case 'ApplyBindingOverride':
                if(typeof b==='number'){
                    if(a.actions){
                        const entry=B.entries(a)[b];
                        if(!entry)fail('binding index out of range');
                        return apply(entry.action,entry.index,c);
                    }
                    return apply(a,b,c);
                }
                if(typeof b==='string')return changes(a,{groups:c,path:d},{overridePath:b});
                return changes(a,b,b);
            case 'RemoveBindingOverride':return typeof b==='number'?apply(a,b,null):changes(a,b,null);
            case 'RemoveAllBindingOverrides':return changes(a,null,null);
            case 'SaveBindingOverridesAsJson':return save(a);
            case 'LoadBindingOverridesFromJson':return load(a,b,c===undefined||!!c);
            case 'PerformInteractiveRebinding':return make(a,b??-1);
        }
        fail('unsupported operation '+name);
    }
    const invalid=message=>{throw S.exception(message,'System.InvalidOperationException')};
    const required=v=>{if(!v)throw S.exception('Provide a control or action.','System.ArgumentNullException');return v};
    function targetBinding(op,index){
        if(index<0)throw S.exception('Use a nonnegative binding index.','System.ArgumentOutOfRangeException');
        op.index=index;
        const a=op.action,b=a?.bindings?.[index];
        if(!b)return op;
        if(b.part){
            let j=index-1;
            while(j>=0&&a.bindings[j].part)j--;
            const composite=a.bindings[j]?.composite?.split('(')[0].trim();
            if(composite)op.expectedControlType=B.expectedLayout(composite,b.name||b.part)||op.expectedControlType;
        }
        const schemes=a.map?.asset?.schemes;
        if(b.groups&&schemes)for(const group of b.groups.split(';')){
            const scheme=schemes.find(v=>lower(v.bindingGroup)===lower(group));
            if(scheme)for(const r of scheme.requirements)op.filters.push(required(r.controlPath));
        }
        return op;
    }
    function make(action=null,index=-1){
        const target=action&&index>=0?item(action,index):null;
        if(target?.composite)invalid('Pick a part of the composite');
        const expected=action?.expected||(action?.kind===1?'Button':null);
        const op={$type:'InputSystem.InputActionRebindingExtensions+RebindingOperation',action,index,
            expectedControlType:expected,started:false,canceled:false,completed:false,
            startTime:-1,timeout:0,wait:action ? .05 : 0,threshold:.2,suppressEvents:!!action,
            filters:[],exclude:action?['<Pointer>/position','<Pointer>/delta','<Mouse>/clickCount',
                '<Touchscreen>/touch*/position','<Touchscreen>/touch*/delta']:[],
            mask:null,adding:false,group:null,noisy:false,exact:false,notifyOnly:false,
            cancelPath:action&&expected!=='Button'?'<Keyboard>/escape':null,
            selectedControl:null,items:[],pending:null,starts:null,previous:null};
        return target?targetBinding(op,index):op;
    }
    function match(pattern,path){
        if(!pattern||!path)return false;
        const filter=lower(pattern),p=lower(path);
        const layout=filter.match(/^<([^>]+)>/),device=p.match(/^<([^>]+)>/);
        let text=filter;
        if(layout&&device&&layout[1]!==device[1]){
            const k=device[1]==='gamepad'?S.actions?.padLayout():device[1];
            if(layout[1]==='*'||k&&h.layouts?.basedOn(k,layout[1])||
                layout[1]==='pointer'&&/^(mouse|touchscreen|pen)$/.test(k))text=device[0]+filter.slice(layout[0].length);
        }
        const parts=text.split('/');
        for(const route of [p,p.replace(/\{(left|right)hand\}/,'')]){
            const input=route.split('/');
            if(parts.length>input.length)continue;
            if(parts.every((part,i)=>{
                if(part==='*')return true;
                const at=part.indexOf('*');
                return at===-1?part===input[i]:input[i].startsWith(part.slice(0,at))&&input[i].endsWith(part.slice(at+1));
            }))return true;
        }
        return false;
    }
    function rank(op){
        // Stable insertions retain the first control when scores tie.
        for(let i=1;i<op.items.length;i++){
            const row=op.items[i];
            let j=i;
            while(j&&op.items[j-1].score<row.score){op.items[j]=op.items[j-1];j--}
            op.items[j]=row;
        }
        op.selectedControl=op.items[0]?.control||null;
    }
    function candidate(op,c,score,magnitude,manual){
        required(c);
        const existing=op.items.find(v=>v.control===c);
        if(existing){
            if(!manual&&!(score>existing.score))return false;
            existing.score=score;
        }else op.items.push({control:c,score,magnitude});
        if(manual)rank(op);
        return true;
    }
    function release(op){
        if(op.watch){
            op.watch();op.watch=null;op.baseline=null;
        }
        active.delete(op);op.started=false;op.starts=op.previous=op.pending=null;
        op.items.length=0;op.startTime=-1;
    }
    function finish(op,canceled){
        if(!op.started||op.finishing)return;
        op.finishing=true;
        try{
            rank(op);
            const c=op.selectedControl;
            if(!canceled&&c){
                let path=op.generate&&S.broadcast(op.generate,[c]);
                if(!path&&c.sourceDevice)path=h.paths?.bindingFor(c,op.exact);
                if(!path)path=op.exact?h.sources.describe(c).path:c.path;
                if(op.apply)S.broadcast(op.apply,[op,path]);
                else if(op.adding)S.actions.call('InputSystem.InputActionSetupExtensions','AddBinding',null,[op.action,path,null,null,op.group]);
                else if(op.index>=0)apply(op.action,op.index,path);
                else changes(op.action,op.mask,{overridePath:path});
            }
            op.canceled=canceled;op.completed=!canceled;
            const handler=canceled?op.cancel:op.complete;
            if(handler)S.broadcast(handler,[op]);
        }finally{
            op.finishing=false;release(op);
        }
    }
    function start(op){
        if(op.disposed)invalid('Cannot start a disposed rebinding operation');
        if(op.started)return op;
        if(op.action?.enabled)invalid('Please disable the target action before rebinding');
        if(!op.action&&!op.apply)invalid('Assign an action or an OnApplyBinding handler.');
        if(op.action&&!op.action.bindings.length&&!op.adding)invalid('Use WithRebindAddingNewBinding on an empty action.');
        if(op.index>=0&&item(op.action,op.index).composite)invalid('Pick a part of the composite');
        op.starts=new Map(h.sources.candidates().map(c=>[lower(c.path),c.value]));
        op.previous=new Map(op.starts);op.pending=null;op.startTime=h.clock();
        op.started=true;op.canceled=op.completed=false;op.selectedControl=op.items[0]?.control||null;
        active.add(op);
        listen(op);
        return op;
    }
    function operation(op,name,args,generic){
        const [a,b,c]=args;
        if(op?.started&&(name.startsWith('With')||name==='OnMatchWaitForAnother'))
            invalid('Cannot change settings during a rebind.');
        switch(name){
            case '.ctor':return make();
            case 'Dispose':release(op);op.disposed=true;return;
            case 'Cancel':return finish(op,true);
            case 'Complete':return finish(op,false);
            case 'Start':return start(op);
            case 'Reset':
                finish(op,true);Object.assign(op,make());op.disposed=false;break;
            case 'get_candidates':
                return {$type:'InputSystem.InputControlList`1',$struct:true,capacity:op.items.length,$controls:op.items.map(x=>x.control)};
            case 'get_scores':return op.items.map(x=>x.score);
            case 'get_magnitudes':return op.items.map(x=>x.magnitude);
            case 'get_selectedControl':return op.items[0]?.control||null;
            case 'AddCandidate':candidate(op,a,b,c??-1,true);return;
            case 'RemoveCandidate':
                required(a);op.items=op.items.filter(x=>x.control!==a);rank(op);return;
            case 'OnComplete':op.complete=a;break;
            case 'OnCancel':op.cancel=a;break;
            case 'OnPotentialMatch':op.potential=a;break;
            case 'OnApplyBinding':op.apply=a;break;
            case 'OnGeneratePath':op.generate=a;break;
            case 'OnComputeScore':op.score=a;break;
            case 'WithAction':
                required(a);
                if(a.enabled)invalid('Please disable the target action before rebinding');
                op.action=a;op.expectedControlType=a.expected||(a.kind===1?'Button':op.expectedControlType);break;
            case 'WithTimeout':op.timeout=a;break;
            case 'WithMagnitudeHavingToBeGreaterThan':
                if(a<0)throw S.exception('Use a nonnegative magnitude.','System.ArgumentException');
                op.threshold=a;break;
            case 'OnMatchWaitForAnother':op.wait=a;break;
            case 'WithTargetBinding':return targetBinding(op,a);
            case 'WithExpectedControlType':op.expectedControlType=(generic||a||'').split('.').pop().replace(/Control$/,'');break;
            case 'WithControlsHavingToMatchPath':op.filters.push(required(a));break;
            case 'WithControlsExcluding':op.exclude.push(required(a));break;
            case 'WithMatchingEventsBeingSuppressed':op.suppressEvents=a===undefined||!!a;break;
            case 'WithActionEventNotificationsBeingSuppressed':
                op.notifyOnly=a===undefined||!!a;op.dropState=!op.notifyOnly;break;
            case 'WithCancelingThrough':op.cancelPath=typeof a==='string'?a:a?.path;break;
            case 'WithBindingMask':op.mask=a?M.copy(a):null;break;
            case 'WithBindingGroup':op.mask={groups:a};break;
            case 'WithRebindAddingNewBinding':op.adding=true;op.group=a||null;break;
            case 'WithoutGeneralizingPathOfSelectedControl':op.exact=true;break;
            case 'WithoutIgnoringNoisyControls':op.noisy=true;break;
            default:{
                if(!name.startsWith('get_'))fail('unknown operation '+name);
                const val=op[name.slice(4)];
                return typeof val==='boolean'?+val:val;
            }
        }
        return op;
    }
    function process(op,changed,now){
        if(!op.started)return;
        if(changed){
            rank(op);
            if(op.potential)S.broadcast(op.potential,[op]);
            else if(!(op.wait>0))finish(op,false);
        }
        if(!op.watch)deadline(op,now);
    }
    function deadline(op,now){
        if(!op.started)return;
        if(op.pending==null&&op.timeout>0&&now-op.startTime>op.timeout)finish(op,true);
        else if(op.pending!=null&&now-op.pending+1e-8>=op.wait)finish(op,false);
    }
    function listen(op){
        const stream=h.stream?.();
        if(!stream)return;
        const after=()=>deadline(op,S.time.unscaledTime);
        const before=(e,d)=>{
            // Host snapshots and tracked hands share the adapter path in
            // tick(). State events from added devices and playback keep
            // their own byte payloads and per-device control identities.
            if(!op.started||e.hardware)return;
            const now=S.time.unscaledTime;
            let changed=false,suppressEvent=false;
            const consume=()=>{
                e.handled=true;
                if(op.dropState)e.dropRebindState=true;
            };
            for(const item of stream.rebindInputs(e,d,op.noisy)){
                const {c,layout,value,prior,neutral,ptr}=item;
                const matches=(p,exact=false)=>h.paths.call('InputSystem.InputControlPath',
                    exact?'Matches':'MatchesPrefix',null,[p,c]);
                if(op.cancelPath&&item.changed&&(op.cancelPath===c.path||matches(op.cancelPath,true))){
                    consume();finish(op,true);return;
                }
                if(op.exclude.some(p=>matches(p))||op.filters.length&&!op.filters.some(p=>matches(p)))continue;
                const expected=op.expectedControlType;
                if(expected&&lower(expected)!==lower(layout)&&!h.layouts?.basedOn(layout,expected)&&
                    !(lower(expected)==='button'&&h.paths.isButton(c)))continue;
                if(neutral){op.baseline.set(c,0);continue}
                if(op.suppressEvents)suppressEvent=true;
                if(!op.baseline.has(c))op.baseline.set(c,prior);
                if(value>=0&&Math.abs(value-op.baseline.get(c))<op.threshold)continue;
                const score=op.score?S.broadcast(op.score,[c,ptr]):value+(item.synthetic?0:1);
                if(!op.started)return;
                if(candidate(op,c,score,value,false)){
                    changed=true;
                    if(op.wait>0)op.pending=now;
                }
            }
            if(suppressEvent)consume();
            process(op,changed,now);
        };
        op.baseline=new Map();
        op.watch=()=>stream.rebindWatch(before,after,false);
        stream.rebindWatch(before,after,true);
    }
    let serial=0;
    function eventFor(control,now){
        const device=h.device(control.deviceLayout||control.device,control.side);
        return {$type:'InputSystem.LowLevel.InputEventPtr',$struct:true,
            event:{id:++serial,valid:true,handled:false,time:now,deviceId:device.deviceId}};
    }
    function tick(){
        if(!active.size&&!blocked.size)return;
        const values=h.sources.candidates(),now=h.clock();
        const current=new Map(values.map(c=>[lower(c.path),c.value]));
        // Snap supplies snapshots. Keep a consumed press from starting a
        // second action when the completion callback re-enables its map.
        for(const path of blocked.keys())if(!(current.get(path)>.05))blocked.delete(path);
        for(const op of Array.from(active)){
            if(!op.started)continue;
            for(const path of op.starts.keys())if(!current.has(path))op.starts.delete(path);
            let changed=false;
            for(const value of values){
                const {path,kind}=value,key=lower(path);
                if(op.previous.get(key)===value.value)continue;
                const block=()=>{
                    if(op.suppressEvents)blocked.set(key,op.notifyOnly&&blocked.get(key)!==false);
                };
                if(op.cancelPath&&match(op.cancelPath,path)){
                    block();finish(op,true);break;
                }
                const type=lower(op.expectedControlType);
                if(type&&type!==lower(kind)&&!(type==='axis'&&kind==='Button')&&
                    !(type==='key'&&key.startsWith('<keyboard>/'))&&
                    !(type==='stick'&&kind==='Vector2'&&key.endsWith('stick'))&&
                    !(type==='dpad'&&key.endsWith('/dpad')))continue;
                if(value.noisy&&!op.noisy||op.exclude.some(p=>match(p,path))||
                    op.filters.length&&!op.filters.some(p=>match(p,path)))continue;
                block();
                if(Math.abs(value.value-(op.starts.get(key)||0))<op.threshold)continue;
                const control=h.control(path);
                let score=value.value+(value.synthetic?0:1);
                if(op.score){
                    // The managed event identifies this sampled transition.
                    // It is valid only while the score callback runs.
                    const packet=eventFor(control,now);
                    try{score=S.broadcast(op.score,[control,packet])}
                    finally{packet.event.valid=false}
                    if(packet.event.handled)blocked.set(key,op.notifyOnly);
                    if(!op.started)break;
                }
                if(candidate(op,control,score,value.value,false)){
                    changed=true;
                    if(op.wait>0)op.pending=now;
                }
            }
            if(!op.started)continue;
            op.previous=current;
            process(op,changed,now);
        }
    }
    function suppress(c,action=false){
        if(!blocked.size)return false;
        const path=lower(c.path).replace(/^<[^>]+>/,x=>c.device==='gamepad'?'<gamepad>':x);
        if(blocked.has(path))return action||!blocked.get(path);
        if(c.name==='anykey'&&c.device==='keyboard')
            return !h.sources.candidates().some(x=>x.path.startsWith('<Keyboard>/')&&
                (!blocked.has(lower(x.path))||!action&&blocked.get(lower(x.path))));
        for(const [source,only] of blocked){
            if(only&&!action)continue;
            if(path.startsWith(source+'/')||source.startsWith(path+'/'))return true;
            if(c.device==='handinteraction'&&source.startsWith('<handinteraction>')&&
               (!c.side||source.includes(c.side===1?'{lefthand}':'{righthand}'))&&
               /^(pinchvalue|pinchtouched|select|selectpressed|pointeractivated|aimactivated)$/.test(c.name))return true;
        }
        return false;
    }
    function suspend(){
        for(const op of Array.from(active))finish(op,true);
        blocked.clear();
    }
    return {call,tick,suppress,suspend};
}
