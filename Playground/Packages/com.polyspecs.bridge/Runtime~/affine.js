// Column-major affine transforms. Only linked for affine operations and
// matrix rotation / pseudoinverse. Numeric multiplication rounds the result
// of each column to Single, as it does for the rest of Unity.Mathematics.
function polyAffine(M,S,N,rotation){
    const {v,q,copy,scale,add,sub,unit,cross,axes,rotate}=M;
    const {typed,build,at,zero,dot,product}=N;
    const mat='float3x3',name='AffineTransform';
    const basis=[v(1),v(0,1),v(0,0,1)];
    const columns=m=>[m.c0,m.c1,m.c2];
    const linear=(m,a)=>product(m,a,'float3');
    const mult=(a,b)=>product(a,b,mat);
    const det=cols=>dot(cross(cols[0],cols[1]),cols[2]);
    const make=(rs,t)=>typed(name,{rs,t});
    function construct(out,args){
        const [a,b,c]=args;
        if(out!==name)return rotation.frame(out,columns(a.rs),a.t);
        if(a.rot)return make(rotation.construct(mat,[a.rot]),copy(a.pos));
        if(a.c0)return make(build(mat,(i,j)=>at(a,i,j)),a.c3?v(a.c3.x,a.c3.y,a.c3.z):v());
        if(b.value){
            const cols=basis.map((d,i)=>rotate(b.value,c?scale(d,c[axes[i]]):d));
            return make(rotation.frame(mat,cols),copy(a));
        }
        return make(copy(b),copy(a));
    }
    // A one-sided Jacobi sweep orthogonalizes the three matrix columns.
    // The right rotations also give the row space for rank-deficient inputs.
    function factor(m){
        const cols=columns(m),r=basis.slice();
        const norm=Math.sqrt(cols.reduce((s,c)=>s+dot(c,c),0)/3);
        if(!(norm>1e-15))return null;
        const u=cols.map(x=>scale(x,1/norm));
        function turn(rows,i,j,c,s){
            const x=rows[i],y=rows[j];
            rows[i]=sub(scale(x,c),scale(y,s));
            rows[j]=add(scale(x,s),scale(y,c));
        }
        for(let pass=0;pass<10;pass++){
            let settled=true;
            for(let i=0;i<2;i++)for(let j=i+1;j<3;j++){
                const a=dot(u[i],u[i]),b=dot(u[j],u[j]),g=dot(u[i],u[j]);
                if(Math.abs(g)<=1e-12*Math.sqrt(a*b))continue;
                const z=(b-a)/(2*g);
                const t=(z<0?-1:1)/(Math.abs(z)+Math.hypot(1,z));
                const c=1/Math.sqrt(1+t*t),s=t*c;
                turn(u,i,j,c,s);
                turn(r,i,j,c,s);
                settled=false;
            }
            if(settled)break;
        }
        return {u,r,norm,d:u.map(col=>Math.sqrt(dot(col,col)))};
    }
    function pseudo(m){
        const f=factor(m);
        if(!f)return zero(mat);
        const {u,r,norm,d}=f;
        return build(mat,(i,j)=>{
            let x=0;
            for(let k=0;k<3;k++)if(d[k]>1e-6)
                x+=r[k][axes[i]]*u[k][axes[j]]/(d[k]*d[k]);
            return x/norm;
        });
    }
    function closest(m){
        const cols=columns(m);
        if(Math.abs(det(cols)-1)<1e-6)return cols;
        const normalized=cols.map(t=>unit(t));
        if(Math.abs(det(normalized)-1)<1e-6)return normalized;
        const f=factor(m);
        if(!f)return basis;
        const {u,r,d}=f;
        const k=d.indexOf(Math.min(...d)),a=(k+1)%3,b=(k+2)%3;
        if(d[a]<1e-6&&d[b]<1e-6)return basis;
        if(d[a]<1e-6||d[b]<1e-6){
            const missing=d[a]<1e-6?a:b,other=unit(u[missing===a?b:a]);
            u[missing]=unit(cross(other,Math.abs(other.x)<.85?basis[0]:basis[1]));
        }
        u[a]=unit(u[a]);
        u[b]=unit(u[b]);
        u[k]=unit(cross(u[a],u[b]));
        return basis.map((_,i)=>u.reduce((x,col,j)=>add(x,scale(col,r[j][axes[i]])),v()));
    }
    function math(op,args,out){
        const [a,b,c,d]=args;
        if(op===out)return construct(out,args);
        if(op==='pseudoinverse')return pseudo(a);
        if(op==='rotation')return typed('quaternion',{value:rotation.orientation(closest(a))});
        if(op==='decompose'){
            const columnsR=closest(a.rs);
            S.write(b,copy(a.t));
            S.write(c,typed('quaternion',{value:rotation.orientation(columnsR)}));
            S.write(d,build('float3',i=>dot(columnsR[i],a.rs['c'+i])));
            return;
        }
        if(op==='inverse'){
            const rs=pseudo(a.rs);
            return make(rs,linear(rs,scale(a.t,-1)));
        }
        if(op==='mul'&&b.rs&&a.rs)return make(mult(a.rs,b.rs),add(linear(a.rs,b.t),a.t));
        if(op==='mul'&&b.rs)return make(mult(a,b.rs),linear(a,b.t));
        if(op==='mul'&&b.c0)return make(mult(b,a.rs),copy(a.t));
        if(op==='mul'||op==='rotate'||op==='transform'){
            const point=linear(a.rs,b);
            if(op==='rotate')return point;
            const k=b.w??1;
            const x=add(point,scale(a.t,k));
            return out==='float4'?q(x.x,x.y,x.z,k):x;
        }
        throw Error('Unsupported affine operation '+op);
    }
    return {math,construct};
}
