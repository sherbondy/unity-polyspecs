// Unity.Mathematics uses radians, column vectors and a quaternion.value
// float4. Keep this module out of builds using only scalar or vector math.
function polyRotations(M,S,ops){
    const {axes,v,q,ar,vec,copy,unit,cross,rotate,product,inv,scale,add,sub}=M;
    const {at,typed,zero,build,dot,layout,normalized,components,clamp}=ops;
    const order=['XYZ','XZY','YXZ','YZX','ZXY','ZYX'];
    const xyz=p=>v(p.x,p.y,p.z);
    const basis=[v(1),v(0,1),v(0,0,1)];
    const quat=value=>typed('quaternion',{value:copy(value)});
    const rigid=(r,p)=>typed('RigidTransform',{rot:quat(r),pos:copy(p)});
    const angle=(u,t)=>{const s=Math.sin(.5*t);return q(u.x*s,u.y*s,u.z*s,Math.cos(.5*t))};
    const unscaled=m=>[xyz(m.c0),xyz(m.c1),xyz(m.c2)];
    function euler(name,args){
        const a=typeof args[0]==='number'?v(...args):args[0];
        const ix=args[typeof args[0]==='number'?3:1]??4;
        const seq=name.length>5?name.slice(5):order[ix];
        let r=q();
        if(seq)for(const axis of seq){
            const i='XYZ'.indexOf(axis);
            r=product(angle(basis[i],a[axes[i]]),r);
        }
        return r;
    }
    // Rotate around the first, second and third named world axes. In gimbal
    // lock, keep the third angle at zero and solve the remaining rotation.
    function angles(name,x,ix=4){
        const seq=name.length>5?name.slice(5):order[ix];
        if(!seq)return v();
        const [i,j,k]=Array.from(seq,ch=>'XYZ'.indexOf(ch));
        const sign=(j-i+3)%3===1?1:-1;
        const m=basis.map(axis=>rotate(x,axis)),entry=(r,c)=>m[c][axes[r]];
        const z=clamp(-sign*entry(k,i),-1,1),a=v();
        a[axes[j]]=Math.asin(z);
        if(Math.abs(z)<.999998){
            a[axes[i]]=Math.atan2(sign*entry(k,j),entry(k,k));
            a[axes[k]]=Math.atan2(sign*entry(j,i),entry(i,i));
        }else a[axes[i]]=Math.atan2(-sign*entry(j,k),entry(j,j));
        return a;
    }
    function orientation(m){
        // Select a well-conditioned diagonal before normalizing. q and -q
        // represent the same orientation but expose different value fields.
        const [a,b,c]=m;
        const x=a.x,y=b.y,z=c.z;
        const d=x>=0?(y+z>=0?3:0):(y-z>=0?1:2);
        const out=d===3?q(b.z-c.y,c.x-a.z,a.y-b.x,1+x+y+z):
            d===0?q(1+x-y-z,a.y+b.x,a.z+c.x,b.z-c.y):
            d===1?q(a.y+b.x,1+y-x-z,b.z+c.y,c.x-a.z):
            q(a.z+c.x,b.z+c.y,1+z-x-y,a.y-b.x);
        return normalized(out,undefined,'float');
    }
    function look(forward,up,safe){
        if(safe){
            const lengths=[dot(forward,forward),dot(up,up)];
            if(lengths.some(n=>!(n>1e-35&&n<1e35)))return basis;
            forward=normalized(forward,undefined,'float');
            up=normalized(up,undefined,'float');
        }
        const raw=cross(up,forward),length=dot(raw,raw);
        if(safe&&!(length>1e-35&&length<1e35))return basis;
        const right=normalized(raw,undefined,'float');
        return [right,cross(forward,right),forward];
    }
    function frame(type,columns,position=v()){
        return build(type,(i,j)=>i===3?+(j===3):(j===3?position:columns[j])[axes[i]]);
    }
    function projection(type,name,args){
        const [x,y,w,h,t,u]=args;
        let a,b,c,d,near,far;
        const ortho=name.startsWith('Ortho');
        if(args.length===4){
            near=w;far=h;
            b=ortho?2/y:1/Math.tan(.5*x);
            a=ortho?2/x:b/y;
            c=d=0;
        }else{
            near=t;far=u;
            const z=ortho?1:near;
            a=2*z/(y-x);b=2*z/(h-w);
            c=(y+x)/(y-x);d=(h+w)/(h-w);
        }
        const k=1/(far-near);
        const data=ortho?[a,0,0,-c,0,b,0,-d,0,0,-2*k,-(far+near)*k,0,0,0,1]:
            [a,0,c,0,0,b,d,0,0,0,-(far+near)*k,-2*far*near*k,0,0,-1,0];
        return build(type,(i,j)=>data[i*4+j]);
    }
    function construct(type,args,name=''){
        const [a,b,c]=args;
        if(!name){
            if(type==='quaternion')return quat(typeof a==='number'?q(...args):a.c0?orientation(unscaled(a)):a);
            if(type==='RigidTransform')return rigid(a.value||orientation(unscaled(a)),b||xyz(a.c3));
            if(a.rot)return frame(type,basis.map(t=>rotate(a.rot.value,t)),a.pos);
            return frame(type,a.value?basis.map(t=>rotate(a.value,t)):unscaled(a),b);
        }
        if(name==='TRS')return frame(type,basis.map((t,i)=>rotate(b.value,scale(t,c[axes[i]]))),a);
        if(name==='Scale'){
            const s=typeof a==='number'?v(a,b??a,c??a):a;
            return build(type,(i,j)=>i!==j?0:i===3?1:s[axes[i]]);
        }
        if(name==='Translate')return type==='RigidTransform'?rigid(q(),a):frame(type,basis,a);
        if(name==='Rotate')return build(type,(i,j)=>i===j?Math.cos(a):(i===0?-1:1)*Math.sin(a));
        if(name==='LookAt')return frame(type,look(unit(sub(b,a)),c,false),a);
        if(name==='LookRotation'||name==='LookRotationSafe'){
            const columns=look(a,b,name==='LookRotationSafe');
            return type==='quaternion'?quat(orientation(columns)):frame(type,columns);
        }
        if(name.startsWith('Ortho')||name.startsWith('Perspective'))return projection(type,name,args);
        const r=name==='AxisAngle'?angle(a,b):name.startsWith('Euler')?euler(name,args):
            angle(basis['XYZ'.indexOf(name.slice(-1))],a);
        if(type==='quaternion')return quat(r);
        if(type==='RigidTransform')return rigid(r,v());
        if(name==='AxisAngle'){
            const si=Math.sin(b),co=Math.cos(b);
            return frame(type,basis.map(t=>add(add(scale(t,co),scale(cross(a,t),si)),scale(a,(1-co)*dot(a,t)))));
        }
        return frame(type,basis.map(t=>rotate(r,t)));
    }
    function inverse(m,type,det){
        const n=layout(m.$type.slice(18)).rows;
        if(det&&type==='Int32'){
            // Cofactors preserve integer overflow at 32 bits. Elimination
            // through fractional pivots loses exactness even for small inputs.
            function minor(row,columns){
                if(columns.length===1)return at(m,row,columns[0])|0;
                let d=0;
                for(let j=0;j<columns.length;j++){
                    const sub=columns.filter((_,k)=>k!==j);
                    const term=Math.imul(at(m,row,columns[j]),minor(row+1,sub));
                    d=(d+(j%2?-term:term))|0;
                }
                return d;
            }
            return minor(0,[0,1,2,3].slice(0,n));
        }
        const rows=Array.from({length:n},(_,i)=>Array.from({length:n*2},(_,j)=>j<n?at(m,i,j):+(i===j-n)));
        let acc=1;
        for(let j=0;j<n;j++){
            let pivot=j;
            for(let i=j+1;i<n;i++)if(Math.abs(rows[i][j])>Math.abs(rows[pivot][j]))pivot=i;
            if(pivot!==j){[rows[j],rows[pivot]]=[rows[pivot],rows[j]];acc=-acc}
            const c=rows[j][j];
            if(c===0&&det)return 0;
            acc*=c;
            for(let i=0;i<n*2;i++)rows[j][i]/=c;
            for(let i=0;i<n;i++)if(i!==j){
                const scale=rows[i][j];
                for(let k=0;k<n*2;k++)rows[i][k]-=scale*rows[j][k];
            }
        }
        return det?acc:build(type,(i,j)=>rows[i][n+j]);
    }

    const reciprocal=r=>{
        const t=inv(r),k=1/dot(r,r);
        return q(t.x*k,t.y*k,t.z*k,t.w*k);
    };
    function blend(a,b,t,linear){
        const d=dot(a,b),s=d<0?-1:1;
        if(linear||Math.abs(d)>.9995)
            return normalized(vec(ar(a).map((x,i)=>x+(s*b[axes[i]]-x)*t)),undefined,'float');
        const theta=Math.acos(Math.abs(d)),c=1/Math.sin(theta);
        return vec(ar(a).map((x,i)=>c*(x*Math.sin((1-t)*theta)+s*b[axes[i]]*Math.sin(t*theta))));
    }
    function math(name,args,out){
        const [a,b,c]=args;
        if(name===out)return construct(out,args);
        if(a?.value?.w!==undefined){
            const r=a.value;
            if(name.startsWith('Euler'))return angles(name,r,b);
            switch(name){
                case 'conjugate':return quat(inv(r));
                case 'inverse':return quat(reciprocal(r));
                case 'length':return Math.sqrt(dot(r,r));
                case 'lengthsq':return dot(r,r);
                case 'dot':return dot(r,b.value);
                case 'normalize':return quat(normalized(r,undefined,'float'));
                case 'normalizesafe':return quat(normalized(r,b?.value||q(),'float'));
                case 'mul':return b.value?quat(product(r,b.value)):rotate(r,b);
                case 'rotate':return rotate(r,b);
                case 'forward':return rotate(r,basis[2]);
                case 'slerp':case 'nlerp':return quat(blend(r,b.value,c,name==='nlerp'));
                case 'angle':{
                    const d=xyz(product(inv(r),b.value));
                    return 2*Math.asin(Math.min(1,Math.sqrt(dot(d,d))));
                }
                case 'exp':case 'log':{
                    const u=xyz(r),l=Math.sqrt(dot(u,u)),size=dot(r,r),amp=Math.exp(r.w);
                    const k=name==='exp'?amp*Math.sin(l)/l:Math.acos(clamp(r.w/Math.sqrt(size),-1,1))/l;
                    return quat(q(u.x*k,u.y*k,u.z*k,name==='exp'?amp*Math.cos(l):.5*Math.log(size)));
                }
            }
        }
        if(a?.rot?.value){
            const r=a.rot.value;
            if(name==='inverse'){
                const ri=reciprocal(r);
                return rigid(ri,rotate(ri,scale(a.pos,-1)));
            }
            if(b.rot)return rigid(product(r,b.rot.value),add(a.pos,rotate(r,b.pos)));
            const rotated=rotate(r,b);
            if(name==='rotate')return rotated;
            if(b.w!==undefined)return q(...ar(add(rotated,scale(a.pos,b.w))),b.w);
            return add(rotated,a.pos);
        }
        switch(name){
            case 'inverse':case 'determinant':return inverse(a,out,name==='determinant');
            case 'rotate':case 'transform':return build(out,i=>at(a,i,0)*b.x+at(a,i,1)*b.y+at(a,i,2)*b.z+(name==='transform'?at(a,i,3):0));
            case 'orthonormalize':{
                const u=a.c0,w=sub(a.c1,scale(u,dot(a.c1,u)));
                if(!(dot(u,u)>1e-60&&dot(w,w)>1e-60))return zero(out,true);
                const x=unit(u),y=unit(w);
                return frame(out,[x,y,cross(x,y)]);
            }
            case 'fastinverse':return build(out,(i,j)=>i===3?+(j===3):
                j!==3?at(a,j,i):-(at(a,0,i)*at(a,0,3)+at(a,1,i)*at(a,1,3)+at(a,2,i)*at(a,2,3)));
        }
        throw Error('Unsupported math operation '+name);
    }
    return {construct,math,orientation,frame};
}
