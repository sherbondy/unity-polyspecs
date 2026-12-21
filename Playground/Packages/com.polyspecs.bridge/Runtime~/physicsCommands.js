// Batched 3D queries share the normal scene queries and the synchronous
// JobHandle timeline. The caller owns both buffers and the unused suffix
// after the first invalid collider in each result block.
function polyPhysicsCommands(M,S){
    const {v,q,copy}=M,P=S.physics,B=S.buffers;
    const shapes={
        RaycastCommand:['from','direction'],
        SpherecastCommand:['origin','radius','direction'],
        BoxcastCommand:['center','halfExtents','orientation','direction'],
        CapsulecastCommand:['point1','point2','radius','direction'],
        OverlapSphereCommand:['point','radius'],
        OverlapBoxCommand:['center','halfExtents','orientation'],
        OverlapCapsuleCommand:['point0','point1','radius']
    };
    const supports=t=>t==='QueryParameters'||t==='ColliderHit'||Object.prototype.hasOwnProperty.call(shapes,t);
    const params=(layerMask=-5,hitMultipleFaces=0,hitTriggers=0,hitBackfaces=0)=>({
        $type:'QueryParameters',$struct:true,layerMask,hitMultipleFaces:+!!hitMultipleFaces,hitTriggers,hitBackfaces:+!!hitBackfaces
    });
    const found=collider=>({$type:'ColliderHit',$struct:true,collider});
    function zero(t){
        if(t==='QueryParameters')return params(0);
        if(t==='ColliderHit')return found(null);
        const x={$type:t,$struct:true,physicsScene:S.zero('PhysicsScene'),queryParameters:params(0)};
        if(!t.startsWith('Overlap'))x.distance=0;
        for(const k of shapes[t])x[k]=k==='orientation'?q(0,0,0,0):k==='radius'?0:v();
        return x;
    }
    function create(t,args){
        if(!args.length)return zero(t);
        if(t==='QueryParameters')return params(...args);
        const fields=shapes[t];
        let i=0;
        const physicsScene=args[0]?.$type==='PhysicsScene'?copy(args[i++]):S.scenePhysics.call('Physics','get_defaultPhysicsScene',null,[]);
        const x={$type:t,$struct:true,physicsScene};
        for(const k of fields)x[k]=copy(args[i++]);
        const value=args[i++];
        if(value?.$type==='QueryParameters'){
            x.queryParameters=copy(value);
            if(!t.startsWith('Overlap'))x.distance=args[i]??Number.MAX_VALUE;
        }else{
            // Legacy overloads take the distance and a mask. Current Unity
            // takes the maximum hit count at ScheduleBatch.
            x.queryParameters=params(args[i]);x.distance=value;
        }
        return x;
    }
    function run(c,max){
        const p=c.queryParameters,mask=p.layerMask,trigger=p.hitTriggers;
        const faces=S.doc.queriesHitBackfaces;
        S.doc.queriesHitBackfaces=!!p.hitBackfaces;
        try{
            switch(c.$type){
                case 'RaycastCommand':
                    return P.cast({origin:c.from,direction:c.direction},c.distance,mask,trigger,
                        false,-Infinity,Infinity,null,false,p.hitMultipleFaces?max:1);
                case 'OverlapSphereCommand':return P.overlap(c.point,c.radius,mask,trigger);
                case 'OverlapBoxCommand':return P.overlap(c.center,c.halfExtents,mask,trigger,false,-Infinity,Infinity,c.orientation);
                case 'OverlapCapsuleCommand':return P.overlapCapsule(c.point0,c.point1,c.radius,mask,trigger);
                default:{
                    let shape;
                    if(c.$type==='SpherecastCommand')shape=P.sweeps.capsule(c.origin,c.origin,c.radius);
                    else if(c.$type==='CapsulecastCommand')shape=P.sweeps.capsule(c.point1,c.point2,c.radius);
                    else shape=P.sweeps.box(c.center,c.halfExtents,c.orientation);
                    return P.sweeps.cast(shape,c.direction,c.distance,mask,trigger,true);
                }
            }
        }finally{S.doc.queriesHitBackfaces=faces}
    }
    function schedule(t,args){
        const [commands,results,min,limit]=args;
        const overlap=t.startsWith('Overlap');
        const max=typeof limit==='number'?limit:1;
        const input=B.check(commands),output=B.check(results,true),count=B.count(commands);
        if(!Number.isInteger(max)||max<=0||!Number.isInteger(min)||min<1)
            throw S.exception('A query batch needs positive sizes.','System.ArgumentOutOfRangeException');
        if(input===output||B.count(results)<count*max)
            throw S.exception('Provide a separate result buffer with commands.Length * maxHits entries.','System.ArgumentException');
        const prev=S.spatialRead;
        S.spatialRead=true;
        try{
            for(let i=0;i<count;i++){
                const c=B.get(commands,i),base=i*max;
                const valid=c.$type===t&&S.scenePhysics.call('PhysicsScene','IsValid',c.physicsScene,[]);
                const hits=valid?P.query(c.physicsScene.domain,()=>run(c,max)):[];
                const n=Math.min(hits.length,max);
                for(let j=0;j<n;j++)B.put(results,base+j,overlap?found(hits[j]):hits[j]);
                if(n<max)B.put(results,base+n,S.zero(overlap?'ColliderHit':'RaycastHit'));
            }
        }finally{
            if(!prev)P.endRead();
            S.spatialRead=prev;
        }
        return S.jobs.done();
    }
    function call(t,name,target,args){
        if(name==='.ctor'){
            const v=create(t,args);
            if(target?.$ref)S.write(target,v);
            return v;
        }
        if(name==='get_Default')return params();
        if(name==='ScheduleBatch')return schedule(t,args);
        const c=S.get(target),k=name.slice(4);
        if(t==='ColliderHit'){
            if(k==='entityId')return c.collider?S.entityId(c.collider):{$type:'EntityId',$struct:true,[S.doc.entityBits===64?'m_rawData':'m_Data']:0};
            if(k==='instanceID')return c.collider?S.identity(c.collider):0;
            return c.collider&&!c.collider.$dead&&!c.collider.$node?.dead?c.collider:null;
        }
        const x=k==='layerMask'?c.queryParameters:c;
        if(k==='maxHits')return name==='get_maxHits'?1:undefined;
        if(name.startsWith('get_'))return copy(x[k]);
        x[k]=copy(args[0]);
    }
    return {supports,zero,call};
}
