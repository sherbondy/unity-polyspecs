// Registration names refer to Input System objects (not to controls).
// Keep persistent masks on each map/asset and live values on each resolved
// binding. A path override can rebuild one action without losing a group
// override, cancelling the other actions, or mutating the serialized asset.
function polyActionParameters(S,values,processors,composites,interactions){
    const scopes=new WeakMap(),plans=new WeakMap();
    const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
    const lower=s=>s.toLowerCase();
    const fail=(text,kind='ArgumentException')=>{throw S.exception(text,'System.'+kind)};
    let B,pipeline;
    const fields=Object.create(null);
    // TypeCode and the installed Input System's public field default. A zero
    // duration/zone usually means the interaction consults InputSettings.
    const scalar=d=>[13,d],integer=d=>[9,d],flag=d=>[3,d];
    const z=scalar(0),one=scalar(1),on=flag(1);
    const aliases=new Map([['axis','1daxis'],['dpad','2dvector']]);
    const key=name=>aliases.get(name)||name;
    Object.assign(fields,{
        scale:{factor:one},scalevector2:{x:one,y:one},scalevector3:{x:one,y:one,z:one},
        invertvector2:{invertx:on,inverty:on},invertvector3:{invertx:on,inverty:on,invertz:on},
        normalize:{min:z,max:z,zero:z},clamp:{min:z,max:z},axisdeadzone:{min:z,max:z},stickdeadzone:{min:z,max:z},
        press:{presspoint:z,behavior:integer(0)},tap:{duration:z,presspoint:z},
        slowtap:{duration:z,presspoint:z},hold:{duration:z,presspoint:z},
        multitap:{taptime:z,tapdelay:z,tapcount:integer(2),presspoint:z},
        '1daxis':{minvalue:scalar(-1),maxvalue:one,whichsidewins:integer(0)},
        '2dvector':{mode:integer(0),normalize:on},'3dvector':{mode:integer(0)},
        onemodifier:{modifiersorder:integer(0),overridemodifiersneedtobepressedfirst:flag(0)},
        twomodifiers:{modifiersorder:integer(0),overridemodifiersneedtobepressedfirst:flag(0)}
    });
    function attach(bindings,compiled){B=bindings;pipeline=compiled}
    function begin(action){plans.set(action,new Map())}
    function field(instance,name){
        const custom=instance.custom;
        if(custom?.h){
            const info=custom.h.parameters;
            if(!own(info,name))return;
            const [prop,type]=info[name];
            return {data:custom.x,prop,k:values.code(type),def:0};
        }
        const info=fields[key(instance.name)];
        if(!info||!own(info,name))return;
        const [k,def]=info[name];
        return {data:instance,prop:name,k,def};
    }
    function snapshot(action,b){
        const item=B.view(b);
        if(!item.action)item.action=action.name;
        return item;
    }
    // Prefer qualified names, then a path, then an action. Equally specific
    // map overrides win over asset overrides. Keep registration order on ties.
    function best(action,b,object,name){
        let candidate=null;
        for(const owner of [action.map||action,action.map?.asset]){
            const list=owner&&scopes.get(owner);
            if(!list)continue;
            for(const rule of list){
                if(rule.name!==name||rule.object&&rule.object!==object||
                    candidate&&candidate.rank>=rule.rank||!B.matches(rule.mask,b))continue;
                candidate=rule;
            }
        }
        return candidate;
    }
    function write(action,b,instance,name){
        const f=field(instance,name);
        if(!f)return;
        const rule=best(action,b,key(instance.name),name);
        if(rule)f.data[f.prop]=values.cast(f.k,rule.value.value,rule.value.type);
    }
    function remember(action,binding,instances){
        if(!instances.length)return;
        const plan=plans.get(action);
        let group=plan.get(binding);
        if(!group)plan.set(binding,group=[]);
        const local=scopes.get(action.map||action),global=scopes.get(action.map?.asset);
        const b=local||global?snapshot(action,binding):null;
        for(const p of instances){
            group.push(p);
            if(b){
                const names=new Set();
                for(const list of [local,global])if(list)for(const r of list)names.add(r.name);
                for(const name of names)write(action,b,p,name);
            }
        }
    }
    function maskFor(target,mask){
        if(typeof mask==='number'){
            if(!Number.isInteger(mask)||mask<0||mask>=target.bindings.length)
                fail('Binding index '+mask+' outside the action','ArgumentOutOfRangeException');
            const b=target.bindings[mask];
            if(!b.id)b.id=B.id();
            mask={id:S.guids.value(b.id)};
        }
        const item={...B.empty(),...mask};
        if(!target.actions&&!target.maps)item.action=target.name;
        if(!item.name)item.name=null;
        return item;
    }
    function selector(expr,generic){
        // Use the CLR nodes the compiler retained for typed selectors.
        // Existing serialized selector records carry a compact node tree.
        let field;
        if(generic.selector!=null)field=S.run(generic.selector,[expr]);
        else{
            if(expr.kind!==18)fail('Expected a lambda');
            const body=expr.body?.kind===10?expr.body.operand:expr.body;
            if(body?.kind!==23)fail('Expected a field access or a conversion of a field');
            field=body.member.name;
        }
        if(generic.kind==='invalid')fail('Expected a processor, interaction or composite');
        const name=generic.kind==='processor'?processors.find(generic.source):
            generic.kind==='playerComposite'?composites.find(generic.source):
            generic.kind==='playerInteraction'?interactions.find(generic.source):generic.registration;
        return name+':'+field;
    }
    function result(f,signature){
        const value=values.make(f.k,f.data[f.prop]??f.def);
        if(!signature)return value;
        if(values.code(signature.result)===value.type)return value.value;
        const boxed=values.call('ToObject',value,[]);
        return S.numbers.convert('ChangeType',[boxed,signature.result],'System.Object','System.Object|System.Type').value;
    }
    function call(name,[x,path,third,fourth],generic){
        const typed=generic?.kind?generic:null;
        const read=name==='GetParameterValue';
        if(!x)fail('Missing Input Action, map or asset','ArgumentNullException');
        if(!path)fail('Missing parameter name','ArgumentNullException');
        if(typed){
            path=selector(path,typed);
            if(!read)third=values.make(typed.result,third);
        }
        const parts=lower(path),colon=parts.indexOf(':');
        const object=colon<0?null:key(parts.slice(0,colon)),prop=parts.slice(colon+1);
        const mask=maskFor(x,read?third:fourth);
        const targets=x.maps?x.maps.flatMap(m=>m.actions):x.actions||[x];
        for(const a of targets)if(!a.plan)a.plan=pipeline.compile(a);
        if(!read){
            const owner=x.map||x;
            let rules=scopes.get(owner);
            if(!rules)scopes.set(owner,rules=[]);
            const rank=(object?4:0)+((mask.overridePath??mask.path)!=null?2:0)+(mask.action!=null?1:0);
            const item={name:prop,object,mask,rank,value:third};
            const i=rules.findIndex(r=>r.object===object&&r.name===prop&&B.equals(r.mask,mask));
            if(i<0)rules.push(item);else rules[i]=item;
        }
        for(const {action,binding} of B.entries(x)){
            const instances=plans.get(action)?.get(binding);
            if(!instances)continue;
            const view=snapshot(action,binding);
            if(!B.matches(mask,view))continue;
            for(const p of instances){
                if(object&&object!==key(p.name))continue;
                if(!read){write(action,view,p,prop);continue}
                const f=field(p,prop);
                if(f)return result(f,typed);
            }
        }
        if(read)return null;
    }
    return {attach,begin,remember,call};
}
