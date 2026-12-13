// Unity transform constraints. The Lens receives source references, including
// references into prefabs. Resolve them only after the whole clone exists.
function polyConstraints(M,S){
    const {v,q,vec,copy,add,sub,scale,div,len,dot,clamp,rotate,product,inv,euler,angles,
        qnorm,slerp,look,fromTo}=M;
    const all=new Set(),xyz=['x','y','z'],up=v(0,1,0);
    function attach(n,list){
        n.constraints=list.map(raw=>S.attach(n,raw.type));
        all.add(n);
    }
    function hydrate(n,remap){
        for(let i=0;i<n.constraints.length;i++){
            const c=n.constraints[i],raw=n.raw.constraints[i];
            c.$enabled=raw.enabled;
            for(const k of Object.keys(raw)){
                if(k==='type'||k==='enabled'||k==='sources')continue;
                c[k]=Array.isArray(raw[k])?vec(raw[k]):S.decode(raw[k],remap);
            }
            c.sources=raw.sources.map(src=>({
                sourceTransform:S.decode(src.sourceTransform,remap),weight:src.weight,
                rotationOffset:src.rotationOffset?vec(src.rotationOffset):v(),
                translationOffset:src.translationOffset?vec(src.translationOffset):v()
            }));
        }
    }
    function blend(rest,target,w,axes,prev){
        const value=add(rest,scale(sub(target,rest),w));
        if(axes!==7)for(let i=0;i<3;i++)if(!(axes&(1<<i)))value[xyz[i]]=prev[xyz[i]];
        return value;
    }
    function align(c,point,world){
        const d=sub(point,world.p);
        if(len(d)<1e-8)return null;
        const obj=c.worldUpObject?.$node;
        const ref=obj&&!obj.dead?S.world(obj):null;
        let u=up;
        if(c.useUpObject||c.worldUpType===1){if(ref)u=sub(ref.p,world.p)}
        else if(c.worldUpType===2)u=ref?rotate(ref.q,c.worldUpVector):c.worldUpVector;
        else if(c.worldUpType===3)u=c.worldUpVector;
        let desired;
        if(c.aimVector){
            if(len(c.aimVector)<1e-8)return null;
            desired=c.worldUpType===4?product(fromTo(rotate(world.q,c.aimVector),d),world.q):
                product(look(d,u),inv(look(c.aimVector,c.upVector)));
        }else desired=product(look(d,u),euler(0,0,-c.roll));
        return product(desired,euler(c.rotationOffset));
    }
    function solve(n,c){
        const parent=S.map[n.parent],w=parent&&S.world(parent);
        const scaleOnly=c.scaleAtRest!==undefined,link=c.translationAtRest&&c.rotationAtRest;
        const aim=c.rotationAtRest&&!c.translationAtRest&&('roll' in c||c.aimVector);
        let p=v(),r=q(0,0,0,0),size=v(1,1,1),sum=0;
        for(const src of c.sources){
            const node=src.sourceTransform?.$node,k=src.weight;
            if(!node||node.dead||!(k>0))continue;
            const pose=S.world(node);
            if(scaleOnly){
                // Take a weighted geometric mean. Source signs are preserved
                // separately so a mirrored rig never raises a negative base.
                for(const axis of xyz){
                    const x=pose.s[axis];
                    size[axis]*=Math.sign(x)*Math.pow(Math.abs(x),k)*c.scaleOffset[axis];
                }
            }else{
                if(c.translationAtRest||aim){
                    const point=link?add(pose.p,rotate(pose.q,src.translationOffset)):pose.p;
                    p=add(p,scale(point,k));
                }
                if(c.rotationAtRest&&!aim){
                    const a=link?product(pose.q,euler(src.rotationOffset)):pose.q;
                    const weight=dot(r,a)+r.w*a.w<0?-k:k;
                    r=q(r.x+a.x*weight,r.y+a.y*weight,r.z+a.z*weight,r.w+a.w*weight);
                }
            }
            sum+=k;
        }
        const weight=sum>1e-7?clamp(c.weight):0;
        if(scaleOnly){
            if(weight){
                for(const axis of xyz){
                    const x=size[axis];
                    size[axis]=Math.sign(x)*Math.pow(Math.abs(x),1/sum);
                    if(!Number.isFinite(size[axis]))size[axis]=c.scaleAtRest[axis];
                }
                if(w)size=div(size,w.s);
            }
            n.s=blend(c.scaleAtRest,size,weight,c.scalingAxis,n.s);
            return;
        }
        if(sum>1)p=scale(p,1/sum);
        if(c.translationAtRest){
            const local=parent?S.project(parent,p,true):p;
            n.p=blend(c.translationAtRest,link?local:add(local,c.translationOffset),weight,c.translationAxis,n.p);
        }
        if(c.rotationAtRest){
            const rest=euler(c.rotationAtRest);
            let desired=rest;
            if(weight){
                const goal=aim?align(c,p,S.world(n)):link?qnorm(r):product(qnorm(r),euler(c.rotationOffset));
                if(goal)desired=w?S.relativeRotation(w.s,product(inv(w.q),goal)):goal;
            }
            const next=slerp(rest,desired,weight,true);
            n.q=c.rotationAxis===7?next:euler(blend(c.rotationAtRest,angles(next),1,c.rotationAxis,angles(n.q)));
        }
    }
    // Resolve parents and constrained sources before their dependents even
    // when the editor hierarchy is reversed. A cycle samples its previous pose.
    let stamp=0;
    function visit(n){
        if(!n||n.dead||n.constraintStamp===stamp)return;
        n.constraintStamp=stamp;
        visit(S.map[n.parent]);
        if(!n.constraints||!S.active(n))return;
        for(const c of n.constraints){
            if(!c.constraintActive||!c.$enabled)continue;
            for(const src of c.sources)if(src.weight)visit(src.sourceTransform?.$node);
            if(c.useUpObject||c.worldUpType===1||c.worldUpType===2)visit(c.worldUpObject?.$node);
            solve(n,c);
        }
    }
    function tick(){stamp++;for(const n of all)visit(n)}
    function source(s){
        return {$struct:true,$type:'Animations.ConstraintSource',sourceTransform:s.sourceTransform,weight:s.weight};
    }
    function fresh(s,existing){
        return {sourceTransform:s.sourceTransform,weight:s.weight,translationOffset:existing?.translationOffset||v(),
            rotationOffset:existing?.rotationOffset||v()};
    }
    function call(type,name,c,args){
        const [a,b]=args,list=c.sources;
        function entry(i){
            if(i<0||i>=list.length)throw Error('Constraint source out of range');
            return list[i];
        }
        switch(name){
            case 'get_sourceCount':return list.length;
            case 'GetSource':return source(entry(a));
            case 'SetSource':list[a]=fresh(b,entry(a));return;
            case 'AddSource':list.push(fresh(a));return list.length-1;
            case 'RemoveSource':entry(a);list.splice(a,1);return;
            case 'GetSources':a.length=0;for(const s of list)a.push(source(s));a.$version=(a.$version||0)+1;return;
            case 'SetSources':c.sources=a.map((s,i)=>fresh(s,list[i]));return;
            case 'GetTranslationOffset':return copy(entry(a).translationOffset);
            case 'GetRotationOffset':return copy(entry(a).rotationOffset);
            case 'SetTranslationOffset':entry(a).translationOffset=copy(b);return;
            case 'SetRotationOffset':entry(a).rotationOffset=copy(b);return;
        }
        const k=name.slice(4);
        if(k==='rotationOffsets'||k==='translationOffsets'){
            const offset=k.slice(0,-1);
            if(name.startsWith('get_'))return list.map(s=>copy(s[offset]));
            if(a.length!==list.length)throw Error('Constraint offsets must match source count');
            for(let i=0;i<list.length;i++)list[i][offset]=copy(a[i]);
            return;
        }
        if(name.startsWith('get_'))return copy(c[k]);
        if(name.startsWith('set_')){c[k]=k==='weight'&&list?clamp(a):copy(a);return}
        throw Error(type+'.'+name);
    }
    return {attach,hydrate,call,tick,release:n=>all.delete(n)};
}
