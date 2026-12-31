// UI Toolkit transitions advance in panel milliseconds, independently of
// gameplay timeScale. A queued completion may create another animation.
function polyPanelMotion(M,S,read,dirty){
    const {v,v2,q,copy,clamp,color}=M,api='UIElements.',exp=api+'Experimental.';
    const styleType=exp+'StyleValues',active=new Set();
    const fail=message=>{throw S.exception('UI Toolkit animation: '+message)};
    const stamp=()=>Math.round(S.time.unscaledTime*1000);
    const isColor=k=>k==='color'||k.endsWith('Color');
    const defaults=k=>isColor(k)?color(0,0,0,0):0;
    // StyleValues is a struct around a lazily allocated StyleValueCollection.
    // Copies before the first read or write have independent storage. Copies
    // of an initialized value (including an animation target) share the list.
    const entries=x=>x.$values??x;
    function values(x){
        if(!x.$values){
            const list=x.$values=Object.create(null);
            for(const k of Object.keys(x))if(k[0]!=='$')list[k]=x[k];
        }
        return x.$values;
    }
    const outQuad={builtin:[exp+'Easing','OutQuad'],args:1};
    const ease=polyPanelEasing(S);
    function blend(a,b,t){
        const f=(x,y)=>Math.fround(x+(y-x)*t);
        if(typeof b==='number')return f(a,b);
        if(b?.r!==undefined)return color(f(a.r,b.r),f(a.g,b.g),f(a.b,b.b),f(a.a,b.a));
        if(b?.w!==undefined)return M.quat('SlerpUnclamped',null,[a,b,t]);
        if(b?.width!==undefined&&b.$type!==styleType)return {x:f(a.x,b.x),y:f(a.y,b.y),width:f(a.width,b.width),height:f(a.height,b.height)};
        if(b?.z!==undefined)return v(f(a.x,b.x),f(a.y,b.y),f(a.z,b.z));
        if(b?.y!==undefined)return v2(f(a.x,b.x),f(a.y,b.y));
        if(b?.$type===styleType){
            const values=S.zero(styleType);
            a=entries(a);b=entries(b);
            for(const k of Object.keys(b)){
                if(k[0]==='$')continue;
                if(a[k]===undefined)throw S.exception('Missing initial style for '+k,'System.ArgumentException');
                values[k]=blend(a[k],b[k],t);
            }
            return values;
        }
        fail('Missing interpolator');
    }
    function style(e,to){
        const out=S.zero(styleType);
        for(const k of Object.keys(entries(to))){
            if(k[0]==='$')continue;
            const key=k==='borderColor'?'borderLeftColor':k;
            const value=S.toolkit.call(api+'IResolvedStyle','get_'+key,e.style,[]);
            out[k]=copy(isColor(k)?value?.r!=null?value:color(1,1,1,1):value?.value??value);
        }
        return out;
    }
    function current(e,mode,to){
        switch(mode){
            case 'Layout':return copy(e.local||{x:0,y:0,width:0,height:0});
            case 'Size':return v2(e.bounds.width,e.bounds.height);
            case 'TopLeft':return v2(e.local?.x||0,e.local?.y||0);
            case 'Scale':return S.toolkit.call(api+'ITransform','get_scale',e.transform,[]).x;
            case 'Position':return S.toolkit.call(api+'ITransform','get_position',e.transform,[]);
            case 'Rotation':return S.toolkit.call(api+'ITransform','get_rotation',e.transform,[]);
            case 'Style':return style(e,to);
        }
        return 0;
    }
    function apply(e,mode,value){
        const t=e.style;
        switch(mode){
            case 'Layout':
                t.width=value.width;t.height=value.height;t.left=value.x;t.top=value.y;break;
            case 'Size':t.width=value.x;t.height=value.y;break;
            case 'TopLeft':t.left=value.x;t.top=value.y;break;
            case 'Scale':return S.toolkit.call(api+'ITransform','set_scale',e.transform,[v(value,value,1)]);
            case 'Position':return S.toolkit.call(api+'ITransform','set_position',e.transform,[value]);
            case 'Rotation':return S.toolkit.call(api+'ITransform','set_rotation',e.transform,[value]);
            case 'Style':
                // Use normal inline writes so the transition, layout and
                // paint paths see each edge. Border color is one animation
                // channel sampled from the left edge and assigned to all.
                value=entries(value);
                for(const k of Object.keys(value)){
                    if(k[0]==='$')continue;
                    if(k==='borderColor'){
                        for(const side of ['Left','Top','Right','Bottom'])
                            S.toolkit.call(api+'IStyle','set_border'+side+'Color',t,[copy(value[k])]);
                    }else S.toolkit.call(api+'IStyle','set_'+k,t,[value[k]]);
                }
                return;
        }
        dirty(e);
    }
    function create(owner,interpolator,token){
        const base=token&&token!=='System.Single'?S.zero(token):0;
        return {$type:exp+'ValueAnimation`1',owner,interpolator,token,durationMs:400,easingCurve:outQuad,
            autoRecycle:true,isRunning:false,from:copy(base),to:base,hasFrom:false,initialValue:null,
            valueUpdated:null,onAnimationCompleted:null,recycled:false};
    }
    function reset(a){
        active.delete(a);
        Object.assign(a,create(null,null,a.token));
        a.recycled=true;
    }
    function start(a){
        if(!a.owner)return a;
        a.start=stamp();
        a.isRunning=true;
        active.add(a);
        return a;
    }
    function stop(a){
        if(!a.isRunning)return;
        a.isRunning=false;
        active.delete(a);
        if(a.onAnimationCompleted)S.broadcast(a.onAnimationCompleted,[]);
        if(a.autoRecycle&&!a.isRunning&&!a.recycled)reset(a);
    }
    function from(a){
        if(!a.hasFrom){
            if(a.initialValue){a.from=copy(S.broadcast(a.initialValue,[a.owner]));a.hasFrom=true}
        }
        return a.from;
    }
    const native=(fn,args,action=false)=>({$nativeDelegate:fn,id:{},receiver:null,args,
        $type:(action?'System.Action`':'System.Func`')+(args+(action?0:1))});
    const interpolate=native(blend,3),writers=new Map();
    function writer(mode){
        if(!writers.has(mode))writers.set(mode,native((owner,v)=>apply(owner,mode,v),2,true));
        return writers.get(mode);
    }
    function transition(owner,name,args,param){
        const [first,second,third,fourth]=args;
        const a=create(owner,interpolate);
        if(name==='Start'&&args.length===4){
            if(param==='System.Func`2'||first?.id!=null||first?.builtin||first?.chain||first?.$nativeDelegate)a.initialValue=first;
            else{
                const source=copy(first);
                a.initialValue=native(()=>copy(source),1);
            }
            a.to=copy(second);a.valueUpdated=fourth;
        }else{
            const mode=name==='Start'?'Style':name;
            if(args.length===3){
                const source=copy(first);
                a.initialValue=native(()=>copy(source),1);
                a.to=copy(second);
            }else{
                const target=copy(first);
                a.initialValue=native(e=>current(e,mode,target),1);
                a.to=copy(first);
            }
            a.valueUpdated=writer(mode);
        }
        // ValueAnimation exposes these delegates. A caller can invoke,
        // replace or remove any of them independently before the next tick.
        a.durationMs=Math.max(1,args.length>2?third:second);
        return start(a);
    }
    function release(e){
        for(const a of active)if(a.owner===e){
            active.delete(a);a.isRunning=false;
            if(a.autoRecycle)reset(a);
        }
    }
    function tick(){
        if(!active.size)return;
        const time=stamp();
        for(const a of Array.from(active)){
            const owner=a.owner;
            if(!a.isRunning||!owner?.panel||!owner.panel.document.$enabled)continue;
            const fraction=clamp((time-a.start)/a.durationMs);
            const t=a.easingCurve?S.broadcast(a.easingCurve,[fraction]):fraction;
            if(a.interpolator){
                const value=S.broadcast(a.interpolator,[copy(from(a)),copy(a.to),t]);
                if(a.valueUpdated)S.broadcast(a.valueUpdated,[owner,copy(value)]);
            }
            if(fraction>=1&&a.isRunning)stop(a);
        }
    }
    function call(kind,name,target,x,args,generic,param){
        const [a,b]=args,k=name.slice(4);
        if(kind==='IExperimentalFeatures'||name==='get_experimental')return x;
        if(kind==='Experimental.Easing')return Math.fround(ease(name,a,b));
        if(kind==='Experimental.ITransitionAnimations')return transition(x,name,args,param);
        if(kind==='Experimental.StyleValues'){
            if(name==='.ctor'){
                const zero=S.zero(styleType);
                if(target?.$ref)S.write(target,zero);
                return zero;
            }
            const list=values(x);
            if(target?.$ref)S.write(target,x);
            if(name.startsWith('get_'))return copy(list[k]??defaults(k));
            // Unity 6000.7.1f1 writes FlexGrow (46) from this one setter.
            // Its getter, like the resolved style, still reads FlexShrink (47).
            list[k==='flexShrink'?'flexGrow':k]=copy(a);
            return;
        }
        if(name==='Create'||name==='.ctor')return create(a,b,generic);
        if(name.startsWith('get_')){
            const value=k==='from'?from(x):x[k];
            return typeof value==='boolean'?+value:copy(value);
        }
        if(name.startsWith('set_')){
            if(k==='from')x.hasFrom=true;
            x[k]=k==='durationMs'?Math.max(1,a):k==='autoRecycle'?!!a:copy(a);
            return;
        }
        if(x.recycled)fail('Animation was recycled. Call KeepAlive before completion to restart it.');
        switch(name){
            case 'Ease':x.easingCurve=a;return x;
            case 'OnCompleted':x.onAnimationCompleted=a;return x;
            case 'KeepAlive':x.autoRecycle=false;return x;
            case 'Start':start(x);return;
            case 'Stop':return stop(x);
            case 'Recycle':stop(x);if(!x.recycled)reset(x);return;
        }
        fail(kind+'.'+name);
    }
    return {call,release,tick};
}
