// Plain data here deliberately keeps the simulation executable without Lens globals.
function polyMath(native=null,version=0) {
    const arcInput=native?.arc?new Float32Array(3):null;
    const arcOutput=arcInput?new Float32Array(3):null;
    const inverseInput=arcInput?new Float32Array(6):null;
    const directInput=arcInput?new Float32Array(4):null;
    const directOutput=arcInput?new Float32Array(6):null;
    function nativeArc(kind,value,t){
        if(!arcInput)return false;
        arcInput[0]=kind;arcInput[1]=value;arcInput[2]=t;
        return native.arc(arcInput.buffer,arcOutput.buffer);
    }

    // Match the arm64 Unity player for unchecked floating conversions.
    // Signed conversion narrows a saturated 64-bit intermediate. UInt32
    // clamps finite inputs before truncation. Integer casts still wrap.
    function fromFloat(n,unsigned=false){
        return unsigned?Number.isFinite(n)?n<0?0:n>4294967295?4294967295:n>>>0:0:
            n>=2**63?-1:n<=-(2**63)?0:n|0;
    }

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
        // A box is one managed object, even when its payload is a struct.
        // Copy the payload only on boxing or unboxing, never on a reference load.
        if(!a||typeof a!=='object'||a.$node||a.$asset||a.$box)return a;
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
        if(a.$inline)return {...a,$inline:a.$inline.slice()};
        if(a.$fixed)return {...a,zero:copy(a.zero),values:a.values.map(copy)};
        // These value types contain only scalars, immutable strings and a
        // Guid. Preserve copy-on-read without walking nested keys in JS.
        if(a.$type==='System.Guid')return {...a};
        if(a.$type==='InputSystem.InputBinding'&&a.$struct)return {...a,id:a.id&&{...a.id}};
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
    // Measure the thumb gap relative to the span between index and little
    // proximal joints. Missing or coincident anchors cannot define a scale.
    function pinchStrength(thumb,tip,index,little){
        if(!thumb||!tip||!index||!little)return null;
        const span=len(sub(index,little));
        if(!(span>1e-5))return null;
        const gap=len(sub(thumb,tip))/span;
        return Number.isFinite(gap)?clamp((.7-gap)/.48):null;
    }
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
    // Round the same intermediate products as Unity's single-precision
    // vector math. Cancellation here decides which side of a half turn to
    // use, and whether a nearly collinear view needs a fallback basis.
    const mul32=(a,b)=>f32(f32(a)*f32(b));
    const dot32=(a,b)=>f32(f32(mul32(a.x,b.x)+mul32(a.y,b.y))+mul32(a.z,b.z));
    const qdot32=(a,b)=>f32(dot32(a,b)+mul32(a.w,b.w));
    const cross32=(a,b)=>v(f32(mul32(a.y,b.z)-mul32(a.z,b.y)),f32(mul32(a.z,b.x)-mul32(a.x,b.z)),
        f32(mul32(a.x,b.y)-mul32(a.y,b.x)));
    function basisRotation(x,y,z){
        const tr=f32(f32(x.x+y.y)+z.z);
        if(tr>0){
            const root=f32(Math.sqrt(f32(tr+1))),d=f32(.5/root);
            return normalizeRotation(q(mul32(y.z-z.y,d),mul32(z.x-x.z,d),mul32(x.y-y.x,d),root*.5));
        }
        const i=x.x>=y.y&&x.x>=z.z?0:y.y>=z.z?1:2,j=(i+1)%3,k=(j+1)%3;
        const c=[x,y,z],a=['x','y','z'],r=[];
        const root=f32(Math.sqrt(f32(f32(f32(c[i][a[i]]-c[j][a[j]])-c[k][a[k]])+1)));
        const d=f32(.5/root);
        r[i]=root*.5;
        r[j]=mul32(c[i][a[j]]+c[j][a[i]],d);
        r[k]=mul32(c[i][a[k]]+c[k][a[i]],d);
        r[3]=mul32(c[j][a[k]]-c[k][a[j]],d);
        return normalizeRotation(q(...r));
    }
    function lookSingle(fwd,up=v(0,1,0)){
        if(f32(Math.sqrt(dot32(fwd,fwd)))<f32(1e-5))return q();
        const z=nativeUnit(fwd),axis=cross32(up,z);
        if(f32(Math.sqrt(dot32(axis,axis)))>=f32(1e-5)){
            const x=nativeUnit(axis),y=cross32(z,x);
            if(Math.abs(1-dot32(y,y))<=1e-6)return basisRotation(x,y,z);
        }
        return matrixFromTo(v(0,0,1),fwd);
    }
    // Two reciprocal refinements reproduce the scale terms used by
    // Transform.InverseTransformPoint on the ARM64 reference player.
    function inverseScale(n){
        n=f32(n);
        if(n===1||n===-1)return n;
        if(Math.abs(n)<1e-30)return 0;
        const power=Math.sign(n)*Math.pow(2,Math.floor(Math.log2(Math.abs(n))));
        const bin=(Math.floor(256*n/power)+.5)/256;
        let r=f32(Math.round(512/bin)/512/power);
        r=f32(r*f32(2-n*r));
        return f32(r*f32(2-n*r));
    }
    // Direction conversion excludes the receiver's own scale. Ancestors
    // contribute axis reflections without stretching the direction. For an
    // inverse conversion undo the rotation before reflecting those axes.
    function transformPoint(t,p,inverse,vector,direction,reflect=false){
        const a=t.q,w=f32(inverse?-a.w:a.w),x=f32(a.x),y=f32(a.y),z=f32(a.z);
        let u=f32(p.x),b=f32(p.y),c=f32(p.z);
        if(inverse){
            if(!vector){u=f32(u-f32(t.p.x));b=f32(b-f32(t.p.y));c=f32(c-f32(t.p.z))}
        }else if(reflect){
            if(t.s.x<0)u=-u;
            if(t.s.y<0)b=-b;
            if(t.s.z<0)c=-c;
        }else if(!direction){
            u=mul32(u,t.s.x);b=mul32(b,t.s.y);c=mul32(c,t.s.z);
        }
        const xx=f32(x*x),yy=f32(y*y),zz=f32(z*z),xy=f32(x*y),xz=f32(x*z),yz=f32(y*z);
        const xw=f32(x*w),yw=f32(y*w),zw=f32(z*w);
        // Sum the Y and Z offsets separately from the X offset and
        // original vector. Folding the identity into the diagonal loses a
        // different bit at each level of a scaled transform hierarchy.
        const r=f32(f32(mul32(2*(xy-zw),b)+mul32(2*(xz+yw),c))+f32(u-mul32(2*(yy+zz),u)));
        const s=f32(f32(mul32(2*(yz-xw),c)-mul32(2*(zz+xx),b))+f32(b+mul32(2*(xy+zw),u)));
        const d=f32(f32(mul32(2*(yz+xw),b)-mul32(2*(xx+yy),c))+f32(c+mul32(2*(xz-yw),u)));
        if(inverse&&reflect)return v(t.s.x<0?-r:r,t.s.y<0?-s:s,t.s.z<0?-d:d);
        if(inverse&&!direction)return v(f32(r*inverseScale(t.s.x)),f32(s*inverseScale(t.s.y)),f32(d*inverseScale(t.s.z)));
        if(inverse||vector)return v(r,s,d);
        return v(f32(r+f32(t.p.x)),f32(s+f32(t.p.y)),f32(d+f32(t.p.z)));
    }
    // Quaternion * Vector3 is managed code. Its stored coefficients
    // have float precision and its final multiply-adds stay on the IL
    // evaluation stack until the three components are returned.
    function multiplyVector(a,p){
        const x=f32(a.x),y=f32(a.y),z=f32(a.z),w=f32(a.w);
        const u=f32(p.x),b=f32(p.y),c=f32(p.z);
        const xx=f32(2*x*x),yy=f32(2*y*y),zz=f32(2*z*z),xy=f32(2*x*y),xz=f32(2*x*z),yz=f32(2*y*z);
        const xw=f32(2*x*w),yw=f32(2*y*w),zw=f32(2*z*w);
        return v((1-(yy+zz))*u+(xy-zw)*b+(xz+yw)*c,
            (xy+zw)*u+(1-(xx+zz))*b+(yz-xw)*c,
            (xz-yw)*u+(yz+xw)*b+(1-(xx+yy))*c);
    }
    // Transform stores a SIMD quaternion. Its length uses paired x/y and
    // z/w sums, while Quaternion.Normalize uses the managed Dot result.
    function localRotation(a,managed=false){
        const x=f32(a.x),y=f32(a.y),z=f32(a.z),w=f32(a.w);
        const d=managed?f32(x*x+y*y+z*z+w*w):f32(f32(f32(x*x)+f32(y*y))+f32(f32(z*z)+f32(w*w)));
        const m=f32(Math.sqrt(d));
        return m>0?q(f32(x/m),f32(y/m),f32(z/m),f32(w/m)):q();
    }
    // The managed API, UI Toolkit and the transform animation helpers
    // all observe the same single-precision angle in degrees.
    function toAngleAxis(value,radians=false){
        const r=localRotation(value),s=Math.hypot(r.x,r.y,r.z);
        const angle=f32(2*f32(Math.acos(clamp(r.w,-1,1)))*(radians?1:f32(deg)));
        const axis=s>1e-7?v(f32(r.x/s),f32(r.y/s),f32(r.z/s)):v(1,0,0);
        return {angle,axis};
    }
    function transformProduct(a,b){
        const x=f32(f32(f32(mul32(a.y,b.z)-mul32(a.z,b.y))+mul32(a.w,b.x))+mul32(a.x,b.w));
        const y=f32(f32(f32(mul32(a.z,b.x)-mul32(a.x,b.z))+mul32(a.w,b.y))+mul32(a.y,b.w));
        const z=f32(f32(f32(mul32(a.w,b.z)-mul32(a.y,b.x))+mul32(a.z,b.w))+mul32(a.x,b.y));
        const w=f32(f32(f32(mul32(a.w,b.w)-mul32(a.x,b.x))-mul32(a.z,b.z))-mul32(a.y,b.y));
        return q(x,y,z,w);
    }
    // Transform composes each local matrix from the child upwards. In a
    // rotated, non-uniform hierarchy the result can contain shear. Retain
    // the three columns until the caller asks for a scale or a matrix.
    function transformBasis(r,s,physical=false){
        const x=f32(r.x),y=f32(r.y),z=f32(r.z),w=f32(r.w);
        const diag=(a,b)=>physical?f32(f32(1-f32(2*a*a))-f32(2*b*b)):f32(1-2*f32(f32(a*a)+f32(b*b)));
        const off=(a,b,c)=>2*f32(f32(a*b)+f32(c*w));
        const a=s?f32(s.x):1,b=s?f32(s.y):1,c=s?f32(s.z):1;
        return [v(f32(diag(y,z)*a),f32(off(x,y,z)*a),f32(off(x,z,-y)*a)),
            v(f32(off(x,y,-z)*b),f32(diag(x,z)*b),f32(off(y,z,x)*b)),
            v(f32(off(x,z,y)*c),f32(off(y,z,-x)*c),f32(diag(x,y)*c))];
    }
    function transformColumn(m,t){
        const a=m[0],b=m[1],c=m[2];
        return v(f32(f32(a.x*t.x)+f32(f32(b.x*t.y)+f32(c.x*t.z))),
            f32(f32(a.y*t.x)+f32(f32(b.y*t.y)+f32(c.y*t.z))),
            f32(f32(a.z*t.x)+f32(f32(b.z*t.y)+f32(c.z*t.z))));
    }
    function localMatrix(t,inverse){
        const m=transformBasis(t.q,inverse?null:t.s);
        if(!inverse){m.push(single(t.p));return m}
        // Use inverse TRS even on a singular transform. A collapsed axis
        // maps to zero without discarding the other two.
        const a=inverseScale(t.s.x),b=inverseScale(t.s.y),c=inverseScale(t.s.z);
        const row=k=>v(f32(m[0][k]*a),f32(m[1][k]*b),f32(m[2][k]*c));
        const result=[row('x'),row('y'),row('z')];
        result.push(scale(transformColumn(result,single(t.p)),-1));
        return result;
    }
    function composeMatrix(a,b){
        return [transformColumn(a,b[0]),transformColumn(a,b[1]),transformColumn(a,b[2]),
            single(add(a[3],transformColumn(a,b[3])))];
    }
    function transformScale(m,r){
        // The diagonal of inverse world rotation times the world basis.
        // Matrix4x4.lossyScale instead measures each column's length.
        const a=transformBasis(r);
        const axis=(u,w)=>f32(f32(u.x*w.x)+f32(f32(u.y*w.y)+f32(u.z*w.z)));
        return v(axis(a[0],m[0]),axis(a[1],m[1]),axis(a[2],m[2]));
    }
    function matrixScale(a,b,c){
        const length=u=>f32(Math.sqrt(dot32(u,u)));
        const sign=dot32(a,cross32(b,c))<0?-1:1;
        return v(sign*length(a),length(b),length(c));
    }
    // Find the closest proper rotation even for sheared or mirrored
    // matrices. Jacobi rotations orthogonalize the scaled columns without
    // forming an inverse, so rank-two bases work too.
    function matrixRotation(a,b,c){
        const u=[v(a.x,a.y,a.z),v(b.x,b.y,b.z),v(c.x,c.y,c.z)];
        const r=[v(1),v(0,1),v(0,0,1)];
        for(let pass=0;pass<10;pass++){
            let changed=false;
            for(let i=0;i<2;i++)for(let j=i+1;j<3;j++){
                const t=dot(u[i],u[j]),p=dot(u[i],u[i]),z=dot(u[j],u[j]);
                if(Math.abs(t)<=1e-12*Math.sqrt(p*z))continue;
                const d=(z-p)/(2*t),k=(d<0?-1:1)/(Math.abs(d)+Math.sqrt(1+d*d));
                const co=1/Math.sqrt(1+k*k),si=k*co;
                for(const m of [u,r]){
                    const left=m[i],right=m[j];
                    m[i]=sub(scale(left,co),scale(right,si));
                    m[j]=add(scale(right,co),scale(left,si));
                }
                changed=true;
            }
            if(!changed)break;
        }
        // Stable signed permutations leave the right basis proper, and
        // place the reflection (if any) on the least significant axis.
        for(let i=0;i<2;i++)for(let j=i+1;j<3;j++)if(dot(u[i],u[i])<dot(u[j],u[j])){
            for(const m of [u,r]){
                const left=m[i];m[i]=m[j];m[j]=scale(left,-1);
            }
        }
        const s=len(u[0]),t=len(u[1]);
        if(!s)return q();
        const x=scale(u[0],1/s);
        let y;
        if(t>s*1e-12)y=scale(u[1],1/t);
        else{
            // With only one axis the twist is underdetermined. Complete
            // Unity's frame at 45 degrees to the horizontal tangent.
            const h=Math.hypot(x.x,x.y);
            const a=h?v(x.y/h,-x.x/h,0):v(0,-1,0);
            y=scale(add(a,cross(a,x)),Math.SQRT1_2);
        }
        const z=cross(x,y);
        const column=k=>single(add(add(scale(x,r[0][k]),scale(y,r[1][k])),scale(z,r[2][k])));
        return basisRotation(column('x'),column('y'),column('z'));
    }
    function perpendicular(n){
        const p=Math.abs(n.z)>Math.SQRT1_2?v(0,-n.z,n.y):v(-n.y,n.x,0);
        const magnitude=f32(Math.sqrt(dot32(p,p)));
        return single(scale(p,f32(1/magnitude)));
    }
    function orthoNormalize(normal,tangent,binormal){
        const valid=p=>f32(Math.sqrt(dot32(p,p)))>f32(1e-5);
        const project=(p,n)=>single(scale(n,dot32(p,n)));
        const a=valid(normal)?nativeUnit(normal):v(1);
        const q=single(sub(single(tangent),project(single(tangent),a)));
        const b=valid(q)?nativeUnit(q):perpendicular(a);
        if(!binormal)return [a,b];
        // Both projections are of the original vector. Sequential
        // elimination amplifies cancellation when two axes almost align.
        const z=single(binormal);
        const c=single(sub(z,single(add(project(z,a),project(z,b)))));
        return [a,b,valid(c)?nativeUnit(c):cross32(a,b)];
    }
    function nativeUnit(a,minimum=1e-12){
        const x=f32(a.x),y=f32(a.y),z=f32(a.z||0);
        const r=f32(Math.sqrt(f32(f32(f32(x*x)+f32(y*y))+f32(z*z))));
        return r>=f32(minimum)?v(f32(x/r),f32(y/r),f32(z/r)):v();
    }
    function angleAxisRotation(angle,axis){
        const length=f32(Math.sqrt(dot32(axis,axis)));
        if(length<f32(1e-5))return q();
        const half=mul32(f32(angle)/180,Math.PI)*.5;
        const local=nativeArc(0,half,0),s=f32((local?arcOutput[0]:f32(Math.sin(half)))/length);
        return q(mul32(axis.x,s),mul32(axis.y,s),mul32(axis.z,s),local?arcOutput[1]:f32(Math.cos(half)));
    }
    function normalizeRotation(r){
        const d=f32(Math.sqrt(qdot32(r,r)));
        return d>0?q(f32(r.x/d),f32(r.y/d),f32(r.z/d),f32(r.w/d)):q();
    }
    function fromTo(from,to){
        if(version>=67){
            // Unity 6.7 normalizes the shortest-arc quaternion directly.
            // Small turns that would round to identity through a matrix
            // matter when an iterative solver applies hundreds of them.
            const a=nativeUnit(from,1e-5),b=nativeUnit(to,1e-5);
            const d=dot32(a,b);
            if(d< -aligned){
                let axis=cross32(v(1),a);
                if(dot32(axis,axis)<1e-6)axis=cross32(v(0,1),a);
                const unit=nativeUnit(axis);
                return q(unit.x,unit.y,unit.z,0);
            }
            const c=cross32(a,b);
            return normalizeRotation(q(c.x,c.y,c.z,f32(1+d)));
        }
        return matrixFromTo(from,to);
    }
    // The collinear LookRotation fallback uses this matrix conversion
    // even in 6.7. Its half-turn axis differs from FromToRotation.
    function matrixFromTo(from,to){
        const a=nativeUnit(from),b=nativeUnit(to),d=dot32(a,b);
        if(d>aligned||!dot32(a,a)||!dot32(b,b))return q();
        if(d< -aligned){
            // At a half turn the cross product no longer determines the
            // rotation plane. Build a stable perpendicular frame.
            let axis=cross32(v(1),a);
            if(dot32(axis,axis)<1e-6)axis=cross32(v(0,1),a);
            const k=f32(1/f32(Math.sqrt(dot32(axis,axis))));
            const u=single(scale(axis,k)),w=cross32(a,u);
            const entry=(i,j)=>f32(f32(mul32(w[i],w[j])-mul32(a[i],a[j]))-mul32(u[i],u[j]));
            const xy=entry('x','y'),xz=entry('x','z'),yz=entry('y','z');
            return basisRotation(v(entry('x','x'),xy,xz),v(xy,entry('y','y'),yz),v(xz,yz,entry('z','z')));
        }
        // Rodrigues' formula in the normalized pair's basis. Keep the
        // original dot in the diagonal instead of dividing by 1 + d
        // near antipodal directions.
        const c=cross32(a,b),h=f32(f32(1-d)/dot32(c,c));
        const x=f32(h*c.x),y=f32(h*c.y),z=f32(h*c.z);
        const xy=f32(x*c.y),xz=f32(x*c.z),yz=f32(z*c.y);
        return basisRotation(v(f32(d+f32(x*c.x)),f32(xy+c.z),f32(xz-c.y)),
            v(f32(xy-c.z),f32(d+f32(y*c.y)),f32(yz+c.x)),
            v(f32(xz+c.y),f32(yz-c.x),f32(d+f32(z*c.z))));
    }
    function interpolateRotation(a,b,t,linear,open=false){
        t=f32(open?t:clamp(t));
        const d=qdot32(a,b),sign=d<0?-1:1;
        if(!linear&&Math.abs(d)<f32(.95)){
            const local=nativeArc(1,Math.abs(d),t);
            const theta=local?0:f32(Math.acos(Math.abs(d)));
            const s=local?arcOutput[2]:f32(1/f32(Math.sin(theta)));
            const u=local?arcOutput[0]:f32(Math.sin(mul32(1-t,theta)));
            const w=sign*(local?arcOutput[1]:f32(Math.sin(mul32(t,theta))));
            const mix=(x,y)=>mul32(mul32(x,u)+mul32(y,w),s);
            return q(mix(a.x,b.x),mix(a.y,b.y),mix(a.z,b.z),mix(a.w,b.w));
        }
        const mix=(x,y)=>f32(f32(x)+mul32(t,sign*f32(y)-f32(x)));
        return normalizeRotation(q(mix(a.x,b.x),mix(a.y,b.y),mix(a.z,b.z),mix(a.w,b.w)));
    }
    function euler(a,y,z) {
        const p=typeof a==='number'?v(a,y,z):a;
        return product(axisAngle(p.y,v(0,1,0)),product(axisAngle(p.x,v(1)),axisAngle(p.z,v(0,0,1))));
    }
    // Unity's public degree constructors store half-angle inputs,
    // trigonometric values and the paired products as floats (Z, X, Y).
    function eulerSingle(p,radians=false){
        const f=Math.fround,half=d=>f(f(d)*(radians?1:f(rad)))*.5;
        const x=half(p.x),y=half(p.y),z=half(p.z);
        let host=false;
        if(directInput){
            directInput[0]=4;directInput[1]=x;directInput[2]=y;directInput[3]=z;
            host=native.arc(directInput.buffer,directOutput.buffer);
        }
        const sx=host?directOutput[0]:f(Math.sin(x)),sy=host?directOutput[1]:f(Math.sin(y)),sz=host?directOutput[2]:f(Math.sin(z));
        const cx=host?directOutput[3]:f(Math.cos(x)),cy=host?directOutput[4]:f(Math.cos(y)),cz=host?directOutput[5]:f(Math.cos(z));
        const a=f(sx*cy),b=f(cx*sy),c=f(cx*cy),d=f(sx*sy);
        return q(f(f(a*cz)+f(b*sz)),f(f(b*cz)-f(a*sz)),
            f(f(c*sz)-f(d*cz)),f(f(c*cz)+f(d*sz)));
    }
    function angles(a,radians=false) {
        // Unity normalizes the value before extracting Z-X-Y angles.
        // The order of float additions matters for nearly vertical views.
        const f=f32;
        let x=f(a.x),y=f(a.y),z=f(a.z),w=f(a.w);
        const length=f(Math.sqrt(f(f(f(f(x*x)+f(y*y))+f(z*z))+f(w*w))));
        if(length<f(.00001))return v();
        x=f(x/length);y=f(y/length);z=f(z/length);w=f(w/length);
        const xx=f(x*x),yy=f(y*y),zz=f(z*z),ww=f(w*w);
        const xy=f(x*y),xz=f(x*z),yz=f(y*z),wx=f(x*w),wy=f(y*w),wz=f(z*w);
        const sx=clamp(f(2*(wx-yz)),-1,1);
        let ny,dy,nz,dz;
        if(Math.abs(sx)<f(.999998)){
            ny=f(2*(wy+xz));dy=f(f(f(zz-xx)-yy)+ww);
            nz=f(2*(wz+xy));dz=f(f(f(yy-zz)-xx)+ww);
        }else{
            // Roll becomes underdetermined. Resolve it to zero and
            // evaluate the combined yaw as a double angle.
            ny=f(2*(f(xy*wx)+f(wz*yz)));
            dy=f(f(f(wx*wx)-f(xy*xy))+f(f(wz*wz)-f(yz*yz)));
            nz=0;dz=1;
        }
        const degrees=r=>{
            if(radians)return r;
            const d=f(r*f(deg)),low=f(f(-.0001)*f(deg));
            return d<low?f(d+360):d>f(360+low)?f(d-360):d;
        };
        if(arcInput){
            inverseInput[0]=3;inverseInput[1]=sx;inverseInput[2]=ny;
            inverseInput[3]=dy;inverseInput[4]=nz;inverseInput[5]=dz;
            if(native.arc(inverseInput.buffer,arcOutput.buffer))
                return v(degrees(arcOutput[0]),degrees(arcOutput[1]),degrees(arcOutput[2]));
        }
        return v(degrees(f(Math.asin(sx))),degrees(f(Math.atan2(ny,dy))),degrees(f(Math.atan2(nz,dz))));
    }
    function look(fwd,up=v(0,1,0)) {
        const f=unit(fwd);
        if(!len(f))return q();
        if(len(cross(f,up))<1e-6)return fromTo(v(0,0,1),f);
        const a=euler(-Math.asin(clamp(f.y,-1,1))*deg,Math.atan2(f.x,f.z)*deg,0);
        const u=rotate(inv(a),up);
        return canonicalRotation(product(a,axisAngle(Math.atan2(-u.x,u.y)*deg,v(0,0,1))));
    }
    function slerp(a,b,t,linear,unclamped=false,linearThreshold=.95) {
        const d=qdot32(a,b),sign=d<0?-1:1;
        // Unity uses a normalized linear blend for nearly parallel quaternions.
        linear=linear||Math.abs(d)>linearThreshold;
        const theta=Math.acos(clamp(Math.abs(d))),k=Math.sin(theta);
        if(!unclamped)t=clamp(t);
        const u=linear||k<1e-6?1-t:Math.sin((1-t)*theta)/k;
        const w=sign*(linear||k<1e-6?t:Math.sin(t*theta)/k);
        return qnorm(q(a.x*u+b.x*w,a.y*u+b.y*w,a.z*u+b.z*w,a.w*u+b.w*w));
    }
    const qBits=new Float32Array(1),qInt=new Int32Array(qBits.buffer);
    function unhalf(n){
        const sign=n&32768?-1:1,exp=n>>10&31,m=n&1023;
        if(exp===31){
            if(!m)return sign*Infinity;
            qInt[0]=((n&32768)<<16)|0x7fc00000|(m<<13);
            return qBits[0];
        }
        return sign*(exp?(1024+m)*2**(exp-25):m*2**-24);
    }
    // Mesh and texture storage use IEEE ties-to-even. Unity's Mathf
    // scalar conversion instead rounds an exact midpoint away from zero.
    // The Metal player narrows render pass outputs toward zero.
    // Keep that conversion separate from CPU texture and scalar writes.
    function half(n,scalarMode=false,towardZero=false){
        qBits[0]=n;
        const raw=qInt[0]>>>0,sign=raw>>>16&32768,exp=raw>>>23&255,m=raw&8388607;
        if(exp===255)return sign|31744|(m?(scalarMode?768|(m>>>13):512):0);
        if(exp>142)return sign|(towardZero?31743:31744);
        if(exp<102)return sign;
        const shift=exp<113?126-exp:13;
        const value=exp<113?m+8388608:m;
        const out=exp<113?0:(exp-112)<<10;
        const round=towardZero?0:(1<<(shift-1))-(scalarMode?0:1-((value>>shift)&1));
        return sign|(out+((value+round)>>>shift));
    }
    // Keep typed, boxed and generic comparisons on the same Mono scalar
    // rules. The small signed types replicate bits across the hash word.
    const realBits=new DataView(new ArrayBuffer(8));
    function numberHash(type,x){
        switch(type){
            case 'System.Boolean':return +!!x;
            case 'System.Char':case 'System.Int16':return (x&65535)|(x<<16);
            case 'System.SByte':return x^(x<<8);
            case 'System.Int64':case 'System.UInt64':return x?.$i64?x.hi^x.lo:Math.floor(x/4294967296)^x;
            case 'System.Single':return floatHash(x);
            case 'System.Double':
                if(Number.isNaN(x))return 0x7ff00000;
                if(x===0)return 0;
                realBits.setFloat64(0,x,true);
                return realBits.getInt32(0,true)^realBits.getInt32(4,true);
            default:return x|0;
        }
    }
    function numberCompare(type,x,y,wide){
        switch(type){
            case 'System.Int64':case 'System.UInt64':return wide.compare(x,y,type==='System.UInt64');
            case 'System.Boolean':return +!!x- +!!y;
            // Imported fields are decimal JSON. A by-reference Single can
            // still hold that double when its other operand came through IL.
            case 'System.Single':x=f32(x);y=f32(y);break;
            case 'System.SByte':case 'System.Byte':case 'System.Char':
            case 'System.Int16':case 'System.UInt16':return x-y;
            case 'System.UInt32':x>>>=0;y>>>=0;break;
        }
        return x===y?0:Number.isNaN(x)?Number.isNaN(y)?0:-1:Number.isNaN(y)?1:x<y?-1:1;
    }
    function floatHash(f){
        f=f32(f);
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
    // Both generated calls and the dynamic path cross the same Single
    // boundaries. In particular this is not the transform composition rule.
    function rotationProduct(a,b){
        return single(b.w===undefined?multiplyVector(a,b):product(single(a),single(b)));
    }
    function rotationBetween(a,b){return single(fromTo(a,b))}
    // Direct calls from statically bound IL and late-bound calls use the
    // same routines. The desktop Unity player narrows the sum at the
    // managed return boundary. Its native interpolation uses qdot32.
    function rotationDot(a,b){
        return f32(f32(a.x)*f32(b.x)+f32(a.y)*f32(b.y)+f32(a.z)*f32(b.z)+f32(a.w)*f32(b.w));
    }
    function rotationAngle(a,b){
        const cos=Math.abs(rotationDot(a,b));
        return cos>aligned?0:f32(2*f32(deg)*f32(Math.acos(clamp(cos))));
    }
    const rotation={
        Dot:rotationDot,Angle:rotationAngle,
        op_Equality:(a,b)=>+(rotationDot(a,b)>aligned),
        op_Inequality:(a,b)=>+(rotationDot(a,b)<=aligned),
        AngleAxis:(angle,axis)=>single(angleAxisRotation(angle,axis)),
        LookRotation:(forward,up)=>single(lookSingle(forward,up)),
        Inverse:a=>q(f32(-a.x),f32(-a.y),f32(-a.z),f32(a.w)),
        Normalize:a=>localRotation(a,true),
        Lerp:(a,b,t)=>single(interpolateRotation(a,b,t,true)),
        LerpUnclamped:(a,b,t)=>single(interpolateRotation(a,b,t,true,true)),
        Slerp:(a,b,t)=>single(interpolateRotation(a,b,t,false)),
        SlerpUnclamped:(a,b,t)=>single(interpolateRotation(a,b,t,false,true)),
        RotateTowards(a,b,t){
            const angle=rotationAngle(a,b);
            return angle===0?single(b):single(interpolateRotation(a,b,Math.min(1,f32(t)/angle),false,true));
        },
        Euler(a,b,t){
            // Unity converts each supplied degree value to single-precision
            // radians. At 180 degrees the sign selects the slerp arc.
            return single(eulerSingle(typeof a==='number'?v(a,b,t):a));
        }
    };
    function quat(name,x,args){
        if(name==='op_Multiply')return rotationProduct(args[0],args[1]);
        if(name==='FromToRotation')return rotationBetween(args[0],args[1]);
        if(name==='Normalize')return rotation.Normalize(args[0]||x);
        // Legacy overloads use signed radians and reverse the axis/angle
        // arguments. Keep the same rotation order as the degree API.
        if(name==='EulerRotation'||name==='SetEulerRotation'||name==='EulerAngles'||name==='SetEulerAngles')
            return single(eulerSingle(args.length===1?args[0]:v(...args),true));
        if(name==='ToEuler'||name==='ToEulerAngles')return angles(x||args[0],true);
        if(name==='SetAxisAngle'||name==='AxisAngle')
            return rotation.AngleAxis(f32(args[1]*f32(deg)),args[0]);
        if(Object.prototype.hasOwnProperty.call(rotation,name))return rotation[name](args[0],args[1],args[2]);
        return scalarOrVector(rotationOp(name,x,args),name);
    }
    function rotationOp(name,x,args) {
        const a=args[0],b=args[1];
        switch(name) {
            case 'get_identity':return q();
            case 'get_eulerAngles':return angles(x);
            case 'get_normalized':return localRotation(x,true);
            case 'Set':return q(...args);
            case 'set_eulerAngles':return eulerSingle(a);
            case 'SetFromToRotation':return fromTo(a,b);
            case 'SetLookRotation':return lookSingle(...args);
            case 'Equals':return +(a!=null&&x.x===a.x&&x.y===a.y&&x.z===a.z&&x.w===a.w);
            case 'GetHashCode':return floatHash(x.x)^(floatHash(x.y)<<2)^(floatHash(x.z)>>2)^(floatHash(x.w)>>1);
            default:throw Error('Quaternion.'+name);
        }
    }
    // Vector slerp interpolates length independently of direction. In the
    // antipodal case Unity chooses the same stable perpendicular as
    // OrthoNormalize. No quaternion hemisphere flip is involved.
    function turnVector(a,b,step,distance){
        const moving=distance!==undefined;
        step=f32(step);
        distance=f32(distance);
        const l=f32(Math.sqrt(dot32(a,a))),r=f32(Math.sqrt(dot32(b,b)));
        const near=()=>{
            if(!moving){
                const blend=(x,y)=>f32(mul32(x,1-step)+mul32(y,step));
                return v(blend(a.x,b.x),blend(a.y,b.y),blend(a.z,b.z));
            }
            const delta=single(sub(b,a)),d=f32(Math.sqrt(dot32(delta,delta)));
            if(d<=Math.abs(distance))return copy(b);
            const move=(x,y)=>f32(f32(x)+mul32(y/d,distance));
            return v(move(a.x,delta.x),move(a.y,delta.y),move(a.z,delta.z));
        };
        if(l<f32(1e-5)||r<f32(1e-5))return near();
        const start=nativeUnit(a),end=nativeUnit(b);
        // RotateTowards normalizes first. Slerp computes the angle with
        // the original lengths, which matters close to the arc threshold.
        const c=moving?dot32(start,end):f32(dot32(a,b)/f32(l*r));
        const threshold=f32(.99999);
        if(c>threshold)return near();
        const opposite=c< -threshold;
        let axis;
        if(opposite)axis=perpendicular(start);
        else axis=nativeUnit(moving?cross32(start,end):cross32(a,b));
        const angle=opposite?f32(Math.PI):f32(Math.acos(c));
        const theta=moving?(opposite?step:Math.min(step,angle)):f32(angle*step);
        const length=moving?(l<r?Math.min(f32(l+distance),r):Math.max(f32(l-distance),r)):
            f32(mul32(l,1-step)+mul32(r,step));
        // For a capped turn take acosf on the same platform as sinf.
        // Rounding JS acos first can move the final direction by one ULP.
        const local=!opposite&&(!moving||step>angle)
            ?nativeArc(2,c,moving?1:step):nativeArc(0,theta,0);
        const {x,y,z}=axis,s=local?arcOutput[0]:f32(Math.sin(theta)),t=local?arcOutput[1]:f32(Math.cos(theta)),u=f32(1-t);
        const xx=mul32(x*x,u),yy=mul32(y*y,u),zz=mul32(z*z,u);
        const xy=mul32(x*y,u),xz=mul32(x*z,u),yz=mul32(y*z,u);
        const sx=f32(s*x),sy=f32(s*y),sz=f32(s*z);
        return v(mul32(length,dot32(v(xx+t,xy-sz,xz+sy),start)),
            mul32(length,dot32(v(xy+sz,yy+t,yz-sx),start)),
            mul32(length,dot32(v(xz-sy,yz+sx,zz+t),start)));
    }
    // The result width of these operations is determined by their vector
    // operand. They do not read or write a managed receiver.
    // These are managed math operations in the player. Keep the product
    // terms until the Single result is stored. Native routines using
    // dot32 round each operation separately.
    const vectorDot=(a,b)=>f32(dot(a,b));
    const squaredDistance=(a,b)=>{
        const x=f32(a.x-b.x),y=f32(a.y-b.y),d=f32(f32(x*x)+f32(y*y));
        if(a.z===undefined)return d;
        const z=f32(a.z-b.z);
        return f32(d+f32(z*z));
    };
    const magnitude32=a=>f32(len(a));
    const sameVector=(a,b)=>squaredDistance(a,b)<f32(1e-10);
    function lerpVector(a,b,t){
        const axis=(x,y)=>f32(x+mul32(y-x,t));
        const x=axis(a.x,b.x),y=axis(a.y,b.y);
        return a.z===undefined?v2(x,y):v(x,y,axis(a.z,b.z));
    }
    function normalizedVector(a){
        const m=magnitude32(a);
        if(!(m>f32(1e-5)))return a.z===undefined?v2():v();
        const x=f32(a.x/m),y=f32(a.y/m);
        return a.z===undefined?v2(x,y):v(x,y,f32(a.z/m));
    }
    const vectorOps={
        get_magnitude:magnitude32,get_sqrMagnitude:a=>vectorDot(a,a),
        get_normalized:normalizedVector,Normalize:normalizedVector,
        op_Equality:(a,b)=>+sameVector(a,b),
        op_Inequality:(a,b)=>+!sameVector(a,b),
        Distance:(a,b)=>f32(Math.sqrt(squaredDistance(a,b))),
        Dot:vectorDot,Cross:cross32,
        Lerp:(a,b,t)=>lerpVector(a,b,clamp(t)),LerpUnclamped:lerpVector
    };
    function vector(type,name,x,args){
        if(name==='Normalize')return normalizedVector(args[0]||x);
        if(Object.prototype.hasOwnProperty.call(vectorOps,name))
            return vectorOps[name](args[0]||x,args[1],args[2]);
        return scalarOrVector(vectorOp(type,name,x,args),name);
    }
    function vectorOp(type,name,x,args) {
        const [a,b,t]=args;
        const cast=A=>type==='Vector2'?v2(A.x,A.y):v3(A);
        switch(name) {
            case 'Magnitude':return len(a);
            case 'Slerp':case 'SlerpUnclamped':return turnVector(a,b,name==='Slerp'?clamp(t):t);
            case 'RotateTowards':return turnVector(a,b,t,args[3]);
            case 'SqrMagnitude':return dot(a,a);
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
            case 'ClampMagnitude':return cast(len(a)>b?scale(unit(a),b):a);
            case 'MoveTowards':{const delta=sub(b,a);return cast(len(delta)<=t?b:add(a,scale(unit(delta),t)))}
            case 'Scale':return cast(b===undefined?mul(x,a):mul(a,b));
            case 'Min':case 'Max':{const fn=name==='Min'?Math.min:Math.max;return cast(v(fn(a.x,b.x),fn(a.y,b.y),fn(a.z,b.z)))}
            case 'Perpendicular':return v2(-a.y,a.x);
            case 'SignedAngle':{
                const orientation=type==='Vector2'?f32(a.x*b.y-a.y*b.x):f32(dot(t,single(cross(a,b))));
                return vector(type,'Angle',null,[a,b])*(orientation>=0?1:-1);
            }
            case 'AngleBetween':return Math.acos(clamp(dot(unit(a),unit(b)),-1,1));
            case 'Exclude':return vector(type,'ProjectOnPlane',null,[b,a]);
            case 'Angle':{
                const x=single(a),y=single(b);
                const square=vectorDot(x,x)*vectorDot(y,y);
                if(square<f32(1e-30))return 0;
                const d=f32(Math.sqrt(square));
                const theta=Math.acos(clamp(f32(vectorDot(x,y)/d),-1,1));
                return version>=67?mul32(theta,deg):f32(theta*deg);
            }
            case 'Project':case 'ProjectOnPlane':{
                const m=f32(dot(b,b)),d=f32(dot(a,b));
                if(!m)return name==='Project'?v():a;
                const p=scale(b,d/m);
                return name==='Project'?p:sub(a,p);
            }
            case 'Reflect':return cast(sub(a,scale(b,2*dot(a,b))));
            case 'ToString':return '('+ar(x).map(n=>n.toFixed(2)).join(', ')+')';
            default:throw Error(type+'.'+name);
        }
    }
    function temperature(curve,kelvin){
        const k=clamp(kelvin,1000,40000);
        let lo=0,hi=curve.length-1;
        while(hi-lo>1){
            const mid=(hi+lo)>>>1;
            if(curve[mid][0]<k)lo=mid;else hi=mid;
        }
        const u=curve[lo],v=curve[hi],t=(k-u[0])/(v[0]-u[0]);
        const channel=i=>Math.fround(u[i]+(v[i]-u[i])*t);
        return color(channel(1),channel(2),channel(3),channel(4));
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
            case 'HalfToFloat':return unhalf(a);
            case 'FloatToHalf':return half(a,true);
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
    // Unity's direction processor pre-rotates a vector. Its attitude
    // processor post-multiplies by the inverse screen orientation.
    function orientSensor(orientation,a,reverse=false){
        if(!a||orientation<2||orientation>4)return a;
        const h=Math.fround(Math.SQRT1_2);
        if(a.w!==undefined){
            const r=orientation===2?q(0,0,1,0):q(0,0,orientation===3?h:-h,-h);
            return product(a,reverse?inv(r):r);
        }
        if(orientation===2)return v(0-a.x,0-a.y,a.z);
        return (orientation===3)!==reverse?v(0-a.y,a.x,a.z):v(a.y,0-a.x,a.z);
    }
    return {pinchStrength,orientSensor,gammaToLinear,linearToGamma,temperature,fromFloat,toAngleAxis,transformBasis,transformColumn,localMatrix,composeMatrix,transformScale,matrixScale,matrixRotation,orthoNormalize,localRotation,transformProduct,transformPoint,rad,deg,axes,round,single,rotationProduct,rotationBetween,rotation,vectorOps,clamp,mix,v,v2,vec,q,color,ar,copy,v3,mul,div,add,sub,scale,dot,len,unit,cross,qnorm,inv,product,rotate,axisAngle,euler,angles,fromTo,look,slerp,quat,vector,tint,rgbToHsv,floatHash,numberHash,numberCompare,scalar,half,unhalf};
}
