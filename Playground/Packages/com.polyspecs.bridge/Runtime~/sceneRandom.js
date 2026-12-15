// UnityEngine.Random is a shared four-word xorshift128 stream. Keep it
// separate from the per-value generator in Unity.Mathematics. Maintain
// signed fields for serialization and use unsigned bits to draw samples.
function polySceneRandom(M,initial){
    const {q,v,v2,scale,qnorm}=M,round=Math.fround;
    let x,y,z,w;
    function reset(seed){
        const step=n=>(Math.imul(n,1812433253)+1)|0;
        x=seed|0;y=step(x);z=step(y);w=step(z);
    }
    reset(initial);
    function next(){
        const t=x^(x<<11);
        x=y;y=z;z=w;w=(w^(w>>>19))^(t^(t>>>8));
        return w>>>0;
    }
    const value=()=>round((next()&8388607)/8388607);
    const range=(lo,hi)=>{const t=value();return round(round(lo*t)+round(hi*round(1-t)))};
    const tau=round(2*Math.PI),angle=()=>round(tau*round(1-value()));
    function sphere(){
        const z=range(-1,1),r=round(Math.sqrt(Math.max(0,1-round(z*z)))),theta=angle();
        return v(round(r*round(Math.cos(theta))),round(r*round(Math.sin(theta))),z);
    }
    function sign(a){
        const s=a.w<0?-1:1;
        return q(round(a.x*s),round(a.y*s),round(a.z*s),round(a.w*s));
    }
    return function(name,args,param){
        const [a,b]=args;
        switch(name){
            case 'InitState':case 'set_seed':reset(a);return;
            case 'get_seed':return x;
            case 'get_state':return {$type:'Random+State',$struct:true,s0:x,s1:y,s2:z,s3:w};
            case 'set_state':x=a.s0|0;y=a.s1|0;z=a.s2|0;w=a.s3|0;return;
            case 'get_value':return value();
            case 'Range':case 'RandomRange':
                if(param!=='System.Int32')return range(a,b);
                return a===b?a:b>a?a+next()%(b-a):a-next()%(a-b);
            case 'get_insideUnitCircle':{
                const theta=angle(),r=round(Math.sqrt(round(1-value())));
                return v2(round(r*Math.cos(theta)),round(r*Math.sin(theta)));
            }
            case 'get_onUnitSphere':return sphere();
            case 'get_insideUnitSphere':{
                const n=scale(sphere(),round(Math.cbrt(value())));
                return v(round(n.x),round(n.y),round(n.z));
            }
            case 'get_rotation':return sign(qnorm(q(range(-1,1),range(-1,1),range(-1,1),range(-1,1))));
            case 'get_rotationUniform':{
                const t=value(),r=Math.sqrt(t),s=Math.sqrt(1-t),u=angle(),k=angle();
                return sign(q(-r*Math.sin(u),-r*Math.cos(u),-s*Math.sin(k),-s*Math.cos(k)));
            }
            case 'ColorHSV':{
                const sample=i=>{
                    const lo=args[i]??(i===6?1:0),hi=args[i+1]??1;
                    return round(lo+round(round(hi-lo)*value()));
                };
                const color=M.tint('HSVToRGB',[sample(0),sample(2),sample(4),true]);
                color.a=sample(6);return color;
            }
            default:throw Error('Unsupported Random.'+name);
        }
    };
}
