// Bindable variables are independent of the input layer. A subscription
// owns its callback and can be suspended, rebound, or cleared as a group.
function polyReactive(M,S){
    const {v,v2,q,copy,color,ar,vec,clamp,slerp}=M;
    const prefix='Unity.XR.CoreUtils.Bindings.';
    const same=(a,b)=>a===b||a&&b&&a.id!==undefined&&a.id===b.id&&a.receiver===b.receiver;
    function equal(a,b){
        if(a===b)return true;
        if(typeof a==='number')return Number.isNaN(a)&&Number.isNaN(b);
        if(!a||!b||a.$node||b.$node)return false;
        if(a.$struct&&b.$struct)return Object.keys(a).every(k=>equal(a[k],b[k]));
        if(a.r!==undefined||a.x!==undefined)return ar(a).every((value,i)=>value===ar(b)[i]);
        return false;
    }
    function variable(value=0,check=true,compare=null,initialized=false,type=prefix+'Variables.BindableVariable`1'){
        return {$type:type,Value:copy(value),check,compare,initialized,list:[]};
    }
    const binding=(on,off)=>({$type:prefix+'EventBinding',on,off,bound:false});
    function toggle(b,active,clear=false){
        if(!b)return;
        if(b.bound!==active){
            b.bound=active;
            if(b.src&&b.fn){
                if(active)b.src.list.push(b);
                else{
                    const i=b.src.list.indexOf(b);
                    if(i>=0)b.src.list.splice(i,1);
                }
            }else S.broadcast(active?b.on:b.off,[]);
        }
        if(clear)b.src=b.fn=b.on=b.off=null;
    }
    function listen(x,fn,now){
        const b=binding();
        if(now&&fn)S.broadcast(fn,[copy(x.Value)]);
        b.src=x;b.fn=fn;
        toggle(b,true);
        return b;
    }
    function publish(x){
        // Snapshot invocation order. A callback can clear its own group.
        const callbacks=x.list.map(item=>item.fn),value=x.Value;
        for(const fn of callbacks)S.broadcast(fn,[copy(value)]);
    }
    function set(x,value,notify=true){
        if(x.list.length&&x.initialized&&x.check&&(x.compare?
            S.broadcast(x.compare,[copy(x.Value),copy(value)]):equal(x.Value,value)))return false;
        x.initialized=true;x.Value=copy(value);
        if(!x.list.length)return false;
        if(notify)publish(x);
        return true;
    }
    function tween(type){
        const kind=type.split('.').pop().replace('TweenableVariable','');
        const a=kind==='Color'?color(0,0,0,0):kind==='Vector2'?v2():kind==='Vector3'?v():
            kind==='Float'?0:q(0,0,0,0);
        const x=variable(a,true,null,false,type);
        Object.assign(x,{$tween:kind,initialValue:copy(a),target:copy(a),angleEqualityThreshold:.01,
            animationCurve:S.curves.call('AnimationCurve','EaseInOut',null,[0,0,1,1])});
        return x;
    }
    // XRI's scalar, vector and colour jobs use the squared length of
    // the whole delta. The snap belongs to the job result, so it remains
    // pending until the next evaluation, like a normal interpolation.
    const f32=Math.fround,snap2=f32(f32(.0005)*f32(.0005));
    function lerp(x,a,b,t){
        if(x.$tween==='Quaternion')return slerp(a,b,clamp(t));
        const scalar=x.$tween==='Float',start=scalar?[a]:ar(a),target=scalar?[b]:ar(b);
        const delta=start.map((n,i)=>f32(f32(target[i])-f32(n)));
        let square=0;
        for(const d of delta)square=f32(square+f32(d*d));
        if(square<snap2)return copy(b);
        const values=start.map((n,i)=>f32(f32(n)+f32(delta[i]*f32(t))));
        return scalar?values[0]:x.$tween==='Color'?color(...values):vec(values);
    }
    // Async XRI tweens publish the previous result on the next evaluation.
    // Reproduce the visible ordering without scheduling Unity jobs on SPECS.
    function complete(x){
        if(x.pending!==undefined){
            const value=x.pending;
            x.pending=undefined;set(x,value);
        }
    }
    function update(x,a,b,t,sequence=false){
        if(f32(t)>f32(.99999)){set(x,b);return}
        const sync=x.$tween==='Quaternion';
        if(sync&&2*Math.acos(clamp(Math.abs(M.dot(a,b)+a.w*b.w)))*M.deg<x.angleEqualityThreshold){set(x,b);return}
        if(sequence){
            const time=sync?t:Math.ceil(t*255)/255;
            t=S.curves.evaluate(x.animationCurve,time);
        }
        const value=lerp(x,a,b,t);
        if(sync)set(x,value);else x.pending=value;
    }
    function handle(x,t){
        if(equal(x.Value,x.target))return;
        complete(x);
        update(x,x.Value,x.target,t);
    }
    function advance(it){
        if(it.done)return false;
        const x=it.x;
        if(it.auto){handle(x,S.time.deltaTime*it.factor);return true}
        it.elapsed=it.elapsed===undefined?0:it.elapsed+S.time.deltaTime;
        complete(x);
        if(it.elapsed<it.duration){
            update(x,it.start,it.end,clamp(it.elapsed/it.duration),true);
            return true;
        }
        it.done=true;
        set(x,it.end);S.broadcast(it.callback,[]);
        return false;
    }
    function numbers(type,name,x,args,target){
        const dim=Number(type.slice(-1)),[a,b]=args;
        const array=p=>typeof p==='number'?Array(dim).fill(p):ar(p);
        if(name==='Equals')return +equal(x,a);
        if(name==='.ctor'||name==='op_Explicit'||name==='op_Implicit'){
            const coords=args.length===1?array(a):args.flatMap(z=>typeof z==='number'?[z]:ar(z));
            if(coords.length!==dim)throw Error('Invalid '+type+' constructor');
            const value=vec(coords);
            if(target?.$ref)S.write(target,value);
            return value;
        }
        const lhs=array(a),rhs=b===undefined?[]:array(b);
        return vec(lhs.map((z,i)=>name==='op_Addition'?z+rhs[i]:name==='op_Subtraction'?z-rhs[i]:
            name==='op_Multiply'?z*rhs[i]:name==='op_Division'?z/rhs[i]:-z));
    }
    function call(type,name,x,args,target){
        const [a,b,c,d]=args;
        if(type.startsWith('Unity.Mathematics.'))return numbers(type,name,x,args,target);
        if(name==='.ctor'){
            if(type===prefix+'BindingsGroup')return {$type:type,group:[]};
            if(type===prefix+'EventBinding')return binding(a,b);
            if(type.startsWith(prefix))return variable(a,b,c,d,type);
            return tween(type);
        }
        if(x.group){
            switch(name){
                case 'AddBinding':x.group.push(a);return;
                case 'ClearBinding':{
                    const index=x.group.indexOf(a);if(index>=0)x.group.splice(index,1);
                    toggle(a,false,true);return;
                }
                case 'Bind':case 'Unbind':case 'Clear':
                    for(const item of x.group.slice())toggle(item,name==='Bind',name==='Clear');
                    if(name==='Clear')x.group.length=0;
                    return;
            }
        }
        switch(name){
            case 'Bind':case 'Unbind':case 'ClearBinding':return toggle(x,name==='Bind',name==='ClearBinding');
            case 'get_IsBound':return +x.bound;
            case 'get_BindingCount':return x.list.length;
            case 'Subscribe':case 'SubscribeAndUpdate':return listen(x,a,name==='SubscribeAndUpdate');
            case 'Unsubscribe':
                for(let i=x.list.length-1;i>=0;i--)if(same(x.list[i].fn,a)){toggle(x.list[i],false);break}
                return;
            case 'get_Value':return copy(x.Value);
            case 'set_Value':x.pending=undefined;set(x,a);return;
            case 'BroadcastValue':return publish(x);
            case 'SetValueWithoutNotify':return +set(x,a,false);
            case 'ValueEquals':return +equal(x.Value,a);
            case 'HandleTween':return handle(x,a);
            case 'Dispose':return complete(x);
            case 'PlaySequence':return {$nativeSequence:true,$enumerator:true,$next:0,x,start:copy(a),end:copy(b),duration:c,callback:d};
            case 'StartAutoTween':return {$nativeSequence:true,$enumerator:true,$next:0,x,auto:true,factor:a};
        }
        const key=name.slice(4);
        if(name.startsWith('get_'))return copy(x[key]);
        if(name.startsWith('set_')){x[key]=copy(a);return}
        throw Error(type+'.'+name);
    }
    return {call,variable,set,publish,advance,complete};
}
