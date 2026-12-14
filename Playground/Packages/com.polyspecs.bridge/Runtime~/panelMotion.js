// UI Toolkit transitions advance in panel milliseconds, independently of
// gameplay timeScale. A queued completion may create another animation.
function polyPanelMotion(M,S,read,dirty){
    const {v,v2,q,copy,clamp,color}=M,api='UIElements.',exp=api+'Experimental.';
    const styleType=exp+'StyleValues',active=new Set();
    const fail=message=>{throw S.exception('UI Toolkit animation: '+message)};
    const stamp=()=>Math.round(S.time.unscaledTime*1000);
    const isColor=k=>k==='color'||k.endsWith('Color');
    const defaults=k=>isColor(k)?color(0,0,0,0):0;
    const outQuad={builtin:[exp+'Easing','OutQuad'],args:1};
    function bounce(t){
        const k=2.75;
        if(t<1/k)return 7.5625*t*t;
        const d=t<2/k?t-1.5/k:t<2.5/k?t-2.25/k:t-2.625/k;
        return 7.5625*d*d+(t<2/k?.75:t<2.5/k?.9375:.984375);
    }
    function inward(mode,t,extra){
        switch(mode){
            case 'Sine':return 1-Math.cos(t*Math.PI*.5);
            case 'Quad':return t*t;
            case 'Cubic':return t*t*t;
            case 'Power':return Math.pow(t,extra);
            case 'Back':{
                const n=extra??1.70158;
                return t*t*((n+1)*t-n);
            }
            case 'Elastic':
                if(t===0||t===1)return t;
                return Math.pow(2,10*(t-1))*Math.cos((t-1)*Math.PI*2/.3);
            case 'Bounce':return 1-bounce(1-t);
            case 'Circ':return 1-Math.sqrt(1-t*t);
        }
        fail(mode);
    }
    function ease(name,t,extra){
        if(name==='Linear')return t;
        if(name==='Step')return +(t>=.5);
        if(name==='InOutSine')return (1-Math.cos(Math.PI*t))*.5;
        if(name.startsWith('InOut')){
            const mode=name.slice(5);
            return t<.5?.5*inward(mode,t*2,extra):1-.5*inward(mode,2-t*2,extra);
        }
        if(name==='OutSine')return Math.sin(Math.PI*t*.5);
        return name.startsWith('Out')?1-inward(name.slice(3),1-t,extra):inward(name.slice(2),t,extra);
    }
    function blend(a,b,t){
        const f=(x,y)=>Math.fround(x+(y-x)*t);
        if(typeof b==='number')return f(a,b);
        if(b?.r!==undefined)return color(f(a.r,b.r),f(a.g,b.g),f(a.b,b.b),f(a.a,b.a));
        if(b?.w!==undefined)return M.slerp(a,b,t,false,true);
        if(b?.width!==undefined)return {x:f(a.x,b.x),y:f(a.y,b.y),width:f(a.width,b.width),height:f(a.height,b.height)};
        if(b?.z!==undefined)return v(f(a.x,b.x),f(a.y,b.y),f(a.z,b.z));
        if(b?.y!==undefined)return v2(f(a.x,b.x),f(a.y,b.y));
        if(b?.$type===styleType){
            const values=S.zero(styleType);
            for(const k of Object.keys(b)){
                if(k[0]==='$')continue;
                if(a[k]===undefined)fail('Missing initial style for '+k);
                values[k]=blend(a[k],b[k],t);
            }
            return values;
        }
        fail('Missing interpolator');
    }
    function style(e,to){
        const out=S.zero(styleType);
        for(const k of Object.keys(to)){
            if(k[0]==='$')continue;
            const value=read(e,k);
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
                for(const k of Object.keys(value)){
                    if(k[0]==='$')continue;
                    t[k]=value[k];
                    if(k.startsWith('padding'))e.repaint=true;
                }
                break;
        }
        dirty(e);
    }
    function create(owner,interpolator,token){
        const base=token&&token!=='System.Single'?S.zero(token):0;
        return {$type:exp+'ValueAnimation`1',owner,interpolator,token,durationMs:400,easingCurve:outQuad,
            autoRecycle:true,isRunning:false,from:copy(base),to:base,hasFrom:false,initialValue:null,
            valueUpdated:null,onAnimationCompleted:null,recycled:false,mode:null};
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
            if(a.initialValue)a.from=copy(S.broadcast(a.initialValue,[a.owner]));
            else if(a.mode)a.from=current(a.owner,a.mode,a.to);
            a.hasFrom=true;
        }
        return a.from;
    }
    function transition(owner,name,args,param){
        const [first,second,third,fourth]=args;
        const a=create(owner,null);
        if(name==='Start'&&args.length===4){
            if(param==='System.Func`2'||first?.id!=null||first?.builtin||first?.chain)a.initialValue=first;
            else {a.from=copy(first);a.hasFrom=true}
            a.to=copy(second);a.valueUpdated=fourth;
        }else{
            a.mode=name==='Start'?'Style':name;
            if(args.length===3){
                a.hasFrom=true;
                a.from=copy(first);
                a.to=copy(second);
            }else a.to=copy(first);
        }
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
            const initial=from(a);
            const value=a.interpolator?S.broadcast(a.interpolator,[copy(initial),copy(a.to),t]):blend(initial,a.to,t);
            if(a.valueUpdated)S.broadcast(a.valueUpdated,[owner,copy(value)]);
            else if(a.mode)apply(owner,a.mode,value);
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
            if(name.startsWith('get_'))return copy(x[k]??defaults(k));
            x[k]=copy(a);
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
