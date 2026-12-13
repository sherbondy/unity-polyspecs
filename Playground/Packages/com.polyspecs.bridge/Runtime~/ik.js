// Planar bone chains from 2D Animation. Angles are solved in each joint's
// local frame, including a negative character scale or a rotated armature.
function polyIK(M,S){
    const {v,vec,copy,add,sub,len,scale,unit,clamp,product,axisAngle,qnorm,slerp,deg}=M;
    const managers=new Set(),forward=v(0,0,1);
    function attach(n,raw){
        for(const k of ['ikManager','ikSolver'])if(raw[k]){
            const data=raw[k],c=n[k]=S.attach(n,data.type);
            Object.assign(c,data);c.$enabled=data.enabled!==false;
            if(k==='ikManager')managers.add(c);
        }
    }
    function hydrate(n,remap){
        const m=n.ikManager,c=n.ikSolver;
        if(m)m.solvers=S.decode(n.raw.ikManager.solvers,remap).filter(Boolean);
        if(!c)return;
        const transform=id=>S.component(S.map[remap?.[id]||id],'Transform');
        const transforms=c.bones.map(transform);
        c.chain={$type:'U2D.IK.IKChain2D',transforms,transformCount:transforms.length,
            rootTransform:transforms[0],effector:transforms[transforms.length-1],target:transform(c.target),
            rest:c.rest.map(vec)};
        c.chain.nodes=transforms.map(t=>t?.$node);
    }
    const valid=chain=>chain&&chain.nodes.every(n=>n&&!n.dead);
    const pos=n=>S.world(n).p;
    const local=(n,p)=>S.project(n,p,true);
    function lengths(chain){
        const nodes=chain.nodes;
        const sizes=[];
        for(let i=1;i<nodes.length;i++){
            const d=nodes[i].p;
            sizes.push(len(S.project(nodes[i-1],v(d.x,d.y),false,true)));
        }
        return sizes;
    }
    const planar=p=>v(p.x,p.y);
    const heading=p=>Math.atan2(p.y,p.x);
    function angle(n,a,b,offset=0,factor=1){
        const delta=heading(b)-heading(a)+offset;
        const turn=Math.atan2(Math.sin(delta),Math.cos(delta))*factor;
        n.q=qnorm(product(n.q,axisAngle(turn*deg,forward)));
    }
    function limb(chain,goal,flip){
        const [a,b,tip]=chain.nodes;
        const relative=planar(local(a,goal));
        if(len(relative)<1e-9)return;
        goal=S.project(a,relative);
        const [upper,lower]=lengths(chain);
        if(!upper||!lower)return;
        const distance=len(sub(goal,pos(a)));
        const cosine=(upper*upper+distance*distance-lower*lower)/(2*upper*distance);
        const bend=Math.abs(cosine)<=1?Math.acos(cosine):0;
        angle(a,b.p,relative,flip?-bend:bend);
        angle(b,tip.p,local(b,goal));
    }
    function iterative(c,goal){
        const chain=c.chain,nodes=chain.nodes,end=nodes.length-1;
        const attempts=clamp(c.iterations|0,1,128),epsilon=Math.max(.00001,c.tolerance);
        const root=nodes[0];
        goal=S.project(root,planar(local(root,goal)));
        if(c.$type.endsWith('CCDSolver2D')){
            const speed=.01+.99*clamp(c.velocity);
            for(let j=0;j<attempts&&len(sub(pos(nodes[end]),goal))>epsilon;j++)
                for(let i=end-1;i>=0;i--)angle(nodes[i],local(nodes[i],pos(nodes[end])),local(nodes[i],goal),0,speed);
        }else{
            const points=nodes.map(pos),base=points[0],sizes=lengths(chain);
            for(let j=0;j<attempts&&len(sub(points[end],goal))>epsilon;j++){
                points[end]=goal;
                for(let i=end-1;i>=0;i--)points[i]=add(points[i+1],scale(unit(sub(points[i],points[i+1])),sizes[i]));
                points[0]=base;
                for(let i=1;i<=end;i++)points[i]=add(points[i-1],scale(unit(sub(points[i],points[i-1])),sizes[i-1]));
            }
            for(let i=0;i<end;i++)angle(nodes[i],nodes[i+1].p,local(nodes[i],points[i+1]));
        }
    }
    function store(chain){chain.prior=chain.nodes.map(n=>copy(n.q))}
    function apply(chain,constrain,amount){
        const limit=chain.transformCount-(constrain?0:1);
        for(let i=0;i<limit;i++){
            const node=chain.nodes[i];
            if(amount===undefined)node.q=copy(chain.rest[i]);
            else if(chain.prior)node.q=slerp(chain.prior[i],node.q,amount,false);
        }
    }
    function solve(c,weight,point){
        const chain=c.chain;
        if(!valid(chain)||!point&&(!chain.target||chain.target.$node.dead))return;
        const blend=clamp(weight*c.weight);
        if(!blend&&!c.lastWeight)return;
        c.lastWeight=blend;
        const target=chain.target?.$node,goal=point||pos(target);
        const constrain=c.constrainRotation&&target&&!target.dead;
        if(blend<1)store(chain);
        if(c.solveFromDefaultPose)apply(chain,constrain);
        if(c.$type.endsWith('LimbSolver2D'))limb(chain,goal,c.flip);
        else iterative(c,goal);
        if(constrain)S.turn(chain.effector.$node,S.world(target).q);
        if(blend<1)apply(chain,constrain,blend);
    }
    function update(m){
        for(const c of m.solvers)if(c?.$enabled&&S.active(c.$node))solve(c,m.weight);
    }
    function tick(){for(const m of managers)if(m.$enabled&&S.active(m.$node))update(m)}
    function call(type,name,c,args){
        const [a,b]=args;
        switch(name){
            case 'UpdateManager':return update(c);
            case 'AddSolver':if(a&&!c.solvers.includes(a))c.solvers.push(a);return;
            case 'RemoveSolver':{const i=c.solvers.indexOf(a);if(i>=0)c.solvers.splice(i,1);return}
            case 'UpdateIK':return b===undefined?solve(c,a):a.length===1?solve(c,b,a[0]):undefined;
            case 'Initialize':c.chain.rest=c.chain.nodes.map(n=>copy(n.q));return;
            case 'GetChain':return c.chain;
            case 'get_chainCount':return 1;
            case 'get_isValid':return +!!valid(c.chain||c);
            case 'get_allChainsHaveTargets':return +!!c.chain?.target;
            case 'get_lengths':return lengths(c);
            case 'RestoreDefaultPose':return apply(c,a);
            case 'StoreLocalRotations':return store(c);
            case 'BlendFkToIk':return apply(c,b,a);
        }
        const key=name.slice(4);
        if(name.startsWith('get_'))return c[key];
        if(name.startsWith('set_')){c[key]=key==='weight'?clamp(a):a;return}
        throw Error(type+'.'+name);
    }
    return {attach,hydrate,tick,call,release:m=>managers.delete(m)};
}
