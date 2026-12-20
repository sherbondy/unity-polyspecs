// Host boundary of Unity.IntegerTime. Managed constructors, constants,
// operators and DiscreteTime are compiled from the installed Core module.
function polyIntegerTime(S){
    const {i64,time}=S,unity='Unity.IntegerTime.RationalTime';
    const count=v=>v?.m_Count??0;
    const rate=v=>v?.m_TicksPerSecond;
    const num=r=>r?.m_Numerator>>>0,den=r=>r?.m_Denominator>>>0;
    const same=(a,b)=>num(a)===num(b)&&den(a)===den(b);
    const normal={$type:unity+'+TicksPerSecond',$struct:true,m_Numerator:141120000,m_Denominator:1};
    const make=(n,r=normal)=>({$type:unity,$struct:true,m_Count:n,m_TicksPerSecond:S.val(r)});
    const bad=message=>{throw S.exception(message,'System.ArgumentException')};
    const limit=neg=>neg?i64.make(0,-2147483648):i64.make(4294967295,2147483647);
    const bounded=n=>n>=9223372036854775808?limit(false):n<=-9223372036854775808?limit(true):i64.from(n);
    const seconds=(n,r)=>num(r)?i64.value(n)*(den(r)/num(r)):0;

    // Reduce the ratio first, then cancel the input count against the
    // remaining denominator. Only a product outside Int64 uses floating
    // point. This order matters for long counters and fractional rates.
    const div=(a,b)=>i64.op('div.un',a,b);
    const rem=(a,b)=>i64.op('rem.un',a,b);
    function gcd(a,b){
        while(b){const r=rem(a,b);a=b;b=r}
        return a;
    }
    function change(n,source,target){
        if(same(source,target)||n===0)return n;
        const negative=i64.compare(n,0)<0;
        let value=negative?i64.neg(n):n;
        let mul=i64.op('mul',den(source),num(target));
        let divisor=i64.op('mul',den(target),num(source));
        const up=i64.compare(mul,divisor,true)>0;
        const ratio=gcd(mul,divisor);
        mul=div(mul,ratio);divisor=div(divisor,ratio);
        const factor=gcd(value,divisor);
        value=div(value,factor);divisor=div(divisor,factor);
        if(i64.compare(value,div(limit(negative),mul),true)>0){
            const scaled=i64.value(value,true)*i64.value(mul,true)/i64.value(divisor,true);
            return bounded((negative?-1:1)*(up?Math.ceil(scaled):Math.floor(scaled)));
        }
        const wide=i64.op('mul',value,mul);
        let result=div(wide,divisor);
        // Moving to a faster clock rounds away from zero. Moving to a
        // slower clock discards incomplete ticks.
        if(up&&rem(wide,divisor))result=i64.op('add',result,1);
        return negative?i64.neg(result):result;
    }
    function invoke(op,lhs,rhs,out){
        const x=S.get(lhs),y=S.get(rhs);
        if(op==='ValidRate')return +(den(x)>0);
        if(op==='FromDouble'){
            const n=den(y)?bounded(x*(num(y)/den(y))):0;
            return S.write(out,make(n,y));
        }
        const r=rate(x),m=count(x);
        if(op==='IsValid')return +(den(r)>0);
        if(op==='ToDouble'){
            if(!den(r))return bad('Invalid RationalTime TicksPerSecond.');
            return seconds(m,r);
        }
        if(op==='Convert'){
            if(same(r,y))return S.write(out,make(m,r));
            if(!den(r)||!den(y))return bad('Invalid parameter.');
            if(!num(r))return S.write(out,make(0));
            if(!num(y))return S.write(out,make(0,{}));
            return S.write(out,make(change(m,r,y),y));
        }
        if(!same(r,rate(y)))return bad('Mixed rate operations are not supported');
        const token={Add:'add',Subtract:'sub',Multiply:'mul',Divide:'div'}[op];
        if(!token)throw Error('Unknown RationalTime operation '+op);
        S.write(out,make(i64.op(token,m,count(y)),r));
    }

    let capture=make(0),now;
    function set(value){
        const r=rate(value),n=count(value);
        capture=make(n,r);
        time.captureDeltaTime=i64.compare(n,0)>0?seconds(n,r):0;
    }
    function read(){
        if(!time.inFixedTimeStep&&now)return S.val(now);
        return make(bounded(Math.round(time.time*num(normal))));
    }
    function advance(){
        if(!time.captureDeltaTime){now=null;return false}
        const r=rate(capture),n=count(capture),prior=read();
        const from=change(count(prior),rate(prior),r);
        const increment=time.timeScale===1?n:bounded(i64.value(n)*time.timeScale);
        now=make(i64.op('add',from,increment),r);
        time.deltaTime=seconds(increment,r);
        time.time=seconds(count(now),r);
        return true;
    }
    return {invoke,read,advance,set,regular:n=>set(make(n)),capture:()=>S.val(capture)};
}
