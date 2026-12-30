// Shared by authored animation curves, gradients, 2D light scripts and
// particle modules. Unity stores a stepped tangent as infinity.
function polyCurves(M,S){
    const {clamp,copy,color}=M;
    const mix=(a,b,t)=>a+(b-a)*t;
    const key=(time=0,value=0,inTangent=0,outTangent=0,inWeight=0,outWeight=0,weightedMode=0)=>
        ({$type:'Keyframe',time:Math.fround(time),value:Math.fround(value),
            inTangent:Math.fround(inTangent),outTangent:Math.fround(outTangent),
            inWeight:Math.fround(inWeight),outWeight:Math.fround(outWeight),weightedMode});
    const rgb=(c=color(0,0,0,0),time=0)=>({$type:'GradientColorKey',color:copy(c),time});
    const alpha=(a=0,time=0)=>({$type:'GradientAlphaKey',alpha:a,time});
    const zero=type=>type==='Keyframe'?key():type==='GradientColorKey'?rgb():alpha();
    const sort=keys=>keys.map(copy).sort((a,b)=>a.time-b.time);
    const curve=(keys=[],preWrapMode=8,postWrapMode=8)=>({$type:'AnimationCurve',keys:sort(keys),preWrapMode,postWrapMode});
    const ramp=(colorKeys=[rgb(color()),rgb(color(),1)],alphaKeys=[alpha(1),alpha(1,1)],mode=0,colorSpace=-1)=>
        ({$type:'Gradient',colorKeys:sort(colorKeys),alphaKeys:sort(alphaKeys),mode,colorSpace});
    function decode(raw){
        if(raw.$curve)return curve(raw.$curve.map(k=>key(k[0],k[1],k[2]??Infinity,k[3]??Infinity,k[5],k[6],k[4])),raw.pre,raw.post);
        return ramp(raw.$gradient.map(k=>rgb(color(k[1],k[2],k[3]),k[0])),raw.alpha.map(k=>alpha(k[1],k[0])),raw.mode,raw.space);
    }
    function search(keys,t){
        let lo=0,hi=keys.length;
        while(lo<hi){const mid=(lo+hi)>>1;if(keys[mid].time<=t)lo=mid+1;else hi=mid}
        return lo;
    }
    function wrap(t,lo,hi,mode){
        const span=hi-lo;
        if(!(span>0))return lo;
        if(mode===2||mode===4){
            const period=mode===4?span*2:span;
            const x=(t-lo)%period;
            const d=x<0?x+period:x;
            return d>span?hi-(d-span):lo+d;
        }
        return t<lo?lo:hi;
    }
    function bezier(a,b,c,d,t){
        const s=1-t;
        return a*s*s*s+3*b*s*s*t+3*c*s*t*t+d*t*t*t;
    }
    function evaluate(c,t){
        t=Math.fround(t);
        const keys=c.keys,n=keys.length;
        if(n<2)return n?Math.fround(keys[0].value):0;
        const lo=keys[0].time,hi=keys[n-1].time;
        if(t<lo||t>hi||t===hi&&c.postWrapMode===2)t=wrap(t,lo,hi,t<lo?c.preWrapMode:c.postWrapMode);
        const i=search(keys,t);
        if(i===0||i===n)return Math.fround(keys[i?i-1:0].value);
        const a=keys[i-1],b=keys[i],dt=b.time-a.time;
        if(dt<=0||!Number.isFinite(a.outTangent)||!Number.isFinite(b.inTangent))return Math.fround(a.value);
        const f=(t-a.time)/dt;
        if(f<=0)return Math.fround(a.value);
        if(!(a.weightedMode&2)&&!(b.weightedMode&1)){
            // Bake the Hermite polynomial in seconds at Single precision.
            // Normalizing the time and evaluating an equivalent polynomial
            // in double precision changes derivatives taken at close times.
            const r=Math.fround,duration=r(dt),inv=r(1/duration),square=r(inv*inv);
            const p=r(a.outTangent*duration),q=r(b.inTangent*duration),delta=r(b.value-a.value);
            const cubic=r(r(r(p+q)-delta)-delta),quadratic=r(r(r(r(3*delta)-p)-p)-q);
            const x=r(t-a.time),c3=r(r(cubic*square)*inv),c2=r(quadratic*square);
            const velocity=r(r(r(r(x*c3)+c2)*x)+a.outTangent);
            return r(r(velocity*x)+a.value);
        }
        const w0=a.weightedMode&2?clamp(a.outWeight):1/3;
        const w1=b.weightedMode&1?clamp(b.inWeight):1/3;
        // Weighted keys parameterize time as well as value. Invert the
        // monotonic time cubic, including flat slopes at either end.
        let l=0,r=1;
        for(let j=0;j<24;j++){
            const u=(l+r)*.5;
            if(bezier(0,w0,1-w1,1,u)<f)l=u;else r=u;
        }
        return Math.fround(bezier(a.value,a.value+w0*dt*a.outTangent,b.value-w1*dt*b.inTangent,b.value,(l+r)*.5));
    }
    const linear=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
    const gamma=c=>c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055;
    function lab(c,convert){
        const r=convert?linear(c.r):c.r,g=convert?linear(c.g):c.g,b=convert?linear(c.b):c.b;
        const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
        const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
        const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
        return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,
            .0259040371*l+.7827717662*m-.808675766*s];
    }
    function perceptual(a,b,t,convert){
        const x=lab(a,convert),y=lab(b,convert);
        const L=mix(x[0],y[0],t),A=mix(x[1],y[1],t),B=mix(x[2],y[2],t);
        const l=(L+.3963377774*A+.2158037573*B)**3;
        const m=(L-.1055613458*A-.0638541728*B)**3;
        const s=(L-.0894841775*A-1.291485548*B)**3;
        const r=4.0767416621*l-3.3077115913*m+.2309699292*s;
        const g=-1.2684380046*l+2.6097574011*m-.3413193965*s;
        const z=-.0041960863*l-.7034186147*m+1.707614701*s;
        const srgb=x=>Math.round(clamp(gamma(x))*255)/255;
        return convert?color(srgb(r),srgb(g),srgb(z)):color(r,g,z);
    }
    function segment(keys,t,fixed){
        if(t<=keys[0].time)return [keys[0],keys[0],0];
        const i=search(keys,t),a=keys[i-1];
        if(i===keys.length||t===a.time)return [a,a,0];
        const b=keys[i];
        return [a,b,fixed?1:(t-a.time)/(b.time-a.time)];
    }
    function gradient(g,t){
        t=clamp(Math.fround(t));
        const [left,right,f]=segment(g.colorKeys,t,g.mode===1),a=left.color,b=right.color;
        const c=g.mode===2?perceptual(a,b,f,g.colorSpace!==1):
            color(mix(a.r,b.r,f),mix(a.g,b.g,f),mix(a.b,b.b,f));
        const [ka,kb,u]=segment(g.alphaKeys,t,g.mode===1);
        // Evaluate returns four Singles. Preserve that boundary before a
        // caller converts a channel to Color32 or scales it by opacity.
        c.r=Math.fround(c.r);c.g=Math.fround(c.g);c.b=Math.fround(c.b);
        c.a=Math.fround(mix(ka.alpha,kb.alpha,u));
        return c;
    }
    function add(c,k){
        const i=search(c.keys,k.time);
        if(i&&c.keys[i-1].time===k.time)return -1;
        c.keys.splice(i,0,copy(k));return i;
    }
    const fields=['time','value','inTangent','outTangent','weightedMode','inWeight','outWeight'];
    const bits=new DataView(new ArrayBuffer(4));
    function curveHash(keys){
        if(!keys.length)return 0;
        // Keyframe floats, mode, weights and the serialized tangent field.
        let h=17;
        for(const k of keys){
            for(const f of fields){
                bits.setFloat32(0,k[f],true);
                h=(Math.imul(23,h)+(f==='weightedMode'?k[f]:bits.getInt32(0,true)))|0;
            }
            h=(Math.imul(23,h)+(k.tangentMode||0))|0;
        }
        return h;
    }
    function equals(a,b){
        if(a===b)return 1;
        if(!b||a.$type!==b.$type)return 0;
        if(a.keys)return +(a.preWrapMode===b.preWrapMode&&a.postWrapMode===b.postWrapMode&&
            a.keys.length===b.keys.length&&a.keys.every((k,i)=>fields.every(f=>k[f]===b.keys[i][f])));
        return +(a.mode===b.mode&&a.colorSpace===b.colorSpace&&
            a.alphaKeys.length===b.alphaKeys.length&&a.colorKeys.length===b.colorKeys.length&&
            a.alphaKeys.every((k,i)=>k.time===b.alphaKeys[i].time&&k.alpha===b.alphaKeys[i].alpha)&&
            a.colorKeys.every((k,i)=>k.time===b.colorKeys[i].time&&
                k.color.r===b.colorKeys[i].color.r&&k.color.g===b.colorKeys[i].color.g&&k.color.b===b.colorKeys[i].color.b));
    }
    function smooth(keys,i,bias){
        if(i<0||i>=keys.length||keys.length<2)return;
        const l=keys[i-1],m=keys[i],r=keys[i+1];
        const slope=(a,b)=>Math.fround(Math.fround(b.value-a.value)/Math.fround(b.time-a.time))||0;
        const before=l?slope(l,m):slope(m,r);
        const after=r?slope(m,r):before;
        m.inTangent=m.outTangent=Math.fround(.5*((1+bias)*before+(1-bias)*after));
        if(l)m.inWeight=Math.fround(1/3);
        if(r)m.outWeight=Math.fround(1/3);
    }
    function read(keys){
        if(Array.isArray(keys))return keys;
        if(!keys)throw S.exception('Null key data','System.ArgumentNullException');
        return keys.length?keys.values.slice(keys.first,keys.first+keys.length):[];
    }
    function output(dest,src){
        if(!dest||dest.length<src.length)throw S.exception('Not enough key storage','System.ArgumentException');
        for(let i=0;i<src.length;i++)S.put(dest.values,dest.first+i,copy(src[i]));
    }
    function gradientKeys(keys,fallback){
        if(!keys||keys.length<2||keys.length>8)return fallback;
        return sort(keys).map(k=>{
            if(k.color)k.color.a=1;
            k.time=Math.fround(Math.round(clamp(k.time)*65535)/65535);return k;
        });
    }
    function call(type,name,target,args){
        const [a,b,c,d]=args,x=S.get(target);
        if(name==='.ctor'){
            let result;
            if(type==='AnimationCurve')result=curve(a||[]);
            else if(type==='Gradient')result=ramp();
            else if(type==='GradientAlphaKey')result=alpha(a,b);
            else if(type==='GradientColorKey')result=rgb(a,b);
            else result=key(a,b,c,d,args[4],args[5],args.length>4?3:0);
            if(target?.$ref)S.write(target,result);
            return result;
        }
        if(name==='Evaluate')return type==='AnimationCurve'?evaluate(x,a):gradient(x,a);
        if(name==='EaseInOut'||name==='Linear'||name==='Constant'){
            if(name==='Constant')return curve(a===b?[key(a,c)]:[key(a,c),key(b,c)]);
            if(a===c)return curve([key(a,b)]);
            const slope=name==='Linear'?(d-b)/(c-a):0;
            return curve([key(a,b,0,slope),key(c,d,slope,0)]);
        }
        if(name==='Equals')return equals(x,a);
        if(name==='GetHashCode')return x.keys?curveHash(x.keys):S.identity(x);
        if(name==='SmoothTangents')return smooth(x.keys,a,b);
        if(name==='ClearKeys'){x.keys=[];return}
        if(name==='CopyFrom'){
            if(!a)throw S.exception('Null curve','System.ArgumentNullException');
            x.keys=a.keys.map(copy);x.preWrapMode=a.preWrapMode;x.postWrapMode=a.postWrapMode;return;
        }
        if(name==='GetKeys')return output(a,x.keys);
        if(name==='GetColorKeys')return output(a,x.colorKeys);
        if(name==='GetAlphaKeys')return output(a,x.alphaKeys);
        if(name==='SetColorKeys'){x.colorKeys=gradientKeys(read(a),x.colorKeys);return}
        if(name==='SetAlphaKeys'){x.alphaKeys=gradientKeys(read(a),x.alphaKeys);return}
        if(name==='get_colorKeyCount')return x.colorKeys.length;
        if(name==='get_alphaKeyCount')return x.alphaKeys.length;
        if(name==='get_length')return x.keys.length;
        if(name==='get_Item')return copy(x.keys[a]);
        if(name==='RemoveKey'){x.keys.splice(a,1);return}
        if(name==='MoveKey'){x.keys.splice(a,1);return add(x,b)}
        if(name==='AddKey'){
            if(args.length===1)return add(x,a);
            const i=add(x,key(a,b,0,0,Math.fround(1/3),Math.fround(1/3)));
            if(i>=0)for(let j=i-1;j<=i+1;j++)smooth(x.keys,j,0);
            return i;
        }
        if(name==='SetKeys'){
            if(x.keys){x.keys=sort(read(a));return}
            x.colorKeys=gradientKeys(read(a),x.colorKeys);x.alphaKeys=gradientKeys(read(b),x.alphaKeys);return;
        }
        const field=name.slice(4);
        if(name.startsWith('get_'))return Array.isArray(x[field])?x[field].map(copy):x[field];
        x[field]=field==='keys'?sort(a):field==='colorKeys'||field==='alphaKeys'?gradientKeys(a,x[field]):a;
    }
    return {call,decode,zero,evaluate,gradient};
}
