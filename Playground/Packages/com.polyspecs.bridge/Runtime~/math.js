// Plain data here deliberately keeps the simulation executable without Lens globals.
function polyMath() {
    const rad=Math.PI/180, deg=1/rad, axes=['x','y','z','w'];
    // Mathf compares against the lower bound first, even for dynamic
    // intervals whose endpoints have crossed or include an unordered value.
    const clamp=(x,lo=0,hi=1)=>x<lo?lo:x>hi?hi:x;
    const mix=(a,b,t)=>a+(b-a)*t;
    const repeat=(t,l)=>clamp(t-Math.floor(t/l)*l,0,l);
    const angle=(a,b)=>{const d=repeat(b-a,360);return d>180?d-360:d};
    const approach=(a,b,t)=>Math.abs(b-a)<=t?b:a+(b<a?-1:1)*t;
    const round=x=>Math.abs(x%1)===0.5 && Math.floor(x)%2===0?Math.floor(x):Math.round(x);
    const v=(x=0,y=0,z=0)=>({x,y,z});
    const v2=(x=0,y=0)=>({x,y});
    const q=(x=0,y=0,z=0,w=1)=>({x,y,z,w});
    const color=(r=1,g=1,b=1,a=1)=>({r,g,b,a});
    const vec=a=>a.length===2?v2(...a):a.length===4?q(...a):v(...a);
    const ar=a=>a.r!==undefined?[a.r,a.g,a.b,a.a]:a.w!==undefined?[a.x,a.y,a.z,a.w]:a.z!==undefined?[a.x,a.y,a.z]:[a.x,a.y];
    const copy=a=>{
        if(!a||typeof a!=='object'||a.$node||a.$asset)return a;
        if(!a.$type&&!a.$struct){
            if(a.x!==undefined&&a.y!==undefined&&a.width===undefined){
                if(a.w!==undefined)return {x:a.x,y:a.y,z:a.z,w:a.w};
                return a.z!==undefined?{x:a.x,y:a.y,z:a.z}:{x:a.x,y:a.y};
            }
            if(a.r!==undefined&&a.g!==undefined)return {r:a.r,g:a.g,b:a.b,a:a.a};
            if(a.position?.z!==undefined&&a.rotation?.w!==undefined&&!a.center){
                const p=a.position,r=a.rotation;
                return {position:{x:p.x,y:p.y,z:p.z},rotation:{x:r.x,y:r.y,z:r.z,w:r.w}};
            }
        }
        if(a.$fixed)return {...a,zero:copy(a.zero),values:a.values.map(copy)};
        if(a.$struct){
            const fields=Object.create(null);
            for(const key of Object.keys(a))fields[key]=copy(a[key]);
            return fields;
        }
        if(a.$type==='System.Collections.Generic.KeyValuePair`2')return {...a,Key:copy(a.Key),Value:copy(a.Value)};
        if(a.$type==='Matrix4x4'||a.$type==='BoundsInt+PositionEnumerator'||a.$type==='RectInt+PositionEnumerator')return {...a};
        if(a.$type==='Plane')return {...a,normal:copy(a.normal)};
        if(a.center&&a.size&&a.min&&a.max)return a.position?
            {...a,position:copy(a.position),center:copy(a.center),size:copy(a.size),min:copy(a.min),max:copy(a.max)}:
            {...a,center:copy(a.center),size:copy(a.size),extents:copy(a.extents),min:copy(a.min),max:copy(a.max)};
        if(a.$type==='UI.Navigation'||a.$type==='Keyframe'||a.$type==='GradientAlphaKey')return {...a};
        if(a.$type==='GradientColorKey')return {...a,color:copy(a.color)};
        if(a.$type)return a;
        if(a.position&&a.rotation)return {position:copy(a.position),rotation:copy(a.rotation)};
        if(a.origin&&a.direction)return {origin:copy(a.origin),direction:copy(a.direction)};
        if(a.x!==undefined&&a.y!==undefined&&a.width!==undefined)return {...a};
        return a;
    };
    const v3=a=>v(a.x,a.y,a.z);
    const mul=(a,b)=>v(a.x*b.x,a.y*b.y,(a.z||0)*(b.z||0));
    const div=(a,b)=>v(b.x?a.x/b.x:0,b.y?a.y/b.y:0,b.z?a.z/b.z:0);
    const add=(a,b)=>v(a.x+b.x,a.y+b.y,(a.z||0)+(b.z||0));
    const sub=(a,b)=>v(a.x-b.x,a.y-b.y,(a.z||0)-(b.z||0));
    const scale=(a,k)=>v(a.x*k,a.y*k,(a.z||0)*k);
    const dot=(a,b)=>a.x*b.x+a.y*b.y+(a.z||0)*(b.z||0);
    const len=a=>Math.sqrt(dot(a,a));
    const unit=a=>{const d=len(a);return d>1e-8?scale(a,1/d):v()};
    const cross=(a,b)=>v(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
    const qnorm=a=>{const n=Math.sqrt(dot(a,a)+a.w*a.w);return n>1e-8?q(a.x/n,a.y/n,a.z/n,a.w/n):q()};
    const inv=a=>q(-a.x,-a.y,-a.z,a.w);
    const product=(a,b)=>q(a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,a.w*b.y+a.y*b.w+a.z*b.x-a.x*b.z,
        a.w*b.z+a.z*b.w+a.x*b.y-a.y*b.x,a.w*b.w-dot(a,b));
    // Quaternion-vector product without allocating four intermediate vectors.
    const rotate=(a,b)=>{
        const bx=b.x,by=b.y,bz=b.z||0,x=a.x,y=a.y,z=a.z,w=a.w;
        const tx=2*(y*bz-z*by),ty=2*(z*bx-x*bz),tz=2*(x*by-y*bx);
        return v(bx+w*tx+(y*tz-z*ty),by+w*ty+(z*tx-x*tz),bz+w*tz+(x*ty-y*tx));
    };
    function axisAngle(d,axis) {
        const k=Math.sin(d*rad/2),a=unit(axis);
        return q(a.x*k,a.y*k,a.z*k,Math.cos(d*rad/2));
    }
    function canonicalRotation(r){
        // A matrix with non-positive trace is converted using its largest
        // diagonal. Choose the same sign for subsequent component reads.
        const a=Math.abs(r.x),b=Math.abs(r.y),c=Math.abs(r.z);
        const major=a>=b&&a>=c?r.x:b>=c?r.y:r.z;
        if((Math.abs(r.w)>.5?r.w:major)<0)return q(-r.x,-r.y,-r.z,-r.w);
        return r;
    }
    const f32=Math.fround,aligned=f32(.999999);
    function nativeUnit(a){
        const x=f32(a.x),y=f32(a.y),z=f32(a.z||0);
        const r=f32(Math.sqrt(f32(f32(f32(x*x)+f32(y*y))+f32(z*z))));
        return r>1e-12?v(f32(x/r),f32(y/r),f32(z/r)):v();
    }
    function fromTo(from,to){
        const start=nativeUnit(from),end=nativeUnit(to);
        const d=f32(f32(f32(start.x*end.x)+f32(start.y*end.y))+f32(start.z*end.z));
        // Unity returns identity once the normalized dot product is within
        // one part per million of aligned. Tiny residual corrections bias
        // iterative chains if they continue to rotate below that threshold.
        if(d>aligned)return q();
        if(d< -aligned){
            const axis=Math.abs(start.x)>aligned?v(0,1):v(1);
            const p=unit(sub(axis,scale(start,dot(start,axis))));
            return canonicalRotation(q(p.x,p.y,p.z,0));
        }
        const twice=(x,y,z,w)=>f32(f32(x*y)-f32(z*w));
        const c=v(twice(start.y,end.z,start.z,end.y),twice(start.z,end.x,start.x,end.z),
            twice(start.x,end.y,start.y,end.x));
        const w=d<-.99?dot(c,c)/(1-d):1+d;
        return canonicalRotation(qnorm(q(c.x,c.y,c.z,w)));
    }
    function euler(a,y,z) {
        const p=typeof a==='number'?v(a,y,z):a;
        return product(axisAngle(p.y,v(0,1,0)),product(axisAngle(p.x,v(1)),axisAngle(p.z,v(0,0,1))));
    }
    function angles(a) {
        const x=Math.asin(clamp(2*(a.w*a.x-a.y*a.z),-1,1));
        const y=Math.atan2(2*(a.w*a.y+a.z*a.x),1-2*(a.x*a.x+a.y*a.y));
        const z=Math.atan2(2*(a.w*a.z+a.x*a.y),1-2*(a.x*a.x+a.z*a.z));
        return v(repeat(x*deg,360),repeat(y*deg,360),repeat(z*deg,360));
    }
    function look(fwd,up=v(0,1,0)) {
        const f=unit(fwd);
        if(!len(f))return q();
        if(len(cross(f,up))<1e-6)return fromTo(v(0,0,1),f);
        const a=euler(-Math.asin(clamp(f.y,-1,1))*deg,Math.atan2(f.x,f.z)*deg,0);
        const u=rotate(inv(a),up);
        return canonicalRotation(product(a,axisAngle(Math.atan2(-u.x,u.y)*deg,v(0,0,1))));
    }
    function slerp(a,b,t,linear,unclamped=false) {
        const d=dot(a,b)+a.w*b.w,sign=d<0?-1:1;
        // Unity uses a normalized linear blend for nearly parallel quaternions.
        linear=linear||Math.abs(d)>.95;
        const theta=Math.acos(clamp(Math.abs(d))),k=Math.sin(theta);
        if(!unclamped)t=clamp(t);
        const u=linear||k<1e-6?1-t:Math.sin((1-t)*theta)/k;
        const w=sign*(linear||k<1e-6?t:Math.sin(t*theta)/k);
        return qnorm(q(a.x*u+b.x*w,a.y*u+b.y*w,a.z*u+b.z*w,a.w*u+b.w*w));
    }
    const qBits=new Float32Array(1),qInt=new Int32Array(qBits.buffer);
    function floatHash(f){
        if(Number.isNaN(f))return 0x7f800000;
        if(!f)return 0;
        qBits[0]=f;return qInt[0];
    }
    // Managed operators take and return single-precision structs. Keep
    // the renderer's intermediate calculations at their native precision.
    function single(a){
        return a.w!==undefined?q(f32(a.x),f32(a.y),f32(a.z),f32(a.w)):
            a.z!==undefined?v(f32(a.x),f32(a.y),f32(a.z)):v2(f32(a.x),f32(a.y));
    }
    function scalarOrVector(a,name){
        return typeof a==='object'?single(a):name==='GetHashCode'?a:f32(a);
    }
    function quat(name,x,args){
        return scalarOrVector(rotationOp(name,x,args),name);
    }
    function rotationOp(name,x,args) {
        const [a,b,t]=args;
        const cosine=()=>f32(f32(a.x)*f32(b.x)+f32(a.y)*f32(b.y)+f32(a.z)*f32(b.z)+f32(a.w)*f32(b.w));
        const dist=()=>{
            const cos=Math.abs(cosine());
            return cos>aligned?0:f32(2*deg*Math.acos(clamp(cos)));
        };
        switch(name) {
            case 'get_identity':return q();
            case 'get_eulerAngles':return angles(x);
            case 'get_normalized':return qnorm(x);
            case 'Dot':return cosine();
            case 'Set':return q(...args);
            case 'set_eulerAngles':return euler(a);
            case 'SetFromToRotation':return fromTo(a,b);
            case 'SetLookRotation':return look(...args);
            case 'Equals':return +(a!=null&&x.x===a.x&&x.y===a.y&&x.z===a.z&&x.w===a.w);
            case 'GetHashCode':return floatHash(x.x)^(floatHash(x.y)<<2)^(floatHash(x.z)>>2)^(floatHash(x.w)>>1);
            case 'LerpUnclamped':case 'SlerpUnclamped':return slerp(a,b,t,name==='LerpUnclamped',true);
            case 'Euler':{
                // Unity converts each supplied degree value to single-precision
                // radians. At 180 degrees the sign selects the slerp arc.
                const p=typeof a==='number'?v(a,b,t):a;
                const radians=x=>Math.fround(Math.fround(rad)*Math.fround(x))*deg;
                return euler(radians(p.x),radians(p.y),radians(p.z));
            }
            case 'LookRotation':return look(...args);
            case 'FromToRotation':return fromTo(a,b);
            case 'AngleAxis':return len(b)>1e-12?axisAngle(Math.fround(Math.fround(rad)*Math.fround(a))*deg,b):q();
            case 'Inverse':return inv(a);
            case 'Normalize':return qnorm(a||x);
            case 'Lerp':case 'Slerp':return slerp(a,b,t,name==='Lerp');
            case 'Angle':return dist();
            case 'RotateTowards':{
                const angle=dist();
                return angle===0?copy(b):slerp(a,b,Math.min(1,t/angle),false,true);
            }
            case 'op_Multiply':return b.w===undefined?rotate(a,b):product(a,b);
            case 'op_Equality':return +(cosine()>aligned);
            case 'op_Inequality':return +(cosine()<=aligned);
            default:throw Error('Quaternion.'+name);
        }
    }
    // Vector slerp interpolates length independently of direction. In the
    // antipodal case Unity chooses the same stable perpendicular as
    // OrthoNormalize. No quaternion hemisphere flip is involved.
    function turnVector(a,b,step,distance){
        const moving=distance!==undefined;
        const l=len(a),r=len(b),ab=sub(b,a);
        const near=()=>{
            if(!moving)return add(a,scale(ab,step));
            const d=len(ab);
            return d<=Math.abs(distance)?copy(b):add(a,scale(ab,distance/d));
        };
        if(l<1e-5||r<1e-5)return near();
        const start=scale(a,1/l),end=scale(b,1/r);
        const c=clamp(dot(start,end),-1,1);
        if(c>1-1e-6)return near();
        const opposite=c< -1+1e-6;
        const axis=opposite?unit(Math.abs(start.z)>.70710678?v(0,-start.z,start.y):v(-start.y,start.x,0)):
            unit(cross(start,end));
        const angle=opposite?Math.PI:Math.acos(c);
        const theta=moving?(opposite?step:Math.min(step,angle)):angle*step;
        const length=moving?(l<r?Math.min(l+distance,r):Math.max(l-distance,r)):mix(l,r,step);
        return scale(add(scale(start,Math.cos(theta)),scale(cross(axis,start),Math.sin(theta))),length);
    }
    function vector(type,name,x,args){
        return scalarOrVector(vectorOp(type,name,x,args),name);
    }
    function vectorOp(type,name,x,args) {
        const [a,b,t]=args;
        const cast=A=>type==='Vector2'?v2(A.x,A.y):v3(A);
        switch(name) {
            case 'Magnitude':return len(a);
            case 'Slerp':case 'SlerpUnclamped':return turnVector(a,b,name==='Slerp'?clamp(t):t);
            case 'RotateTowards':return turnVector(a,b,t,args[3]);
            case 'get_magnitude':return len(x);
            case 'get_sqrMagnitude':return dot(x,x);
            case 'SqrMagnitude':return dot(a,a);
            case 'get_normalized':case 'Normalize':{
                const input=single(a||x),magnitude=f32(len(input));
                return cast(magnitude>1e-5?scale(input,1/magnitude):v());
            }
            case 'Equals':return +(a!=null&&a.w===undefined&&a.width===undefined&&a.x===x.x&&a.y===x.y&&a.z===x.z);
            case 'GetHashCode':return floatHash(x.x)^(floatHash(x.y)<<2)^(type==='Vector3'?floatHash(x.z)>>2:0);
            case 'get_positiveInfinity':return cast(v(Infinity,Infinity,Infinity));
            case 'get_negativeInfinity':return cast(v(-Infinity,-Infinity,-Infinity));
            case 'get_zero':return cast(v());
            case 'get_one':return cast(v(1,1,1));
            case 'get_up':return cast(v(0,1));
            case 'get_down':return cast(v(0,-1));
            case 'get_right':return cast(v(1));
            case 'get_left':return cast(v(-1));
            case 'get_fwd':case 'get_forward':return v(0,0,1);
            case 'get_back':return v(0,0,-1);
            case 'op_Addition':return cast(add(a,b));
            case 'op_Subtraction':return cast(sub(a,b));
            case 'op_UnaryNegation':return cast(scale(a,-1));
            case 'op_Multiply':return cast(typeof a==='number'?scale(b,a):typeof b==='number'?scale(a,b):mul(a,b));
            case 'op_Division':return cast(typeof b==='number'?scale(a,1/b):div(a,b));
            case 'op_Implicit':return a.z===undefined?v3(a):v2(a.x,a.y);
            case 'op_Equality':return +(len(sub(a,b))<1e-5);
            case 'op_Inequality':return +(len(sub(a,b))>=1e-5);
            case 'Distance':return len(sub(a,b));
            case 'Dot':return dot(a,b);
            case 'Cross':return cross(a,b);
            case 'Lerp':case 'LerpUnclamped':return cast(add(a,scale(sub(b,a),name==='Lerp'?clamp(t):t)));
            case 'ClampMagnitude':return cast(len(a)>b?scale(unit(a),b):a);
            case 'MoveTowards':{const delta=sub(b,a);return cast(len(delta)<=t?b:add(a,scale(unit(delta),t)))}
            case 'Scale':return cast(b===undefined?mul(x,a):mul(a,b));
            case 'Min':case 'Max':{const fn=name==='Min'?Math.min:Math.max;return cast(v(fn(a.x,b.x),fn(a.y,b.y),fn(a.z,b.z)))}
            case 'Perpendicular':return v2(-a.y,a.x);
            case 'SignedAngle':{
                const orientation=type==='Vector2'?a.x*b.y-a.y*b.x:dot(t,cross(a,b));
                return vector(type,'Angle',null,[a,b])*(orientation<0?-1:1);
            }
            case 'AngleBetween':return Math.acos(clamp(dot(unit(a),unit(b)),-1,1));
            case 'Exclude':return vector(type,'ProjectOnPlane',null,[b,a]);
            case 'Angle':{
                const exact=t=>v(f32(t.x),f32(t.y),f32(t.z||0)),x=exact(a),y=exact(b);
                const d=f32(Math.sqrt(f32(dot(x,x))*f32(dot(y,y))));
                return d<1e-15?0:f32(Math.acos(clamp(f32(f32(dot(x,y))/d),-1,1))*deg);
            }
            case 'Project':return scale(b,dot(a,b)/Math.max(dot(b,b),1e-10));
            case 'ProjectOnPlane':return sub(a,scale(b,dot(a,b)/Math.max(dot(b,b),1e-10)));
            case 'Reflect':return cast(sub(a,scale(b,2*dot(a,b))));
            case 'ToString':return '('+ar(x).map(n=>n.toFixed(2)).join(', ')+')';
            default:throw Error(type+'.'+name);
        }
    }
    const gammaToLinear=x=>x<=.04045?x/12.92:x<1?Math.pow((x+.055)/1.055,2.4):Math.pow(x,2.2);
    const linearToGamma=x=>x<=0?0:x<=.0031308?12.92*x:x<1?1.055*Math.pow(x,1/2.4)-.055:Math.pow(x,1/2.2);
    function rgbToHsv(c){
        const {r,g,b}=c,hi=Math.max(r,g,b),delta=hi-Math.min(r,g,b);
        if(!delta||!hi)return [0,0,hi];
        let h=(hi===r?(g-b)/delta:hi===g?2+(b-r)/delta:4+(r-g)/delta)/6;
        if(h<0)h++;
        return [h,delta/hi,hi];
    }
    function tint(name,args,x) {
        const [a,b,t]=args;
        const constants={red:[1,0,0],green:[0,1,0],blue:[0,0,1],white:[1,1,1],black:[0,0,0],yellow:[1,0.9215686,0.0156863],magenta:[1,0,1],cyan:[0,1,1],gray:[.5,.5,.5],grey:[.5,.5,.5],clear:[0,0,0,0]};
        if(name==='get_grayscale')return x.r*.299+x.g*.587+x.b*.114;
        if(name==='get_maxColorComponent')return Math.max(x.r,x.g,x.b);
        if(name==='get_gamma'||name==='get_linear'){
            const f=name==='get_gamma'?linearToGamma:gammaToLinear;
            return color(f(x.r),f(x.g),f(x.b),x.a);
        }
        if(name.startsWith('get_'))return color(...constants[name.slice(4)]);
        if(name==='op_Implicit')return a.r===undefined?color(a.x,a.y,a.z,a.w):q(a.r,a.g,a.b,a.a);
        if(name==='HSVToRGB'){
            if(!b)return color(t,t,t);
            const h=a*6;
            if(!t||h< -1||h>=7)return color(0,0,0);
            const ch=n=>{
                const f=(n+h+6)%6;
                const value=t*(1-b*clamp(Math.min(f,4-f)));
                return args.length>3&&!args[3]?clamp(value):value;
            };
            return color(ch(5),ch(3),ch(1));
        }
        if(name==='op_Equality'||name==='op_Inequality'){
            const d=(a.r-b.r)**2+(a.g-b.g)**2+(a.b-b.b)**2+(a.a-b.a)**2;
            return +((d<1e-10)===(name==='op_Equality'));
        }
        return color(...['r','g','b','a'].map(k=>{
            const u=typeof a==='number'?a:a[k],w=typeof b==='number'?b:b[k];
            if(name==='op_Multiply')return u*w;
            if(name==='op_Division')return u/w;
            if(name==='op_Addition')return u+w;
            if(name==='op_Subtraction')return u-w;
            return mix(u,w,name==='Lerp'?clamp(t):t);
        }));
    }
    function scalar(name,args) {
        const [a,b,t]=args;
        switch(name) {
            case 'GammaToLinearSpace':return gammaToLinear(a);
            case 'LinearToGammaSpace':return linearToGamma(a);
            case 'Gamma':return Math.abs(a)>b?a:Math.sign(a)*Math.pow(Math.abs(a)/b,t)*b;
            case 'IsPowerOfTwo':return +((a&(a-1))===0);
            case 'NextPowerOfTwo':case 'ClosestPowerOfTwo':{
                const p=((a>>>0)>0x80000000||!a)?0:1<<(32-Math.clz32(a-1));
                if(name==='NextPowerOfTwo')return p;
                const lo=p>>1;
                return ((a-lo)|0)<((p-a)|0)?lo:p;
            }
            case 'Ceiling':case 'CeilToInt':return Math.ceil(a);
            case 'FloorToInt':return Math.floor(a);
            case 'RoundToInt':case 'Round':return round(a);
            case 'Clamp':return clamp(a,b,t);
            case 'Clamp01':return clamp(a);
            case 'DeltaAngle':return angle(a,b);
            case 'InverseLerp':return b===a?0:clamp((t-a)/(b-a));
            case 'Lerp':return mix(a,b,clamp(t));
            case 'LerpAngle':return a+angle(a,b)*clamp(t);
            case 'LerpUnclamped':return mix(a,b,t);
            case 'Log':return b===undefined?Math.log(a):Math.log(a)/Math.log(b);
            case 'MoveTowards':return approach(a,b,t);
            case 'MoveTowardsAngle':return approach(a,a+angle(a,b),t);
            case 'PingPong':return b-Math.abs(repeat(a,b*2)-b);
            case 'Repeat':return repeat(a,b);
            case 'Sign':return a>=0?1:-1;
            case 'SmoothStep':{const u=clamp(t);return mix(a,b,u*u*(3-2*u))}
            case 'Approximately':return +(Math.abs(a-b)<Math.max(1e-6*Math.max(Math.abs(a),Math.abs(b)),1e-44));
            case 'Truncate':return Math.trunc(a);
            default:return Math[name.toLowerCase()](...(Array.isArray(a)?a:args));
        }
    }
    return {rad,deg,axes,round,single,clamp,mix,v,v2,vec,q,color,ar,copy,v3,mul,div,add,sub,scale,dot,len,unit,cross,qnorm,inv,product,rotate,axisAngle,euler,angles,fromTo,look,slerp,quat,vector,tint,rgbToHsv,floatHash,scalar};
}
