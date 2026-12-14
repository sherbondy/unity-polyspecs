// Plain data here deliberately keeps the simulation executable without Lens globals.
function polyMath() {
    const rad=Math.PI/180, deg=1/rad, axes=['x','y','z','w'];
    const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(x,hi));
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
    function fromTo(from,to){
        const start=unit(from),end=unit(to),d=dot(start,end);
        if(d<-.999999){
            const axis=cross(start,Math.abs(start.y)<.95?v(0,1):v(1));
            return axisAngle(180,axis);
        }
        const c=cross(start,end);
        return qnorm(q(c.x,c.y,c.z,1+d));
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
        const a=euler(-Math.asin(clamp(f.y,-1,1))*deg,Math.atan2(f.x,f.z)*deg,0);
        const u=rotate(inv(a),up);
        return product(a,axisAngle(Math.atan2(-u.x,u.y)*deg,v(0,0,1)));
    }
    function slerp(a,b,t,linear) {
        const d=dot(a,b)+a.w*b.w,sign=d<0?-1:1;
        // Unity uses a normalized linear blend for nearly parallel quaternions.
        linear=linear||Math.abs(d)>.95;
        const theta=Math.acos(clamp(Math.abs(d))),k=Math.sin(theta);
        t=clamp(t);
        const u=linear||k<1e-6?1-t:Math.sin((1-t)*theta)/k;
        const w=sign*(linear||k<1e-6?t:Math.sin(t*theta)/k);
        return qnorm(q(a.x*u+b.x*w,a.y*u+b.y*w,a.z*u+b.z*w,a.w*u+b.w*w));
    }
    function quat(name,x,args) {
        const [a,b,t]=args;
        const dist=()=>2*deg*Math.acos(clamp(Math.abs(dot(a,b)+a.w*b.w)));
        switch(name) {
            case 'get_identity':return q();
            case 'get_eulerAngles':return angles(x);
            case 'Euler':return euler(...args);
            case 'LookRotation':return look(...args);
            case 'FromToRotation':return fromTo(a,b);
            case 'AngleAxis':return axisAngle(a,b);
            case 'Inverse':return inv(a);
            case 'Normalize':return qnorm(a||x);
            case 'Lerp':case 'Slerp':return slerp(a,b,t,name==='Lerp');
            case 'Angle':return dist();
            case 'RotateTowards':return slerp(a,b,t/Math.max(dist(),1e-6));
            case 'op_Multiply':return b.w===undefined?rotate(a,b):product(a,b);
            case 'op_Equality':return +(dot(a,b)+a.w*b.w>0.999999);
            case 'op_Inequality':return +(dot(a,b)+a.w*b.w<=0.999999);
            default:throw Error('Quaternion.'+name);
        }
    }
    function vector(type,name,x,args) {
        const [a,b,t]=args;
        const cast=A=>type==='Vector2'?v2(A.x,A.y):v3(A);
        switch(name) {
            case 'get_magnitude':return len(x);
            case 'get_sqrMagnitude':return dot(x,x);
            case 'SqrMagnitude':return dot(a,a);
            case 'get_normalized':return cast(unit(x));
            case 'Normalize':return cast(unit(a||x));
            case 'get_zero':return cast(v());
            case 'get_one':return cast(v(1,1,1));
            case 'get_up':return cast(v(0,1));
            case 'get_down':return cast(v(0,-1));
            case 'get_right':return cast(v(1));
            case 'get_left':return cast(v(-1));
            case 'get_forward':return v(0,0,1);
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
            case 'Angle':return len(a)*len(b)<1e-15?0:Math.acos(clamp(dot(unit(a),unit(b)),-1,1))*deg;
            case 'Project':return scale(b,dot(a,b)/Math.max(dot(b,b),1e-10));
            case 'ProjectOnPlane':return sub(a,scale(b,dot(a,b)/Math.max(dot(b,b),1e-10)));
            case 'Reflect':return cast(sub(a,scale(b,2*dot(a,b))));
            case 'ToString':return '('+ar(x).map(n=>n.toFixed(2)).join(', ')+')';
            default:throw Error(type+'.'+name);
        }
    }
    function tint(name,args) {
        const [a,b,t]=args;
        const constants={red:[1,0,0],green:[0,1,0],blue:[0,0,1],white:[1,1,1],black:[0,0,0],yellow:[1,0.9215686,0.0156863],magenta:[1,0,1],cyan:[0,1,1],gray:[.5,.5,.5],grey:[.5,.5,.5],clear:[0,0,0,0]};
        if(name.startsWith('get_'))return color(...constants[name.slice(4)]);
        if(name==='HSVToRGB'){
            const ch=n=>t-t*b*clamp(Math.min((n+a*6)%6,4-(n+a*6)%6));
            return color(ch(5),ch(3),ch(1));
        }
        if(name==='op_Equality'||name==='op_Inequality')return +(ar(a).every((k,i)=>Math.abs(k-ar(b)[i])<1e-5)===(name==='op_Equality'));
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
    return {rad,deg,axes,round,clamp,mix,v,v2,vec,q,color,ar,copy,v3,mul,div,add,sub,scale,dot,len,unit,cross,qnorm,inv,product,rotate,axisAngle,euler,angles,fromTo,look,slerp,quat,vector,tint,scalar};
}
