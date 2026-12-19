// Portable, differentiable turbulence for Shuriken. The field is not tied
// to a frame counter or random number stream. Nearby particles share the
// flow, and repeated or paused simulations keep the same phase.
function polyTurbulence(M,S){
    const {value}=S.particles;
    const {v,clamp}=M;
    const perm=new Uint8Array(512);
    for(let i=0;i<256;i++)perm[i]=i;
    let seed=3571;
    for(let i=255;i>0;i--){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const k=Math.floor(seed*(i+1)/4294967296),a=perm[i];
        perm[i]=perm[k];perm[k]=a;
    }
    perm.set(perm.subarray(0,256),256);
    const fade=t=>t*t*t*(10+t*(6*t-15));
    const slope=t=>30*t*t*(1-t)*(1-t);
    function line(x){
        const i=Math.floor(x),t=x-i;
        const a=(perm[i&255]&1)?1:-1,b=(perm[(i+1)&255]&1)?1:-1;
        return a+(b-a)*fade(t)+slope(t)*(b*(t-1)-a*t);
    }
    // Each gradient is fixed by the permutation. Compute it once for
    // both halves of the table, including neighbours wrapping at 255.
    const gx=new Int8Array(512),gy=new Int8Array(512),gz=new Int8Array(512);
    for(let i=0;i<512;i++){
        const t=perm[i],zero=t%3;
        gx[i]=zero===0?0:t&4?1:-1;
        gy[i]=zero===1?0:t&8?1:-1;
        gz[i]=zero===2?0:t&16?1:-1;
    }
    const work=[v(),v(),v()];
    // Medium quality samples three planar slices at z=0. Both the
    // z contribution and the derivative of that fade are zero.
    function plane(out,x,y){
        const i=Math.floor(x),j=Math.floor(y);
        x-=i;y-=j;
        const u=fade(x),du=slope(x),w=fade(y),dw=slope(y);
        let a=0,b=0;
        for(let iy=0;iy<2;iy++){
            const g=iy?w:1-w,dg=iy?dw:-dw;
            const n=(i&255)+perm[(j&255)+iy+perm[0]];
            const l=gx[n]*x+gy[n]*(y-iy),r=gx[n+1]*(x-1)+gy[n+1]*(y-iy);
            const left=(1-u)*g,right=u*g,dx=du*g;
            a+=gx[n]*left-dx*l;    b+=gy[n]*left+(1-u)*dg*l;
            a+=gx[n+1]*right+dx*r;b+=gy[n+1]*right+u*dg*r;
        }
        out.x=a;out.y=b;
    }
    // High quality takes the curl of three fields. They share a
    // lattice and weights but use distinct permutation offsets.
    function volume(a,b,c,x,y,z){
        const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
        x-=i;y-=j;z-=k;
        const u=fade(x),du=slope(x),w=fade(y),dw=slope(y),h=fade(z),dh=slope(z);
        let ay=0,az=0,bx=0,bz=0,cx=0,cy=0;
        for(let iz=0;iz<2;iz++){
            const f=iz?h:1-h,df=iz?dh:-dh,l=(k&255)+iz;
            const ka=perm[l+47],kb=perm[l+117],kc=perm[l+199],rz=z-iz;
            for(let iy=0;iy<2;iy++){
                const g=iy?w:1-w,dg=iy?dw:-dw,m=(j&255)+iy;
                const ja=perm[m+ka],jb=perm[m+kb],jc=perm[m+kc],ry=y-iy;
                const dx=du*g*f;
                for(let ix=0;ix<2;ix++){
                    const e=ix?u:1-u,n=(i&255)+ix,rx=x-ix;
                    const p=n+ja,q=n+jb,r=n+jc;
                    const da=gx[p]*rx+gy[p]*ry+gz[p]*rz;
                    const db=gx[q]*rx+gy[q]*ry+gz[q]*rz;
                    const dc=gx[r]*rx+gy[r]*ry+gz[r]*rz;
                    const weight=e*f*g,du0=ix?dx:-dx,dy=e*dg*f,dz=e*g*df;
                    ay+=gy[p]*weight+dy*da;az+=gz[p]*weight+dz*da;
                    bx+=gx[q]*weight+du0*db;bz+=gz[q]*weight+dz*db;
                    cx+=gx[r]*weight+du0*dc;cy+=gy[r]*weight+dy*dc;
                }
            }
        }
        a.y=ay;a.z=az;b.x=bx;b.z=bz;c.x=cx;c.y=cy;
    }
    function field(p,n,scroll=0){
        let x=0,y=0,z=0,weight=1,sum=0,frequency=Math.max(.0001,n.frequency);
        const octaves=clamp(n.octaveCount|0,1,4);
        const a=work[0],b=work[1],c=work[2];
        for(let i=0;i<octaves;i++){
            const u=(p.x+16.31)*frequency+scroll,w=(p.y+53.72)*frequency+scroll,h=(p.z+91.45)*frequency+scroll;
            const gain=weight*frequency;
            if(n.quality===0){
                x+=gain*line(w);y+=gain*line(h);z+=gain*line(u);
            }else if(n.quality===1){
                plane(a,w,h);plane(b,h,u);plane(c,u,w);
                x+=gain*(c.y-b.x);y+=gain*(a.y-c.x);z+=gain*(b.y-a.x);
            }else{
                volume(a,b,c,u,w,h);
                x+=gain*(c.y-b.z);y+=gain*(a.z-c.x);z+=gain*(b.x-a.y);
            }
            sum+=weight;frequency*=n.octaveScale;weight*=n.octaveMultiplier;
        }
        // Match the measured RMS speed at strength and frequency one
        // for each quality tier. See Validation/Editor/NoiseTrials.cs.
        const energy=n.quality===0?1.05:n.quality===1?0.612:0.505;
        const scale=energy/(sum*(n.damping?Math.max(n.frequency,.0001):1));
        return v(x*scale,y*scale,z*scale);
    }
    function sample(f,p,t,dt){
        const n=f.cfg.noise,flow=field(p.p,n,f.scroll),k=p.k;
        if(n.remapEnabled){
            flow.x=value(n.remapX,clamp(.5+.5*flow.x),k);
            flow.y=value(n.separateAxes?n.remapY:n.remapX,clamp(.5+.5*flow.y),k);
            flow.z=value(n.separateAxes?n.remapZ:n.remapX,clamp(.5+.5*flow.z),k);
        }
        const ax=value(n.strengthX,t,k);
        flow.x*=ax;
        flow.y*=n.separateAxes?value(n.strengthY,t,k):ax;
        flow.z*=n.separateAxes?value(n.strengthZ,t,k):ax;
        p.spin+=flow.z*value(n.rotationAmount,t,k)*M.rad*dt;
        // Mesh only. Particle.GetCurrentSize does not include this gain.
        p.noiseScale=Math.max(0,1+flow.x*value(n.sizeAmount,t,k));
        // Shader streams report the field before positionAmount, even
        // when noise only affects size or rotation.
        const impulse=M.scale(flow,2);
        if(S.doc.particleTrails){
            p.noiseImpulse=impulse;
            p.noiseSum=M.add(p.noiseSum||M.v(),M.scale(impulse,dt));
        }
        return M.scale(impulse,value(n.positionAmount,t,k));
    }
    function defaults(){
        const linear=()=>({factor:1,max:S.curves.decode({$curve:[[0,-1,2,2],[1,1,2,2]]})});
        return {enabled:false,separateAxes:false,quality:1,damping:true,frequency:.5,octaveCount:1,
            octaveScale:2,octaveMultiplier:.5,strengthX:1,strengthY:1,strengthZ:1,scrollSpeed:0,
            remapEnabled:false,remapX:linear(),remapY:linear(),remapZ:linear(),positionAmount:1,rotationAmount:0,sizeAmount:0};
    }
    return {field,sample,defaults};
}
