// Rebinding operates on the copied action graph owned by one Lens instance.
// Only explicit input snapshots and tracked hands can become candidates.
function polyRebinding(M,S,h,B){
    const active=new Set(),mutations=new Set(),blocked=new Set();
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
            for(const o of owners){mutations.add(o);h.notify(o,7)}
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
            for(const a of actions)h.change(a);
        }finally{for(const o of owners)mutations.delete(o)}
        for(const o of owners)h.notify(o,8);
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
                const index=a.bindings.findIndex(v=>v.path&&B.accepts(a,v)&&lower(v.path)===lower(b?.path));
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
    function make(action=null,index=-1){
        const target=action&&index>=0?item(action,index):null;
        if(target?.composite)fail('Pick a part of the composite');
        const defaultType=action?.expected||(action?.kind===1?'Button':'');
        const expected=target?.part?'Button':defaultType;
        return {$type:'InputSystem.InputActionRebindingExtensions+RebindingOperation',
            action,index,expectedControlType:expected,started:false,canceled:false,completed:false,
            startTime:-1,timeout:0,wait:action ? .05 : 0,threshold:.2,suppressEvents:!!action,
            filters:[],exclude:[],cancelPath:action&&defaultType!=='Button'?'<Keyboard>/escape':null,selectedControl:null};
    }
    function match(pattern,path){
        const x=lower(pattern).replace(/\*$/,''),p=lower(path);
        if(!x||!path)return false;
        if(x===p||p.startsWith(x+'/')||pattern.endsWith('*')&&p.startsWith(x))return true;
        const slim=p.replace(/\{(left|right)hand\}/,'');
        return x===slim||slim.startsWith(x+'/');
    }
    function finish(op,canceled){
        if(!op.started)return;
        active.delete(op);
        op.started=false;op.canceled=canceled;op.completed=!canceled;
        if(!canceled&&op.selectedControl&&op.action){
            if(op.index<0)changes(op.action,null,{overridePath:op.selectedPath});
            else apply(op.action,op.index,op.selectedPath);
        }
        const handler=canceled?op.cancel:op.complete;
        if(handler)S.broadcast(handler,[op]);
    }
    function start(op){
        if(op.disposed)fail('disposed operation');
        if(op.started)return op;
        if(op.action?.enabled)fail('disable the target action before rebinding');
        if(!op.action)fail('set a target action before rebinding');
        if(op.index>=0&&item(op.action,op.index).composite)fail('pick a part of the composite');
        op.starts=new Map(h.sources.candidates().map(c=>[lower(c.path),c.value]));
        op.pending=null;op.selectedControl=null;op.selectedPath=null;op.startTime=h.clock();
        op.started=true;op.canceled=op.completed=false;
        active.add(op);
        return op;
    }
    function operation(op,name,args,generic){
        const a=args[0];
        switch(name){
            case '.ctor':return make();
            case 'Dispose':active.delete(op);op.disposed=true;op.started=false;op.starts=null;op.pending=null;return;
            case 'Cancel':return finish(op,true);
            case 'Complete':return finish(op,false);
            case 'Start':return start(op);
            case 'OnComplete':op.complete=a;break;
            case 'OnCancel':op.cancel=a;break;
            case 'OnPotentialMatch':op.potential=a;break;
            case 'WithAction':op.action=a;op.expectedControlType=a.expected||op.expectedControlType;break;
            case 'WithTimeout':op.timeout=Math.max(0,a);break;
            case 'WithMagnitudeHavingToBeGreaterThan':op.threshold=Math.max(0,a);break;
            case 'OnMatchWaitForAnother':op.wait=Math.max(0,a);break;
            case 'WithTargetBinding':op.index=a;break;
            case 'WithExpectedControlType':op.expectedControlType=(generic||a||'').split('.').pop().replace(/Control$/,'');break;
            case 'WithControlsHavingToMatchPath':op.filters.push(a);break;
            case 'WithControlsExcluding':op.exclude.push(a);break;
            case 'WithMatchingEventsBeingSuppressed':op.suppressEvents=!!a;break;
            case 'WithCancelingThrough':op.cancelPath=typeof a==='string'?a:a?.path;break;
            default:{
                if(!name.startsWith('get_'))fail('unknown operation '+name);
                const val=op[name.slice(4)];
                return typeof val==='boolean'?+val:val;
            }
        }
        return op;
    }
    function tick(){
        if(!active.size&&!blocked.size)return;
        const values=h.sources.candidates(),now=h.clock();
        const current=new Map(values.map(c=>[lower(c.path),c.value]));
        // Input snapshots repeat while the user holds a button. A consumed
        // press must stay invisible to every listener until it returns to
        // neutral, even if the operation has already re-enabled the map.
        for(const path of blocked)if(!(current.get(path)>.05))blocked.delete(path);
        for(const op of Array.from(active)){
            if(!op.started)continue;
            if(op.timeout>0&&now-op.startTime>=op.timeout){finish(op,true);continue}
            let next=null;
            for(const value of values){
                const {path,kind}=value;
                if(value.value<=(op.starts.get(lower(path))||0)+op.threshold)continue;
                if(op.cancelPath&&match(op.cancelPath,path)){
                    if(op.suppressEvents)blocked.add(lower(path));
                    finish(op,true);break;
                }
                const type=lower(op.expectedControlType);
                if(type&&type!==lower(kind)&&!(type==='axis'&&kind==='Button')&&!(type==='stick'&&kind==='Vector2'))continue;
                if(op.exclude.some(p=>match(p,path))||op.filters.length&&!op.filters.some(p=>match(p,path)))continue;
                if(!next||value.value>next.value)next=value;
                if(op.suppressEvents)blocked.add(lower(path));
            }
            if(!op.started)continue;
            op.starts=current;
            if(next){
                op.selectedControl=h.control(next.path);
                op.selectedPath=next.path;
                op.pending=now;
                if(op.potential){S.broadcast(op.potential,[op]);continue}
            }
            if(!op.potential&&op.pending!=null&&now-op.pending+1e-8>=op.wait)finish(op,false);
        }
    }
    function suppress(c){
        if(!blocked.size)return false;
        const path=lower(c.path);
        if(blocked.has(path))return true;
        if(c.name==='anykey'&&c.device==='keyboard')
            return !h.sources.candidates().some(x=>x.path.startsWith('<Keyboard>/')&&!blocked.has(lower(x.path)));
        for(const source of blocked){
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
