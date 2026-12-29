// Volume programs run only when a game supplies a VolumeComponent class.
// Walk the player's declared field paths. Never evaluate property getters to
// discover parameters and never run a game's constructors inside the exporter.
function polyVolumePrograms(S,schemas,parameters,fail,copy){
    const row=p=>parameters[p?.$type];
    const nativeKind=p=>row(p)?.base||p.$type;
    function alias(p){
        // The serialized and protected fields back the same values exposed
        // through VolumeParameter<T>. Preserve references held by user code.
        for(const [member,field] of [['value','m_Value'],['overrideState','m_OverrideState']]){
            if(Object.getOwnPropertyDescriptor(p,field)?.get)continue;
            if(Object.prototype.hasOwnProperty.call(p,field))p[member]=p[field];
            Object.defineProperty(p,field,{configurable:true,get(){return this[member]},set(x){this[member]=x}});
        }
        return p;
    }
    function construct(target,fresh){
        if(!target)return row(fresh)?alias(fresh):fresh;
        const type=target.$type;
        Object.assign(target,fresh);
        target.$type=type;
        alias(target);
    }
    function fields(c){
        const slots=[];
        for(const path of schemas[c.$type].$paths){
            let owner=c;
            for(let i=0;i<path.length-1;i++){
                owner=owner?.[path[i]];
                if(!owner)break;
            }
            if(!owner)continue;
            const p=owner[path[path.length-1]];
            if(!p)fail('Null volume parameter on '+c.$type+'.'+path.join('.'));
            slots.push(alias(p));
        }
        c.parameters=c.parameterList=slots;
        return slots;
    }
    function on(c,name){
        if(!schemas[c.$type]?.$paths)return;
        if(name==='OnDestroy')name='Release';
        if(name!=='OnEnable'&&name!=='OnDisable'&&name!=='Release')return;
        const slots=name==='OnEnable'?fields(c):c.parameterList;
        for(const p of slots||[]){
            const method=row(p)?.[name];
            if(method!=null)S.run(method,[p]);
        }
    }
    function read(p,slot='value'){
        const method=row(p)?.['get_'+slot];
        return method==null?copy(p[slot]):S.run(method,[p]);
    }
    function flag(p,v){
        const method=row(p)?.set_overrideState;
        if(method!=null)S.run(method,[p,+!!v]);else p.overrideState=+!!v;
    }
    function restore(p,src,all){
        if(!all&&!read(p,'overrideState'))return;
        flag(p,false);
        const method=row(p)?.SetValue;
        if(method!=null)S.run(method,[p,src]);
        else p.value=copy(src.value);
    }
    function mix(to,src,t,lerp){
        if(!read(src,'overrideState'))return;
        flag(to,true);
        const method=row(to)?.Interp;
        const x=read(to),y=read(src);
        if(method!=null)S.run(method,[to,x,y,t]);
        else to.value=lerp(to,x,y,t);
    }
    function valid(c,other){
        if(c.parameters.length!==other.parameters.length)
            fail('The volume parameter layout changed on '+c.$type);
    }
    return {read,flag,construct,nativeKind,restore,mix,fields,on,valid};
}
