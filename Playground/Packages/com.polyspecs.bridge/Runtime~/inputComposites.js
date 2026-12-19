// Composite fields live on a managed player instance. Part numbers are
// assigned in binding order and can have more than one control each.
function polyInputComposites(M,S,processors,read,magnitude,available,settings){
    const types=S.doc.types?.$composites||{},registry=new Map(),builtins=new Map();
    const root='InputSystem.InputBindingComposite',contextType=root+'Context';
    const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
    const fail=(message,type='InvalidOperationException')=>{throw S.exception(message,'System.'+type)};
    for(const [names,type] of [
        ['1DAxis Axis','AxisComposite'],['2DVector Dpad','Vector2Composite'],['3DVector','Vector3Composite'],
        ['OneModifier','OneModifierComposite'],['TwoModifiers','TwoModifiersComposite'],
        ['ButtonWithOneModifier','ButtonWithOneModifier'],['ButtonWithTwoModifiers','ButtonWithTwoModifiers']]){
        const full='InputSystem.Composites.'+type,kind=names.split(' ')[0].toLowerCase();
        builtins.set(full,kind);
        for(const name of names.split(' '))registry.set(name.toLowerCase(),{name,type:full,kind});
    }
    function find(type){
        for(const record of registry.values())if(record.type===type)return record.name;
        fail('Composite '+type+' is not registered.','NotSupportedException');
    }
    function install(type,name){
        if(!type)fail('Provide a composite type.','ArgumentNullException');
        if(!name)name=(types[type]?.name||type.split(/[.+]/).pop()).replace(/Composite$/,'');
        if(!name)fail('Provide a composite name.','ArgumentException');
        registry.set(name.toLowerCase(),{name,type,kind:builtins.get(type),hooks:types[type]});
    }
    function configure(spec){
        const entry=registry.get(spec.name);
        if(!entry)return;
        if(entry.kind){spec.name=entry.kind;return}
        if(!entry.hooks||!processors)fail('No player code for '+entry.type,'NotSupportedException');
        processors.instance(entry,spec);
    }
    function setup(entry,action,process){
        const {h,x}=entry.composite.custom;
        let next=0;
        for(const part of entry.parts){
            if(!own(h.parts,part.key))fail('Composite '+h.name+' has no integer part '+part.key);
            const [field]=h.parts[part.key];
            if(!x[field])x[field]=++next;
            part.number=x[field];
        }
        entry.context={$type:contextType,$struct:true,entry,action,process};
        entry.address=S.ref(entry,'context');
        if(h.FinishSetup!=null)S.run(h.FinishSetup,[x,entry.address]);
    }
    function sample(entry,used,strongest){
        const {h,x}=entry.composite.custom;
        const strength=h.EvaluateMagnitude!=null?S.run(h.EvaluateMagnitude,[x,entry.address]):-1;
        const value=S.run(h.read,[x,entry.address]);
        // Without a magnitude callback Unity treats every change of a
        // constituent control as an actuation, including its release.
        if(strength<0){
            if(!entry.observed&&strongest<=0)return null;
            entry.observed=true;
        }
        return {value,used,strength:strength<0?1:strength,unmeasured:strength<0};
    }
    // The package compares squared float lengths. Ties (also unordered
    // comparisons with NaN) leave the earlier control selected.
    function compareMagnitude(dim,left,right){
        const f=Math.fround;
        function squared(v){
            const xy=f(f(v.x*v.x)+f(v.y*v.y));
            return dim===3?f(xy+f(v.z*v.z)):xy;
        }
        const a=squared(left),b=squared(right);
        return a>b?1:a<b?-1:0;
    }
    function compare(spec,comparer,left,right){
        if(spec?.magnitude)return compareMagnitude(spec.magnitude,left,right)>0;
        if(spec?.comparer==null)return left>right||Number.isNaN(right)&&!Number.isNaN(left);
        const target=spec.struct?S.ref([M.copy(comparer)],0):comparer;
        return S.run(spec.comparer,[target,M.copy(left),M.copy(right)])>0;
    }
    function typeOf(c,value){
        switch(c.$type){
            case 'InputSystem.Controls.IntegerControl':return 'System.Int32';
            case 'InputSystem.Controls.DoubleControl':return 'System.Double';
            case 'InputSystem.Controls.TouchPhaseControl':return 'InputSystem.TouchPhase';
            case 'InputSystem.Controls.TouchControl':return 'InputSystem.LowLevel.TouchState';
        }
        return typeof value==='number'?'System.Single':value?.w!==undefined?'Quaternion':
            value?.z!==undefined?'Vector3':value?.x!==undefined?'Vector2':value?.$type;
    }
    function context(name,x,args,signature){
        const parts=x?.entry?.parts||[];
        if(name==='get_controls'){
            const rows=[];
            for(const p of parts)if(available(p.c))
                rows.push({$type:contextType+'+PartBinding',$struct:true,part:p.number,control:p.c});
            return rows;
        }
        const object=name==='ReadValueAsObject',button=name==='ReadValueAsButton';
        const spec=typeof signature==='string'?{value:signature}:signature;
        const want=button?'System.Single':spec?.value;
        let best,source=null,greatest=-3.4028234663852886e38,press=Infinity;
        const comparer=args[spec?.source?2:1];
        for(const p of parts){
            const c=p.c;
            if(p.number!==args[0]||!available(c))continue;
            const raw=read(c,x.action);
            if(name==='GetPressTime'){
                if(c.pressed&&c.pressTime>0)press=Math.min(press,c.pressTime);
                continue;
            }
            if(object||name==='EvaluateMagnitude'){
                const size=magnitude(raw);
                if(size<greatest)continue;
                greatest=size;
                if(!object)continue;
            }
            const actual=typeOf(c,raw);
            if(want&&actual!==want)fail('Cannot read '+actual+' as '+want+' from '+c.path);
            const value=x.process(p.pipe,raw,c);
            // Equal typed reads keep the first control. Boxed reads use the
            // last control with the largest unprocessed binding magnitude.
            if(!source||object||compare(spec,comparer,value,best)){
                source=c;
                best=object?S.boxes.wrap(actual,M.copy(value)):value;
            }
        }
        switch(name){
            case 'GetPressTime':return press===Infinity?-1:press;
            case 'EvaluateMagnitude':return greatest;
            case 'ReadValueAsObject':return best??null;
            case 'ReadValueAsButton':return source?+(source.$type?.endsWith('ButtonControl')||
                source.$type?.endsWith('KeyControl')?source.pressed:best>=settings.defaultButtonPressPoint):0;
            case 'ReadValue':
                if(spec?.source)S.write(args[1],source);
                if(source)return M.copy(best);
                if(/^System\.(?:S?Byte|U?Int(?:16|32)|Single|Double|Boolean|Char)$/.test(want)||S.doc.types?.$enums?.[want])return 0;
                return S.zero(want);
        }
        fail('Unsupported composite context operation '+name,'NotSupportedException');
    }
    function call(type,name,x,args,generic,bindings,target){
        const [a,b]=args;
        if(name==='Compare')return compareMagnitude(type==='InputSystem.Utilities.Vector2MagnitudeComparer'?2:3,a,b);
        if(name==='RegisterBindingComposite')return generic?install(generic,a):install(a,b);
        if(name==='TryGetBindingComposite'||name==='GetExpectedControlLayoutName'){
            if(!a||name==='GetExpectedControlLayoutName'&&!b)fail('Provide a composite and part.','ArgumentNullException');
            const row=registry.get(a.toLowerCase());
            if(name==='TryGetBindingComposite')return row?.type||null;
            if(row?.hooks)return row.hooks.parts[b.toLowerCase()]?.[1]||null;
            return bindings.expectedLayout(row?.kind||a,b);
        }
        if(type===contextType)return context(name,x,args,generic);
        if(type===contextType+'+PartBinding'){
            const key=name.slice(4);
            if(name.startsWith('set_')){
                if(!x){x={$type:type,$struct:true};S.write(target,x);x=S.get(target)}
                x[key]=a;return;
            }
            return x?.[key]??(key==='part'?0:null);
        }
        const h=types[x?.$type];
        switch(name){
            case '.ctor':case 'FinishSetup':return;
            case 'get_valueType':if(h)return h.value;break;
            case 'get_valueSizeInBytes':if(h)return h.size;break;
            case 'EvaluateMagnitude':return -1;
            case 'ReadValue':if(h)return S.run(h.read,[x,a]);break;
            case 'ReadValueAsObject':if(h)return S.boxes.wrap(h.value,S.run(h.read,[x,a]));break;
        }
        fail('Composite '+x?.$type+' has no exported '+name,'NotSupportedException');
    }
    return {call,find,configure,setup,sample};
}
