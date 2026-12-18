// Compute motion weights from child positions. Compile the geometry once per
// blend tree and share it across instances. Input values belong to each
// controller. No generated samples or per-clip lookup tables are involved.
function polyBlendSpace(){
    const cache=new WeakMap(),f=Math.fround;
    const magnitude=(x,y)=>f(Math.sqrt(f(f(x*x)+f(y*y))));
    // Keep the handed angle and the single-precision normalization. Using
    // atan2 alone changes the selected arc for antipodal motions.
    function angle(x,y,r,u,v,a){
        if(!r||!a)return 0;
        const dot=f(f(f(x*u)+f(y*v))/f(r*a));
        const arc=Math.acos(Math.max(-1,Math.min(1,dot)));
        return f(x*v)<f(y*u)?-arc:arc;
    }
    function directional(points){
        const origins=[],sorted=[];
        for(let i=0;i<points.length;i++){
            const {x,y}=points[i];
            if(!x&&!y)origins.push(i);
            else sorted.push({id:i,theta:Math.atan2(y,x)});
        }
        sorted.sort((a,b)=>a.theta-b.theta);
        const rays=sorted.filter((a,i)=>!i||a.theta!==sorted[i-1].theta);
        return (x,y,weights)=>{
            let rest=1;
            if(x||y){
                if(origins.length>1)return;
                if(rays.length>1){
                    const theta=Math.atan2(y,x);
                    let high=0;
                    while(high<rays.length&&theta>rays[high].theta)high++;
                    const i=rays[high?high-1:rays.length-1].id,j=rays[high%rays.length].id;
                    const a=points[i],b=points[j];
                    const area=a.x*b.y-a.y*b.x;
                    const left=x*b.y-y*b.x,right=a.x*y-a.y*x;
                    if(area>0){
                        const u=Math.max(0,left/area),v=Math.max(0,right/area);
                        const total=Math.max(1,u+v);
                        weights[i]=u/total;weights[j]=v/total;
                        rest=Math.max(0,1-u-v);
                    }else if(Object.is(area,0)&&left>0&&right>0){
                        // A zero-area sector can have no active clip.
                        return;
                    }
                }
            }
            if(origins.length)weights[origins[0]]=rest;
            else if(rest>0)for(let i=0;i<weights.length;i++)weights[i]+=rest/weights.length;
        };
    }
    function freeform(points,polar,neighbors){
        const count=points.length;
        const angles=new Float64Array(count);
        function band(a,b){
            if(a.x===b.x&&a.y===b.y)return null;
            if(!polar){
                const dx=f(b.x-a.x),dy=f(b.y-a.y);
                return {x:dx,y:dy,inv:f(1/f(f(dx*dx)+f(dy*dy)))};
            }
            if(!a.r||!b.r)return {center:b};
            const average=(a.r+b.r)*.5;
            const dr=(b.r-a.r)/average,direction=angle(a.x,a.y,a.r,b.x,b.y,b.r);
            const n=dr*dr+direction*direction;
            return n?{x:dr/(n*average),heading:direction,y:direction/n}:null;
        }
        // Avoid keeping a quadratic cache for unusually large trees.
        const bands=neighbors?neighbors.map((row,i)=>row.map(j=>band(points[i],points[j])).filter(Boolean)):
            count<=128?points.map(a=>points.map(b=>band(a,b)).filter(Boolean)):null;
        return (x,y,w)=>{
            const r=polar?magnitude(x,y):0;
            if(polar)for(let i=0;i<count;i++){
                const a=points[i];
                angles[i]=angle(a.x,a.y,a.r,x,y,r);
            }
            let sum=0;
            for(let i=0;i<count;i++){
                const a=points[i],theta=angles[i];
                // A radial gradient has a cyclic boundary half a turn away.
                // The centre follows the input direction instead of owning
                // a fixed angle, so its projection depends on this sample.
                let best=polar?1-Math.abs(theta)/f(Math.PI):1;
                const row=bands?.[i];
                for(let j=0,n=row?row.length:count;j<n;j++){
                    const g=row?row[j]:band(a,points[j]);
                    if(!g)continue;
                    let wj;
                    if(!polar)wj=1-f(f(f(f(x-a.x)*g.x)+f(f(y-a.y)*g.y))*g.inv);
                    else if(g.center){
                        const arc=a.r?theta:angles[g.center.id];
                        const radial=r/((a.r||g.center.r)*(1+.25*arc*arc));
                        wj=a.r?radial:1-radial;
                    }else wj=1-((r-a.r)*g.x+(!r?g.heading:theta)*g.y);
                    if(wj<best)best=wj;
                    if(!(best>0))break;
                }
                if(best>0){w[i]=best;sum+=best}
            }
            if(!sum)for(let i=0;i<count;i++)w[i]=1/count;
            if(sum>0)for(let i=0;i<count;i++)w[i]/=sum;
        };
    }
    return (tree,x,y,weights)=>{
        let evaluate=cache.get(tree);
        if(!evaluate){
            const points=tree.children.map(({point},id)=>{
                const x=f(point[0]),y=f(point[1]);
                return {x,y,id,r:magnitude(x,y)};
            });
            evaluate=tree.type==='SimpleDirectional2D'?directional(points):freeform(points,tree.type==='FreeformDirectional2D',tree.neighbors);
            cache.set(tree,evaluate);
        }
        evaluate(f(x),f(y),weights);
    };
}
