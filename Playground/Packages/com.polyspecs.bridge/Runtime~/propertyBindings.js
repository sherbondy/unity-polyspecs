// GenericBinding holds the asset contract. BoundProperty is a versioned
// handle to a single live property, acquired against a particular root.
// NativeArrays store the values alone and can be copied without copying
// object pointers, JavaScript functions or mutable pose state.
function polyPropertyBindings(M,S){
    const generic='Animations.GenericBinding',bound='Animations.BoundProperty';
    const native='Unity.Collections.NativeArray`1',utility='Animations.GenericBindingUtility';
    const tables=S.doc.propertyBindings,{entries,sets}=tables;
    const B=S.buffers,animation=S.animation;
    const bad=(message,type='ArgumentException')=>{throw S.exception(message,'System.'+type)};
    const h=(a,b)=>a?.m_Index===b?.m_Index&&a?.m_Version===b?.m_Version;
    const make=(i=0,v=0)=>({$type:bound,$struct:true,m_Index:i,m_Version:v});
    const eid=o=>o?S.entityId(o):S.zero('EntityId');
    const serial=id=>id?.m_rawData??id?.m_Data??0;
    const scripts=new Map();
    function scriptId(name){
        if(!name)return eid(null);
        let token=scripts.get(name);
        if(!token){token={$type:'MonoScript',$asset:true,name};scripts.set(name,token)}
        return eid(token);
    }
    function binding(path=0,property=0,type=0,custom=0,flags=0,script=null){
        return {$type:generic,$struct:true,m_Path:path>>>0,m_PropertyName:property>>>0,
            m_TypeID:type,m_CustomType:custom,m_Flags:flags,m_ScriptEntityId:scriptId(script)};
    }
    const contract=(path,row)=>binding(path,row[3],row[2],row[4],row[5],row[7]);
    const pathHash=path=>path?animation.hash(path)>>>0:0;
    // Unity includes m_IsActive only for descendants of the queried root.
    // It is still a valid direct binding on the root. Resolve this at query
    // time so a single baked layout works after reparenting and cloning.
    const active=['GameObject','m_IsActive',1,pathHash('m_IsActive'),0,0,'active',null];
    function relative(n,root){
        const path=[];
        while(n&&n!==root){
            path.push(n.name);n=S.map[n.parent];
        }
        if(!n&&root)bad('The target is not a child of the specified root.');
        return pathHash(path.reverse().join('/'));
    }
    function descendants(root){
        const result=new Map([[0,root]]),stack=[[root,'']];
        while(stack.length){
            S.step();
            const [node,path]=stack.pop();
            for(const child of S.childNodes(node)){
                const name=path?path+'/'+child.name:child.name,hash=pathHash(name);
                if(!result.has(hash))result.set(hash,child);
                stack.push([child,name]);
            }
        }
        return result;
    }
    const member=(node,type)=>type==='GameObject'?node.components.GameObject:S.component(node,type);
    function rows(node,all=false){
        const slot=node.raw.propertySet,group=sets[slot];
        if(group)return group[all?0:1].map(i=>entries[i]).filter(r=>r[2]!==1);
        // Runtime objects have no baked node. Resolve their installed
        // component types against the same sanitized, type-specific table.
        return entries.filter(row=>row[1]!=null&&row[2]!==1&&member(node,row[0]));
    }
    function create(target,name,root,isObject,out){
        if(!target||target.$dead||target.$node?.dead)bad('targetObject','ArgumentNullException');
        if(!target.$node||target.$type==='Transform'||target.$type==='RectTransform')
            bad('Expected a GameObject or non-Transform component.');
        const n=target.$node,path=relative(n,root?.$node);
        if(target.$type==='GameObject'){
            // The GameObject overload hashes arbitrary names. The bind step
            // still accepts only fields for which a safe channel exists.
            S.write(out,binding(path,pathHash(name),active[2]));
            return 1;
        }
        const row=rows(n).find(r=>r[1]===name&&r[0]===target.$type&&!!(r[5]&2)===!!isObject);
        S.write(out,row?contract(path,row):binding());
        return +!!row;
    }
    function list(target,root){
        if(!target?.$node||target.$node.dead)bad('targetObject','ArgumentNullException');
        const n=target.$node,path=relative(n,root?.$node);
        const fields=rows(n,true);
        if(root?.$node&&n!==root.$node)fields.unshift(active);
        return fields.map(row=>contract(path,row));
    }
    function curve(raw,path,type,property,present){
        const row=type==='GameObject'?active:entries.find(r=>r[0]===type&&r[1]===property);
        if(!row)return;
        const hash=pathHash(path),all=raw.genericBindings??=[];
        const i=all.findIndex(b=>b[0]===hash&&b[1]===row[3]&&b[2]===row[2]&&b[5]===row[7]);
        if(present&&i<0)all.push([hash,row[3],row[2],row[4],row[5],row[7]]);
        if(!present&&i>=0)all.splice(i,1);
    }
    function route(n,row){
        const [type,field,,,,,key]=row;
        if(!key)bad('Cannot access '+type+'.'+(field||row[3])+' through a bound property.','NotSupportedException');
        if(key==='object'){
            const path=field.split('.'),leaf=path.pop();
            return value=>{
                let owner=member(n,type);
                for(const name of path){
                    if(!owner||!Object.prototype.hasOwnProperty.call(owner,name))bad('Missing animation field '+field);
                    owner=owner[name];
                }
                if(!owner||!Object.prototype.hasOwnProperty.call(owner,leaf))bad('Missing animation field '+field);
                if(value===undefined)return owner[leaf];
                owner[leaf]=value;
            };
        }
        if(key==='enabled'||key.startsWith('api:')){
            const prop=key==='enabled'?'enabled':key.slice(4);
            return value=>{
                const target=member(n,type);
                if(!target||target.$dead)bad('Missing component '+type,'MissingReferenceException');
                const owner=key==='enabled'?'Behaviour':type;
                return value===undefined?S.call(owner,'get_'+prop,target,[]):S.call(owner,'set_'+prop,target,[value]);
            };
        }
        const direct=animation.propertyChannel(n,key);
        if(direct)return direct;
        const [kind,axis]=key.split('.');
        const prop={n,key:kind};
        return value=>{
            if(axis){
                const current=animation.rest(n,kind);
                if(value===undefined)return current[axis];
                current[axis]=value;
                animation.assign(prop,current);
            }else if(value===undefined)return animation.rest(n,kind);
            else animation.assign(prop,value);
        };
    }
    const slots=[],free=[],installed=new WeakMap();
    function acquire(n,row,group){
        let map=installed.get(n);
        if(!map)installed.set(n,map=new Map());
        let index=map.get(row);
        if(index!==undefined){
            const entry=slots[index];
            entry.references++;return make(index,entry.version);
        }
        const access=route(n,row);
        index=free.length?free.pop():slots.length;
        const version=(slots[index]?.version+1|0)||1;
        slots[index]={version,references:1,node:n,field:row,group,access};
        map.set(row,index);
        return make(index,version);
    }
    function release(value){
        const index=value.m_Index,entry=slots[index];
        if(!entry?.references||value.m_Version!==entry.version)return;
        if(--entry.references===0){
            installed.get(entry.node)?.delete(entry.field);
            entry.node=entry.access=entry.field=null;
            free.push(index);
        }
    }
    function bind(args){
        const [root,input]=args,owner=root?.$node;
        if(!owner||owner.dead)bad('rootGameObject','ArgumentNullException');
        const allocator=args[args.length-1],groups=[[],[],[]],buffers=[];
        const nodes=descendants(owner),contracts=new Map();
        let floatCapacity=0;
        B.check(input);
        try{
            for(let i=0;i<B.count(input);i++){
                S.step();
                const b=B.get(input,i);
                if(b.m_TypeID===4)continue;
                const n=nodes.get(b.m_Path);
                if(!n)bad('Unknown animation path '+b.m_Path);
                let candidates=contracts.get(n);
                if(!candidates)contracts.set(n,candidates=[active,...rows(n)]);
                const row=candidates.find(r=>b.m_TypeID===r[2]&&b.m_PropertyName===r[3]&&b.m_CustomType===r[4]&&
                    b.m_Flags===r[5]&&serial(b.m_ScriptEntityId)===serial(scriptId(r[7])));
                if(!row)bad('No matching property on '+n.name+' for hash '+b.m_PropertyName);
                // The Unity 6.7 managed wrapper counts non-object bindings
                // for the float array separately from the discrete count.
                // Native code packs the live floats first and leaves padding
                // as BoundProperty.Null. It must not acquire another lease.
                if(!(b.m_Flags&2))floatCapacity++;
                const group=b.m_Flags&1?1:b.m_Flags&2?2:0;
                if(group===2&&args.length===5)continue;
                groups[group].push(acquire(n,row,group));
            }
            while(groups[0].length<floatCapacity)groups[0].push(make());
            for(let i=0;i<args.length-3;i++){
                const values=groups[i];
                buffers.push(B.fromValues(native,values.length,allocator,make(),8,values));
            }
            for(let i=0;i<buffers.length;i++)S.write(args[i+2],buffers[i]);
        }catch(error){
            for(const a of buffers)B.dispose(a);
            for(const values of groups)for(const value of values)release(value);
            throw error;
        }
    }
    function transfer(input,indices,values,write){
        const count=B.count(input),size=B.count(values);
        B.check(input);B.check(values,!write);
        if(indices)B.check(indices);
        if(indices?B.count(indices)!==count:count!==size)bad('Bound property and value lengths differ.');
        const indexed=indices?new Array(count):null;
        // Check the whole request before mutating any object. In particular
        // a stale handle must never hit the recycled slot of another node.
        for(let i=0;i<count;i++){
            S.step();
            if(indices){
                const at=B.get(indices,i);
                if(!Number.isInteger(at)||at<0||at>=size)bad('Value index '+at+' is out of range.','IndexOutOfRangeException');
                indexed[i]=at;
            }
            const value=B.get(input,i),entry=slots[value.m_Index];
            if(value.m_Index===0&&value.m_Version===0)continue;
            if(!entry?.references||entry.version!==value.m_Version||entry.node.dead)
                bad('A bound property is no longer valid.','InvalidOperationException');
        }
        for(let i=0;i<count;i++){
            S.step();
            const value=B.get(input,i),entry=slots[value.m_Index],at=indexed?indexed[i]:i;
            if(value.m_Index===0&&value.m_Version===0)continue;
            if(!entry?.references||entry.version!==value.m_Version||entry.node.dead)
                bad('A bound property is no longer valid.','InvalidOperationException');
            if(write){
                const v=B.get(values,at);
                entry.access(entry.group===2?S.resources.call('EntityIdToObject',v):entry.group===1?v|0:Math.fround(v));
            }else{
                const v=entry.access();
                B.put(values,at,entry.group===2?eid(v):entry.group===1?v|0:Math.fround(v));
            }
        }
    }
    const empty=t=>t===generic?binding():make();
    function call(type,op,x,args){
        const [a,b,c]=args;
        if(type===generic){
            switch(op){
                case 'get_isObjectReference':return +(!!(x.m_Flags&2));
                case 'get_isDiscrete':return x.m_Flags&1;
                case 'get_isSerializeReference':return +(!!(x.m_Flags&4));
                case 'get_transformPathHash':return x.m_Path;
                case 'get_propertyNameHash':return x.m_PropertyName;
                case 'get_typeID':return x.m_TypeID;
                case 'get_customTypeID':return x.m_CustomType;
                case 'get_scriptEntityId':return M.copy(x.m_ScriptEntityId);
            }
        }
        if(type===bound){
            switch(op){
                case 'get_Null':return make();
                case 'get_index':return x.m_Index;
                case 'get_version':return x.m_Version;
                case 'op_Equality':return +h(a,b);
                case 'op_Inequality':return +!h(a,b);
                case 'Equals':return +h(x,a?.$boxed?a.value:a);
                case 'CompareTo':return x.m_Index-a.m_Index|0;
                case 'GetHashCode':return Math.imul(x.m_Version,397)^x.m_Index;
            }
        }
        if(type===utility){
            switch(op){
                case 'CreateGenericBinding':return create(...args);
                case 'GetCurveBindings':
                    if(!a||a.$dead)bad('clip','ArgumentNullException');
                    // Player builds retain the serialized curve descriptors
                    // of legacy clips. Non-legacy clips can still be sampled.
                    if(!a.legacy)return [];
                    return (a.$clipData?.genericBindings||a.genericBindings||[]).map(row=>binding(...row));
                case 'GetAnimatableBindings':return list(a,b);
                case 'BindProperties':return bind(args);
                case 'UnbindProperties':
                    B.check(a);
                    for(let i=0;i<B.count(a);i++){S.step();release(B.get(a,i))}
                    return;
                case 'GetValues':case 'SetValues':return transfer(a,args.length===3?b:null,args.length===3?c:b,op==='SetValues');
            }
        }
        bad('Unrecognized '+type+'.'+op,'NotSupportedException');
    }
    return {curve,handles:t=>t===bound||t===generic||t===utility,value:t=>t===bound||t===generic,empty,call};
}
