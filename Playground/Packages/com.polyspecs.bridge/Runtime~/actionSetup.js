// Action maps created by C# share the same state machine, event routing
// and override records as maps read from a serialized InputActionAsset.
function polyActionSetup(S,h,B){
    const fail=message=>{throw S.exception(message)};
    const key=name=>String(name||'').toLowerCase();
    const asset=()=>({$type:'InputSystem.InputActionAsset',$asset:true,$clone:true,name:'',maps:[],type:'asset'});
    const map=name=>({$type:'InputSystem.InputActionMap',type:'map',name,guid:B.id(),actions:[],asset:null});
    // Map.Clone in 6.7 clears binding IDs and creates fresh action
    // identities. A detached action clone preserves its bindings and
    // priority. Both start without delegates, masks or live timers.
    function clone(source){
        const remap=new Map();
        function binding(b){
            const fresh={...b,id:B.id(),noId:true};
            remap.set(b,fresh);
            return fresh;
        }
        function action(a,owner){
            return h.create({type:'action',name:a.name,kind:a.kind,expected:a.expected,map:owner,
                guid:B.id(),noId:true,processors:a.processors,interaction:a.interaction,
                priority:owner?0:a.priority,wantsInitialStateCheck:a.wantsInitialStateCheck,
                bindings:owner?a.bindings.map(binding):a.bindings},true);
        }
        if(!source.actions)return action(source,null);
        const copy=map(source.name);
        copy.actions=source.actions.map(a=>action(a,copy));
        if(source.unassigned)copy.unassigned=source.unassigned.map(binding);
        copy.order=B.entries(source,true).map(row=>remap.get(row.binding).id);
        return copy;
    }
    function mutable(x){
        if(h.enabled(x))fail('Disable input before changing the action map.');
    }
    function attach(collection,value){
        const item=typeof value==='string'?map(value):value;
        if(!item?.name||item.asset||h.findMap(collection,item.name))fail('Expected a named, unowned and unique action map.');
        mutable(collection);mutable(item);
        item.asset=collection;collection.maps.push(item);
        return item;
    }
    function addAction(m,name,kind=0,path,interaction,processors,groups,expected){
        mutable(m);
        if(!name||h.find(m,name))fail('Expected a unique action name.');
        const a=h.create({guid:B.id(),type:'action',map:m,name,kind,expected,bindings:[],
            interaction:path?null:interaction,processors:path?null:processors});
        m.actions.push(a);
        if(path)add(a,{path,interaction,processors,groups});
        return a;
    }
    function add(a,b,index=a.bindings.length){
        mutable(a);
        if(a.bindings.length>=4096)fail('Too many input bindings');
        if(!b.id)b.id=B.id();
        b.action=a.name;
        if(a.map&&!a.map.order)a.map.order=B.entries(a.map).map(row=>row.binding.id);
        if(a.map){
            const before=a.bindings[index];
            const order=a.map.order;
            if(before&&order.includes(before.id))order.splice(order.indexOf(before.id),0,b.id);
            else order.push(b.id);
        }
        a.bindings.splice(index,0,b);h.change(a);
        return {action:a,binding:b,owner:a.map||a};
    }
    function fromValue(value){
        const b={path:value.path,processors:value.processors,interaction:value.interactions,groups:value.groups,name:value.name};
        if(value.isComposite){b.composite=b.path;delete b.path}
        if(value.isPartOfComposite)b.part=b.name;
        for(const [key,suffix] of [['path','Path'],['processors','Processors'],['interaction','Interactions']]){
            const raw=key==='path'&&value.isComposite?'composite':key;
            if(value['override'+suffix]==null)continue;
            b['original'+suffix]=b[raw]??null;b[raw]=value['override'+suffix];
        }
        if(value.id?.id&&value.id.id!==S.guids.value().id)b.id=value.id.id;
        return b;
    }
    function syntax(owner,predicate){
        const r=B.entries(owner).find(predicate);
        return r?{action:r.action,binding:r.binding,owner}:{action:null,binding:null,owner};
    }
    function edit(x,name,arg){
        const a=x?.action,b=x?.binding,scope=x?.owner||a;
        const index=a&&b?B.entries(scope).findIndex(row=>row.binding===b):-1;
        if(name==='get_valid')return +(index!==-1);
        if(name==='get_bindingIndex')return index;
        if(index<0)fail('Invalid input binding accessor');
        if(name==='get_binding')return B.view(b);
        if(name==='NextBinding'||name==='PreviousBinding')
            return syntax(scope,(_,i)=>i===index+(name==='NextBinding'?1:-1));
        mutable(a);
        if(name==='Erase'){
            const first=a.bindings.indexOf(b);
            let n=1;
            if(b.composite)while(a.bindings[first+n]?.part)n++;
            const removed=a.bindings.splice(first,n);
            if(a.map?.order)a.map.order=a.map.order.filter(id=>!removed.some(b=>id===b.id));
            h.change(a);return;
        }
        if(!arg)fail('Specify a binding value.');
        if(name==='WithPath'){
            const k=b.composite?'composite':'path';
            if('originalPath' in b)b.originalPath=arg;
            else b[k]=arg;
        }else if(name==='WithName'){
            b.name=arg;
            if(b.part)b.part=arg;
        }else if(name==='WithGroup'||name==='WithGroups')b.groups=[b.groups,arg].filter(Boolean).join(';');
        else{
            const interaction=name.startsWith('WithInteraction');
            const original=interaction?'originalInteractions':'originalProcessors';
            const k=original in b?original:interaction?'interaction':'processors';
            b[k]=[b[k],arg].filter(Boolean).join(';');
        }
        delete b.display;h.change(a);
        return x;
    }
    function call(type,name,x,args){
        const [a,b,c,d,e]=args;
        if(type.endsWith('+BindingSyntax'))return edit(x,name,a);
        if(type.endsWith('+CompositeSyntax')){
            const parts=x.action.bindings;
            let i=parts.indexOf(x.binding)+1;
            while(parts[i]?.part)i++;
            add(x.action,{part:a,path:b,groups:c,processors:d},i);
            return x;
        }
        switch(name){
            case 'AddActionMap':return attach(a,b);
            case 'AddAction':return addAction(...args);
            case 'AddCompositeBinding':return add(a,{composite:b,interaction:c,processors:d});
            case 'AddBinding':
                return add(a,typeof b==='string'?{path:b,interaction:c,processors:d,groups:e}:fromValue(b));
            case 'ChangeBinding':
                if(typeof b==='number')return syntax(a,(_,i)=>i===b);
                if(typeof b==='string')return syntax(a,r=>key(r.binding.name||r.binding.part)===key(b));
                return syntax(a,r=>B.matches(b,B.view(r.binding)));
            case 'ChangeBindingWithId':return syntax(a,r=>key(r.binding.id)===key(b?.id||b));
            case 'ChangeBindingWithGroup':return syntax(a,r=>B.matches({groups:b},B.view(r.binding)));
            case 'ChangeBindingWithPath':return syntax(a,r=>B.matches({path:b},B.view(r.binding)));
            case 'Rename':
                if(a.name===b)return;
                if(!b||a.map?.actions.some(item=>key(item.name)===key(b)))fail('Use a unique action name.');
                for(const row of a.bindings)if(key(row.action)===key(a.name))row.action=b;
                a.name=b;h.dirty();return;
            default:fail('Unknown action setup operation '+name);
        }
    }
    return {asset,map,clone,call};
}
