// Shared by authored animation curves, gradients, 2D light scripts and
// particle modules. Unity stores a stepped tangent as infinity.
function polyCurves(M,S){
    const {clamp,copy,color}=M;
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
    const linear=c=>c>=1?c**fp(2.2):c<=fp(.04045)?c/fp(12.92):fp(fp(c+fp(.055))/fp(1.055))**fp(2.4);
    // Quantize linear RGB on the sRGB byte grid before decoding back to
    // Color. Mantissa interpolation follows Fabian Giesen's public-domain
    // method (https://gist.github.com/rygorous/2203834). Coefficients are
    // derived from the sRGB transfer curve in tests/curves.test.mjs.
    const srgbCoefficients=[
        115,13,122,13,128,13,135,13,141,13,148,13,154,13,161,13,
        167,26,180,26,193,26,206,26,218,26,231,26,244,26,257,26,
        270,51,296,51,321,51,347,51,373,51,399,51,424,51,450,51,
        476,103,527,103,579,103,630,103,682,103,733,103,785,103,836,103,
        888,206,991,206,1094,206,1197,206,1300,206,1403,197,1501,188,1595,181,
        1687,344,1858,322,2019,304,2171,288,2315,274,2452,262,2583,252,2709,242,
        2831,459,3060,430,3275,405,3477,384,3670,366,3853,350,4028,336,4195,323,
        4359,612,4664,574,4951,541,5222,513,5478,489,5722,467,5956,448,6180,431,
        6398,817,6806,766,7189,722,7550,685,7892,653,8218,624,8530,598,8829,576,
        9119,1091,9664,1022,10175,964,10657,914,11114,871,11549,833,11966,799,12365,768,
        12753,1456,13480,1365,14162,1287,14805,1221,15415,1163,15996,1112,16552,1066,17085,1025,
        17602,1944,18574,1822,19484,1718,20342,1629,21157,1552,21932,1484,22674,1423,23385,1369,
        24076,2595,25372,2432,26587,2294,27733,2175,28820,2072,29856,1981,30845,1900,31795,1827
    ];
    function srgb(x){
        if(!(x>=1/8192))return 0;
        if(x>=1)return fp(x**fp(1/2.2));
        bits.setFloat32(0,x);
        const u=bits.getUint32(0),j=((u>>>20)-912)*2;
        const byte=(srgbCoefficients[j]*512+srgbCoefficients[j+1]*((u>>>12)&255))>>>16;
        return fp(byte*fp(1/255));
    }
    const dot=(a,x,b,y,c,z)=>fp(fp(fp(a)*x)+fp(fp(fp(b)*y)+fp(fp(c)*z)));
    const cube=v=>fp(fp(v*v)*v);
    // The change of basis from cube-root LMS to Oklab is linear.
    // Interpolate before it so the two inverse transforms cancel without
    // rounding the endpoints a second time.
    function coneResponse(c,convert){
        const r=convert?fp(linear(fp(c.r))):fp(c.r);
        const g=convert?fp(linear(fp(c.g))):fp(c.g);
        const b=convert?fp(linear(fp(c.b))):fp(c.b);
        return [fp(Math.cbrt(dot(.4122214708,r,.5363325363,g,.0514459929,b))),
            fp(Math.cbrt(dot(.2119034982,r,.6806995451,g,.1073969566,b))),
            fp(Math.cbrt(dot(.0883024619,r,.2817188376,g,.6299787005,b)))];
    }
    function perceptual(a,b,t,convert){
        const x=coneResponse(a,convert),y=a===b?x:coneResponse(b,convert);
        const l=cube(blend(x[0],y[0],t)),m=cube(blend(x[1],y[1],t)),s=cube(blend(x[2],y[2],t));
        const r=dot(4.0767416621,l,-3.3077115913,m,.2309699292,s);
        const g=dot(-1.2684380046,l,2.6097574011,m,-.3413193965,s);
        const z=dot(-.0041960863,l,-.7034186147,m,1.707614701,s);
        return convert?color(srgb(r),srgb(g),srgb(z)):color(r,g,z);
    }
    // Key positions are UInt16 ticks. Evaluation keeps the fractional part
    // of the sample time and rounds each interpolation operation to Single.
    const fp=Math.fround;
    function blend(a,b,t){
        a=fp(a);b=fp(b);
        return fp(a+fp(fp(b-a)*t));
    }
    const keyTick=k=>Math.round(fp(clamp(fp(k.time))*65535));
    function segment(keys,t,fixed){
        let last=keys[0],start=keyTick(last);
        if(t<=start)return [last,last,0];
        for(let i=1;i<keys.length;i++){
            const next=keys[i],end=keyTick(next);
            if(t<=end)return fixed?[next,next,0]:[last,next,fp(fp(t-start)/(end-start))];
            last=next;start=end;
        }
        // The last span is evaluated at weight one when time exceeds
        // the final key. For large changes this can round differently.
        return fixed||keys.length===1?[last,last,0]:[keys[keys.length-2],last,1];
    }
    function gradient(g,t){
        t=fp(clamp(fp(t))*65535);
        const [left,right,f]=segment(g.colorKeys,t,g.mode===1),a=left.color,b=right.color;
        const c=g.mode===2?perceptual(a,b,f,g.colorSpace!==1):
            color(blend(a.r,b.r,f),blend(a.g,b.g,f),blend(a.b,b.b,f));
        const [ka,kb,u]=segment(g.alphaKeys,t,g.mode===1);
        c.r=fp(c.r);c.g=fp(c.g);c.b=fp(c.b);
        c.a=blend(ka.alpha,kb.alpha,u);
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
            k.time=fp(keyTick(k)/65535);return k;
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
