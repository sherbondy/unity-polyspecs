// A tilted Animator changes the projection of the ankle's sole offset.
// Solve the resulting reach analytically and use the Avatar's measured
// twist and bend-plane response for that phase of the clip.
function polyGroundFeet(M,S,key){
    const {v,q,vec,unit,len,add,sub,scale,dot,cross,rotate,qnorm,product,clamp,mix}=M;
    // Adaptive roll patches contain only the residual of the analytic
    // solve. The size prefix skips all sibling cells in constant time.
    function tile(table,x,y){
        if(!table)return 0;
        const digit=i=>table.charCodeAt(i)-45;
        let p=0;
        function next(count){
            while(count--){
                const kind=digit(p);
                p+=kind===0?1:kind===1?digit(p+1):digit(p+1)*4096+digit(p+2)*64+digit(p+3);
            }
        }
        function number(){
            let value=digit(p++)*64+digit(p++);
            if(value===2048){
                value=digit(p++)*4096+digit(p++)*64+digit(p++);
                return value>=131072?value-262144:value;
            }
            return value>2048?value-4096:value;
        }
        const i=Math.min(3,Math.floor(x)),j=Math.min(3,Math.floor(y));
        next(4*j+i);
        x-=i;y-=j;
        while(digit(p)===2){
            p+=4;
            x*=2;y*=2;
            const a=x>=1?1:0,b=y>=1?1:0;
            next(a+2*b);
            x-=a;y-=b;
        }
        if(!digit(p))return 0;
        p+=2;
        return mix(mix(number(),number(),x),mix(number(),number(),x),y)*Math.PI/18000;
    }
    function adjust({table,frame,time,weight},local){
        const up=rotate(frame,local);
        const x=Math.asin(clamp(-up.z,-1,1))*12/Math.PI,y=Math.atan2(up.x,up.y)*12/Math.PI;
        const factor=clamp(3-Math.max(Math.abs(x),Math.abs(y)));
        if(!factor)return 0;
        const at=i=>tile(table[i*2+1],clamp(2+x,0,4),clamp(2+y,0,4));
        let lo=0,hi=table.length/2-1;
        while(hi-lo>1){
            const mid=(lo+hi)>>1;
            if(table[mid*2]>time)hi=mid;else lo=mid;
        }
        const t=hi===lo?0:clamp((time-table[lo*2])/(table[hi*2]-table[lo*2]));
        return factor*weight*(t===0?at(lo):t===1?at(hi):mix(at(lo),at(hi),t));
    }
    function read(feet,time,frame){
        const neutral=rotate(M.inv(frame),v(0,1));
        return feet.map(leg=>({axis:vec(leg.axis),upper:leg.upper,lower:leg.lower,stretch:leg.stretch,
            neutral,weight:1,roll:leg.roll&&[{table:leg.roll,frame,time,weight:1}],curves:leg.curves.map(c=>key(c,time,false))}));
    }
    function blend(a,b,t){
        if(!a&&!b)return;
        const lerp=(x,y)=>add(x,scale(sub(y,x),t));
        return [0,1].map(i=>{
            const left=a?.[i],right=b?.[i];
            if(!left&&!right)return null;
            const weight=mix(left?.weight||0,right?.weight||0,t);
            if(!left||!right)return {...(left||right),weight};
            let roll;
            if(left.roll||right.roll){
                roll=[];
                if(weight)for(const item of [left,right]){
                    const k=(item===left?1-t:t)*item.weight/weight;
                    for(const patch of item.roll||[])roll.push({...patch,weight:k*patch.weight});
                }
            }
            return {roll,axis:lerp(left.axis,right.axis),neutral:unit(lerp(left.neutral,right.neutral)),
                upper:mix(left.upper,right.upper,t),lower:mix(left.lower,right.lower,t),weight,
                stretch:mix(left.stretch,right.stretch,t),curves:left.curves.map((c,k)=>lerp(c,right.curves[k]))};
        });
    }
    function between(a,b){
        const axis=cross(a,b),real=1+dot(a,b);
        return real>1e-8?qnorm(q(axis.x,axis.y,axis.z,real)):M.fromTo(a,b);
    }
    function project(leg,curves,a,b,e,up,neutral,size=1,weight=1,bias=0){
        // Project the same local point in the current world frame and
        // the frame used to sample the clip, preserving authored motion.
        const offset=rotate(e.q,scale(leg.axis,size));
        const delta=sub(scale(up,dot(up,offset)),scale(neutral,dot(neutral,offset)));
        if(dot(delta,delta)<1e-14)return;
        const target=add(e.p,scale(delta,weight));
        const span=sub(target,a.p),original=unit(sub(e.p,a.p));
        const ray=unit(span),top=unit(sub(b.p,a.p)),bottom=unit(sub(e.p,b.p));
        const length=len(span);
        let u=leg.upper*size,l=leg.lower*size;
        if(!(length>1e-7&&u>1e-7&&l>1e-7))return;
        const stretch=leg.stretch;
        if(stretch>0){
            const x=clamp(length/(u+l)-(1-stretch),0,stretch*2);
            const ratio=1+x*x/(4*stretch);
            u*=ratio;l*=ratio;
        }
        const distance=clamp(length,Math.max(Math.abs(u-l),1e-7),u+l);
        const base=(u*u+distance*distance-l*l)/(2*distance);
        const height=Math.sqrt(Math.max(0,u*u-base*base));
        const pole=cross(top,bottom);
        if(dot(pole,pole)<1e-14)return;
        const normal=unit(pole);
        // Two changes in reach direction, a change in knee bend and
        // their interaction terms correspond to FootResponse.Observe.
        const d=Math.acos(clamp((distance*distance-u*u-l*l)/(2*u*l),-1,1))-Math.acos(clamp(dot(top,bottom),-1,1));
        const x=dot(normal,ray),y=dot(cross(normal,original),ray);
        const factors=[x,y,d,d*d,d*x,d*y];
        let spin=v();
        for(let i=0;i<6;i++)spin=add(spin,scale(curves[i],factors[i]));
        const roll=(axis,r)=>{
            const s=Math.sin(.5*r);
            return q(axis.x*s,axis.y*s,axis.z*s,Math.cos(.5*r));
        };
        const tilt=rotate(roll(ray,spin.z),rotate(between(original,ray),normal));
        const joint=add(a.p,add(scale(ray,base),scale(cross(ray,tilt),height)));
        const end=add(a.p,scale(ray,distance));
        function align(from,to,initial,angle){
            const goal=unit(to);
            return qnorm(product(roll(goal,angle),product(between(from,goal),initial)));
        }
        return {p:joint,d:end,r:align(top,sub(joint,a.p),a.q,spin.x),t:align(bottom,sub(end,joint),b.q,spin.y+bias*weight)};
    }
    function solve(c,h,feet){
        const w=S.world(c.$node),up=v(0,1);
        const node=i=>h.nodes[h.rig.links[i]];
        for(let side=0;side<2;side++){
            const leg=feet[side];
            if(!leg?.weight)continue;
            const neutral=rotate(w.q,leg.neutral);
            if(len(sub(neutral,up))<1e-7)continue;
            const upper=node(1+side),lower=node(3+side),end=node(5+side);
            if(!upper||!lower||!end||upper.dead||lower.dead||end.dead)continue;
            const tip=S.world(end);
            let bias=0;
            if(leg.roll){
                const local=rotate(M.inv(w.q),up);
                for(const item of leg.roll)bias+=adjust(item,local);
            }
            const pose=project(leg,leg.curves,S.world(upper),S.world(lower),tip,up,neutral,Math.abs(w.s.x),leg.weight,bias);
            if(pose){
                S.turn(upper,pose.r);
                S.move(lower,pose.p);S.turn(lower,pose.t);
                S.move(end,pose.d);S.turn(end,tip.q);
            }
        }
    }
    return {read,blend,solve};
}
