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
    // Evaluate analytic derivatives of a scalar gradient lattice. In the
    // medium mode each component uses just a two-dimensional cross section.
    const work=[v(),v(),v()];
    function derivative(out,x,y,z,salt){
        const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
        x-=i;y-=j;z-=k;
        const u=fade(x),du=slope(x),w=fade(y),dw=slope(y),h=fade(z),dh=slope(z);
        let a=0,b=0,c=0;
        for(let iz=0;iz<=(salt?1:0);iz++){
            const f=iz?h:1-h,df=iz?dh:-dh,rz=perm[((k+iz)&255)+salt];
            for(let iy=0;iy<2;iy++){
                const g=iy?w:1-w,dg=iy?dw:-dw,ry=perm[((j+iy)&255)+rz];
                for(let ix=0;ix<2;ix++){
                    const e=ix?u:1-u,de=ix?du:-du,t=perm[((i+ix)&255)+ry];
                    const zero=t%3,gx=zero===0?0:t&4?1:-1,gy=zero===1?0:t&8?1:-1,gz=zero===2?0:t&16?1:-1;
                    const d=gx*(x-ix)+gy*(y-iy)+gz*(z-iz),efg=e*f*g;
                    a+=gx*efg+de*g*f*d;b+=gy*efg+e*dg*f*d;
                    if(salt)c+=gz*efg+e*g*df*d;
                }
            }
        }
        out.x=a;out.y=b;out.z=c;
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
                derivative(a,w,h,0,0);derivative(b,h,u,0,0);derivative(c,u,w,0,0);
                x+=gain*(c.y-b.x);y+=gain*(a.y-c.x);z+=gain*(b.y-a.x);
            }else{
                derivative(a,u,w,h,47);derivative(b,u,w,h,117);derivative(c,u,w,h,199);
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
        return M.scale(flow,2*value(n.positionAmount,t,k));
    }
    function defaults(){
        const linear=()=>({factor:1,max:S.curves.decode({$curve:[[0,-1,2,2],[1,1,2,2]]})});
        return {enabled:false,separateAxes:false,quality:1,damping:true,frequency:.5,octaveCount:1,
            octaveScale:2,octaveMultiplier:.5,strengthX:1,strengthY:1,strengthZ:1,scrollSpeed:0,
            remapEnabled:false,remapX:linear(),remapY:linear(),remapZ:linear(),positionAmount:1,rotationAmount:0,sizeAmount:0};
    }
    return {field,sample,defaults};
}
