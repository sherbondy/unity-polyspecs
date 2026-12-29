// One typed packet stream for both the Specs native module and host tests.
// Physics stays in Unity coordinates (metres, seconds, radians). Handedness
// and centimetre conversion belong exclusively to the Lens presentation.
function polyWorld3D(M,S,api) {
    const {v,q,sub,add,scale,rotate,inv,product,qnorm}=M;
    const execute=S.native.openPhysics3D();
    const links=api.articulations;
    const reply=new Float32Array(64),axes=M.axes.slice(0,3);
    const modelIds=new Map(),faceIds=new Map(),pending=new Set(),dynamic=new Map();
    const available=[];
    let nextMesh=1;
    // PhysX capsules are symmetric along local X. Use the same endpoint
    // order as Unity for Y and Z, since it breaks GJK support ties.
    const turn=[q(),q(0,0,Math.SQRT1_2,Math.SQRT1_2),q(0,Math.SQRT1_2,0,Math.SQRT1_2)];
    const reasons=['','invalid values','short reply','invalid geometry','missing handle','allocation failed',
        'unsupported operation','simulation failed','capacity exceeded','internal error'];
    function send(packet,result=reply) {
        const data=packet instanceof Float32Array?packet:new Float32Array(packet);
        // CoreJS passes ArrayBuffers across the ABI, not typed array views.
        const count=data[0]===20&&stream?.modify?stream.modify(execute,data.buffer,result.buffer):
            execute(data.buffer,result.buffer);
        if(!(count>=0&&count<=result.length))throw Error('PhysX command '+data[0]+': '+(reasons[-count]||count));
        return count;
    }
    if(send([0])!==1||reply[0]!==412)throw Error('Expected the PolySpecs PhysX 4.1.2 module');
    // PhysX can still own the old surface between a script assignment
    // and the following fixed step. Reclaim the ID only after detachment.
    function releaseMesh(key){
        const id=modelIds.get(key);
        if(!id)return true;
        send([6,id]);
        if(!reply[0])return false;
        modelIds.delete(key);faceIds.delete(id);available.push(id);
        return true;
    }
    function retire(model){
        const keys=dynamic.get(model);
        if(!keys)return;
        for(const key of keys)if(!releaseMesh(key))pending.add(key);
        dynamic.delete(model);
    }
    function mesh(b) {
        const {model,w}=b.surface;
        const reflect=model.convex?[Math.sign(w.s.x),Math.sign(w.s.y),Math.sign(w.s.z)]:[1,1,1];
        const flags=(b.source.cookingOptions??model.cookingOptions??30)&30;
        const key=b.source.surface+'/'+flags+'/'+reflect.join(',');
        if(model.runtime){
            pending.delete(key);
            if(!dynamic.has(model))dynamic.set(model,new Set());
            dynamic.get(model).add(key);
        }
        if(modelIds.has(key))return modelIds.get(key);
        const id=available.length?available[available.length-1]:nextMesh;
        if(model.grid){
            const {n,heights,holes}=model.grid;
            const data=new Float32Array(3+(n*n+1)/2);
            data.set([7,id,n]);
            const words=new Uint16Array(data.buffer,12);
            words.set(heights);
            for(let k=0;k<holes.length;k++){
                let bits=holes[k];
                for(let i=k*8;bits;i++,bits>>=1)
                    if(bits&1)words[i+Math.floor(i/(n-1))]|=32768;
            }
            send(data);
            if(available.length)available.pop();else nextMesh++;
            modelIds.set(key,id);return id;
        }
        const {points,indices,convex,xyz}=model;
        const n=xyz?xyz.length/3:points.length,t=convex?0:indices.length/4;
        const data=new Float32Array(5+3*n+3*t+(flags===30?0:1));
        if(flags!==30)data[data.length-1]=flags;
        data.set([1,id,convex?5:4,n,t]);
        let k=5;
        // Packed triangle soup has no convex sign reflection.
        if(xyz){data.set(xyz,k);k+=xyz.length}
        else for(const p of points){
            data[k++]=p.x*reflect[0];data[k++]=p.y*reflect[1];data[k++]=p.z*reflect[2];
        }
        // Undo the editor BVH partition. Preserve the original face order
        // where possible, including across submeshes.
        if(t){
            const order=new Uint32Array(t);
            for(let i=0;i<t;i++)order[i]=i*4;
            order.sort((a,b)=>indices[a+3]-indices[b+3]||a-b);
            faceIds.set(id,order);
            for(const i of order){data[k++]=indices[i];data[k++]=indices[i+1];data[k++]=indices[i+2]}
        }
        send(data);
        if(available.length)available.pop();else nextMesh++;
        modelIds.set(key,id);return id;
    }
    function shape(b,parent=null,own=false) {
        let p=b.center,d=b.rotation||q(),h=b.half,id=0,kind=1;
        if(b.surface) {
            const {model,w}=b.surface;
            id=mesh(b);kind=model.grid?6:model.convex?5:4;d=w.q;p=w.p;
            h=model.grid?M.mul(w.s,model.extent):w.s;
        }else if(b.round) {
            kind=b.span?3:2;
            h=v(b.r,b.span||0);
            if(b.span)d=b.source?.capsule===undefined?M.fromTo(v(1),b.dir):M.transformProduct(d,turn[b.source.capsule]);
        }
        if(parent&&own){
            // Compound-free colliders already have an exact local frame.
            // A world round trip adds tiny off-diagonal terms to the
            // inertia tensor. A sphere then has an arbitrary lock axis.
            p=b.surface?v():b.localCenter||M.mul(b.source.center,parent.s);
            d=b.span?turn[b.source.capsule]:q();
        }else if(parent){
            const rotation=inv(parent.q);
            p=rotate(rotation,sub(p,parent.p));
            d=qnorm(product(rotation,d));
        }
        return [kind,p.x,p.y,p.z,d.x,d.y,d.z,d.w,h.x,h.y,h.z,id];
    }
    function queryable(b){
        if(b.d2||b.empty)return false;
        if(b.surface){
            const a=b.surface.w.s;
            return Math.min(Math.abs(a.x),Math.abs(a.y),Math.abs(a.z))>=1e-6;
        }
        return b.round?b.r>0:Math.min(b.half.x,b.half.y,b.half.z)>0;
    }
    // A movement query is independent of the simulation stream. It sees
    // the same filtered neighborhood as the compact controller, including
    // the selected physics scene and per-collider layer overrides.
    let movement;
    function character(cap,axis,cfg,height,delta,boxes){
        // Convert the full height and radius independently, then subtract
        // in Unity's float precision. Rounding just the final segment can
        // put a flush foot a fraction inside the floor and trigger recovery.
        const radius=Math.fround(cap.r),h=Math.fround(2*Math.fround(cap.half.y)-2*radius);
        const contact=cfg.skinWidth;
        if(!(radius>=.00001&&h>=.00001&&contact>=.00001&&height<=h+2*radius)||
            boxes.some(b=>!queryable(b)))return null;
        const limits=Math.max(0,Math.cos(cfg.slopeLimit*M.rad));
        const values=[24,...xyz(cap.center),...xyz(delta),...xyz(axis),radius,h,contact,height,limits,
            cfg.minMoveDistance,S.time.deltaTime,+!!cfg.enableOverlapRecovery|2,boxes.length];
        for(const target of boxes)values.push(+(!!target.owner||!!target.n.character),...shape(target));
        // Copy all fields before dispatch. A hit callback may move another
        // controller, or disable a collider and invalidate the current view.
        movement??=new Float32Array(5+11*256);
        const size=send(values,movement),length=movement[4];
        if(!Number.isInteger(length)||length<0||size!==5+11*length)throw Error('Incomplete PhysX movement');
        const touches=[];
        for(let i=0,k=5;i<length;i++,k+=11){
            const b=boxes[movement[k]-1];
            if(!b)throw Error('Unknown character obstacle');
            touches.push([b,{normal:vecAt(movement,k+1),point:vecAt(movement,k+4),
                direction:vecAt(movement,k+7),length:movement[k+10]}]);
        }
        return {delta:vecAt(movement,0),flags:movement[3],touches};
    }
    function raycast(b,origin,dir,max){
        if(!queryable(b))return undefined;
        if(!(max>=0)||!Number.isFinite(origin.x)||!Number.isFinite(origin.y)||!Number.isFinite(origin.z)||
            !(Math.abs(M.dot(dir,dir)-1)<.0001))return null;
        if(Math.max(Math.abs(origin.x),Math.abs(origin.y),Math.abs(origin.z))>1e7)return undefined;
        // Reject bounds before any geometry is cooked or sent to the host.
        // Leave room for a float store at each end of the interval.
        let low=0,high=max;
        for(const axis of axes){
            const a=b.min[axis],z=b.max[axis],p=origin[axis],d=dir[axis];
            const bias=1e-6*Math.max(1,Math.abs(a),Math.abs(z),Math.abs(p));
            if(!d){
                if(p<a-bias||p>z+bias)return null;
                continue;
            }
            const enter=(a-p-bias)/d,exit=(z-p+bias)/d;
            low=Math.max(low,Math.min(enter,exit));high=Math.min(high,Math.max(enter,exit));
            if(low>high)return null;
        }
        const model=b.surface?.model;
        if(model?.terrain&&!model.grid)return undefined;
        const target=shape(b);
        const count=send([8,...target,...xyz(origin),...xyz(dir),Math.min(max,1e8),+!!S.doc.queriesHitBackfaces]);
        if(!reply[0])return null;
        if(count!==11)throw Error('Incomplete PhysX raycast');
        const point=vecAt(reply,2),normal=vecAt(reply,5),distance=reply[1];
        if(!model||model.convex)return {distance,point,normal};
        const u=reply[9],t=reply[10],barycentricCoordinate=v(Math.fround(1-Math.fround(u+t)),u,t);
        if(!model.grid){
            const slot=faceIds.get(target[11])?.[reply[8]];
            if(slot===undefined)return undefined;
            return api.meshHit(b.surface,slot,{distance,point,normal,barycentricCoordinate});
        }
        const {w}=b.surface;
        const local=M.div(rotate(inv(w.q),sub(point,w.p)),w.s);
        const uv=M.v2(local.x/model.extent.x,local.z/model.extent.z);
        return {distance,point,normal,barycentricCoordinate,triangleIndex:-1,
            textureCoord:uv,textureCoord2:M.v2(uv.x,uv.y)};
    }
    function sweep(a,b,d,max,rawDirection=false){
        if(!queryable(a)||!queryable(b)||a.surface&&!a.surface.model.convex)return undefined;
        const target=shape(b);
        const flags=+!!S.doc.queriesHitBackfaces|(rawDirection?4:0);
        const count=send([4,...shape(a),...target,d.x,d.y,d.z,Math.min(max,1e8),flags]);
        if(!reply[0])return null;
        if(count!==9)throw Error('Incomplete PhysX sweep');
        const face=reply[8]<0?undefined:faceIds.get(target[11])?.[reply[8]];
        return {initial:reply[0]===2,distance:reply[1],point:vecAt(reply,2),normal:vecAt(reply,5),
            slot:b.surface?.model.terrain?undefined:face};
    }
    function overlap(a,b){
        if(!queryable(a)||!queryable(b))return undefined;
        send([5,...shape(a),...shape(b)]);
        return !!reply[0];
    }
    function penetration(a,b) {
        if(!queryable(a)||!queryable(b)||a.surface&&!a.surface.model.convex&&b.surface&&!b.surface.model.convex)return null;
        send([2,...shape(a),...shape(b)]);
        return reply[0]?{penetration:reply[1],normal:v(reply[2],reply[3],reply[4])}:null;
    }
    function closest(b,p){
        if(!queryable(b))return p;
        send([3,...shape(b),p.x,p.y,p.z]);
        return v(reply[0],reply[1],reply[2]);
    }
    const settings=api.settings;
    const ids=new WeakMap();
    function idFor(c){
        if(!ids.has(c))ids.set(c,++nextShape);
        return ids.get(c);
    }
    const actors=new Map(),index=new Map(),shapes=new Map(),byId=new Map(),pairs=new Map();
    let threshold=-1,frictionFlags=0,region=null;
    function configure(){
        const improved=settings.flags&16;
        if(frictionFlags!==improved){send([18,+!!improved]);frictionFlags=improved}
        if(settings.region&&region!==settings.region){
            const [min,max,n]=settings.region;
            send([19,...min,...max,n]);region=settings.region;
        }
    }
    let serial=0,nextShape=0,stamp=0,started=false,simulating=false;
    let buffer=new Float32Array(64),contacts=new Float32Array(64);
    const xyz=t=>[t.x,t.y,t.z],xyzw=t=>[t.x,t.y,t.z,t.w];
    const same=(a,b,k=0,eps=0)=>{
        if(!a||a.length!==b.length)return false;
        for(let i=k;i<b.length;i++)
            if(a[i]!==b[i]&&(!eps||!(Math.abs(a[i]-b[i])<=eps)))return false;
        return true;
    };
    const vecAt=(data,i)=>v(data[i],data[i+1],data[i+2]);
    const rotAt=(data,i)=>q(data[i],data[i+1],data[i+2],data[i+3]);
    const equal=(a,b)=>a&&a.x===b.x&&a.y===b.y&&a.z===b.z;
    const samePose=(a,b)=>a===b||a&&equal(a.p,b.p)&&equal(a.q,b.q)&&a.q.w===b.q.w;
    const limited=n=>Math.max(0,Math.min(n,1e7));
    let stream;
    function initialize(){
        const bounce=Math.max(.0001,settings.bounceThreshold);
        if(started){
            if(threshold!==bounce){send([17,bounce]);threshold=bounce}
            configure();
            return;
        }
        threshold=bounce;
        const init=[10,...xyz(S.gravity),threshold,settings.flags||0,settings.friction||0];
        if(S.contactEvents){
            stream=S.contactEvents.stream(api.key,send,byId,faceIds);
            init.push(1);
        }
        send(init);
        frictionFlags=settings.flags&16;region=null;configure();
        started=true;
    }
    function syncActor(n) {
        let item=actors.get(n);
        if(item?.stamp===stamp)return item;
        const b=n.body&&!n.body.d2?n.body:null;
        // A CharacterController has no managed Rigidbody. Its collision
        // capsule still needs a moving PhysX actor to interact with static
        // triggers. Keep this actor private to simulation and never feed
        // a solver pose back into the swept character or its hierarchy.
        const controller=!b&&!!n.character?.shape.enabled&&n.character.shape.detectCollisions!==false&&!n.character.$dead;
        if(item&&(item.body!==b||item.controller!==controller)){detach(item);item=null}
        if(!item){
            item={id:++serial,n,body:b,controller};
            actors.set(n,item);index.set(item.id,item);
        }
        item.stamp=stamp;
        const w=S.world(n);
        if(!b&&item.transform===w)return item;
        const c=b||{};
        const extra=(c.customCom?1:0)|(c.customInertia?2:0)|
            (S.doc.physicsVersion>=67&&c.customCom&&c.customInertia?4:0);
        const attributes=[controller?2:b?(c.kinematic?2:1):0,c.constraints||0,+!!c.gravity,c.ccd??(c.continuous?1:0),
            c.drag||0,c.angularDrag||0,limited(c.maxLinearVelocity??1e7),limited(c.maxAngularVelocity??settings.maxAngularVelocity??7),
            limited(c.depenetration??settings.depenetration??10),c.sleepThreshold??settings.sleepThreshold??.005,
            c.iterations??settings.iterations??6,c.velocityIterations??settings.velocityIterations??1,
            c.mass??1,extra,...xyz(c.customCom&&c.com?c.com:v()),...xyz(c.customInertia&&c.inertia?c.inertia:v(1,1,1)),
            ...xyzw(c.customInertia&&c.inertiaRotation?c.authoredMass?.rotation||c.inertiaRotation:q())];
        if(!b&&!controller||!same(item.attributes,attributes)){
            send([11,item.id,attributes[0],...xyz(w.p),...xyzw(w.q),...attributes.slice(1)]);
            item.attributes=attributes;
        }
        if(!b&&!controller||!item.transform)item.transform=w;
        return item;
    }
    function syncCollider(b) {
        const c=b.source,n=b.n;
        if(c.detectCollisions===false)return;
        let state=shapes.get(c);
        // The shape builder replaces its geometry record after a scale,
        // pose, owner or collider edit. Only a record already registered
        // with this world can reuse the minimum size check.
        if(state?.b!==b&&!queryable(b))return;
        const a=syncActor(b.owner||n);
        if(b.surface&&!b.surface.model.convex&&(c.trigger||a.body&&!a.body.kinematic))return;
        if(!state){
            state={id:idFor(c)};
            shapes.set(c,state);byId.set(state.id,state);
        }
        const m=c.material3D&&!c.material3D.$dead?c.material3D:null;
        const mask=S.doc.matrix?.[n.layer]??-1;
        const include=c.include|a.body?.include,exclude=c.exclude|a.body?.exclude;
        // Materials, the collision matrix and overrides are mutable in
        // place. Compare the actual values on every step without allocating
        // a fresh packet for each stationary collider.
        const trigger=+!!c.trigger,ccd=(a.body?.ccd||0)|(c.modify?8:0)|(a.body?.detect===false?16:0),priority=M.clamp(c.priority||0,-16777215,16777215);
        const offset=c.offset3D??settings.contactOffset??.01;
        const sf=m?.staticFriction??.6,df=m?.dynamicFriction??.6,bounce=m?.bounciness??c.bounce??0;
        const fc=m?.frictionCombine||0,bc=m?.bounceCombine||0,prev=state.props;
        const update=!prev||prev[0]!==a.id||prev[1]!==trigger||prev[2]!==n.layer||
            prev[3]!==(mask&65535)||prev[4]!==(mask>>>16)||prev[5]!==ccd||
            prev[6]!==(include&65535)||prev[7]!==(include>>>16)||prev[8]!==(exclude&65535)||prev[9]!==(exclude>>>16)||
            prev[10]!==priority||prev[11]!==offset||prev[12]!==sf||prev[13]!==df||
            prev[14]!==bounce||prev[15]!==fc||prev[16]!==bc;
        const transform=a.body||a.controller?S.world(a.n):a.transform;
        if(update||state.b!==b||state.transform!==transform){
            const pose=shape(b,transform,n===a.n&&!b.surface);
            if(update||!same(state.pose,pose,0,1e-6)){
                const props=update?[a.id,trigger,n.layer,mask&65535,mask>>>16,ccd,
                    include&65535,include>>>16,exclude&65535,exclude>>>16,priority,offset,sf,df,bounce,fc,bc]:prev;
                send([12,state.id,...props,...pose]);
                state.pose=pose;state.props=props;
            }
            state.b=b;state.transform=transform;
        }
        state.stamp=stamp;
    }
    // During a sliced scene switch rendering can run long before the
    // next physics step. Retire dead bodies now without touching live
    // constraints, registration order or the next simulation timestamp.
    function prune(){
        if(!started||simulating||prepared||unpublished)return;
        links?.prune();
        for(const [c,item] of shapes)if(item.b.n.dead){
            send([13,item.id]);shapes.delete(c);byId.delete(item.id);
        }
        for(const [key,pair] of pairs)if(pair.a.b.n.dead||pair.b.b.n.dead)pairs.delete(key);
        const removed=new Set();
        for(const [node,actor] of actors)if(node.dead){
            api.wheels?.remove(actor.id);send([14,actor.id]);index.delete(actor.id);actors.delete(node);removed.add(actor.id);
        }
        if(removed.size)for(const item of shapes.values())if(removed.has(item.props?.[0]))item.props=null;
        for(const key of pending)if(releaseMesh(key))pending.delete(key);
    }
    function detach(item) {
        if(item.link){links.retire(item);return}
        api.wheels?.remove(item.id);send([14,item.id]);forget(item);
    }
    function forget(item){
        actors.delete(item.n);index.delete(item.id);
        for(const entry of shapes.values())if(entry.props?.[0]===item.id)entry.props=null;
    }
    // Reproduce component registration, independently of the hierarchy used
    // for scene traversal. PhysX partitions constraints by insertion order.
    // Only new actors need ordering. Existing handles keep their places.
    function register(n){
        const old=actors.get(n);
        if(old)detach(old);
        const item={id:++serial,n,body:n.body,link:true};
        actors.set(n,item);index.set(item.id,item);
        return item;
    }
    if(links)links.open({send,register,forget,owns:api.owns,assign:api.assign,samePose,
        refresh:()=>{if(!simulating&&!prepared&&!unpublished)synchronize()}});
    const newBodies=[];
    function synchronize(){
        initialize();stamp++;
        S.readSpace(()=>{
            newBodies.length=0;
            links?.synchronize(stamp);
            for(const n of S.physical)if(n.body&&!n.body.d2&&S.active(n)&&api.owns(n,false)){
                if(actors.get(n)?.body===n.body)syncActor(n);
                else newBodies.push(n);
            }
            if(newBodies.length>1)newBodies.sort((a,b)=>(a.body.sequence||Infinity)-(b.body.sequence||Infinity));
            for(const n of newBodies)syncActor(n);
            newBodies.length=0;
            // A Rigidbody with detection off still rotates about its mass
            // center. Keep its non-query geometry attached in the solver.
            const list=api.all(false,-1,null,true);
            if(list.some(b=>b.source.sequence&&!shapes.has(b.source)))
                list.sort((a,b)=>(a.source.sequence||Infinity)-(b.source.sequence||Infinity));
            for(const b of list)syncCollider(b);
        });
        for(const [c,item] of shapes)if(item.stamp!==stamp){
            send([13,item.id]);shapes.delete(c);byId.delete(item.id);
        }
        for(const a of actors.values())if(a.stamp!==stamp)detach(a);
        links?.attach();
        if(api.wheels)api.wheels.synchronize(send,actors,idFor,api.owns,same);
        if(api.joints3D)api.joints3D.synchronize(send,actors);
        for(const key of pending)if(releaseMesh(key))pending.delete(key);
    }
    function apply(data,item,b) {
        const w=S.world(item.n);
        let flags=0;
        if(!samePose(item.transform,w)){
            // A moving kinematic platform must transfer its motion through
            // PhysX. A teleport would clear the velocity seen by contacts.
            let target=false;
            if(b.kinematic){
                for(let n=item.n;n;n=S.map[n.parent]){
                    const driver=n.animatedPhysics;
                    if(driver?.physics&&driver.$enabled&&!driver.$dead&&driver.playing){
                        target=true;break;
                    }
                }
            }
            flags|=target?8:1;
        }
        if(!b.kinematic){
            if(!equal(item.linear,b.velocity))flags|=2;
            if(!equal(item.angular,b.angular))flags|=4;
            if(b.sleepChange)flags|=b.sleepChange;
            if(b.forces)for(let i=0;i<8;i++)if(b.forces[i])flags|=64<<i;
        }
        if(b.motionPosition||b.motionRotation)flags|=8;
        item.incoming=b.velocity;
        if(!flags)return;
        data[5]++;
        data.push(item.id,flags);
        if(flags&1)data.push(...xyz(w.p),...xyzw(w.q));
        if(flags&2)data.push(...xyz(b.velocity));
        if(flags&4)data.push(...xyz(b.angular));
        if(flags&8)data.push(...xyz(b.motionPosition||w.p),...xyzw(b.motionRotation||w.q));
        for(let i=0;i<8;i++)if(flags&(64<<i))data.push(...xyz(b.forces[i]));
        b.motionPosition=b.motionRotation=b.forces=b.sleepChange=null;
    }
    let publication=0;
    function receive(data,publish){
        publication++;
        links?.receive(publish);
        // The native registry does not promise hierarchy order. A child's
        // local transform must be computed against the parent's new pose.
        for(let i=0,k=3;i<data[0];i++,k+=25)index.get(data[k]).offset=k;
        for(let i=0,k=3;i<data[0];i++,k+=25)pull(index.get(data[k]));
        function pull(a){
            if(a.received===publication)return;
            a.received=publication;
            if(a.controller||a.link)return;
            const n=a.n,b=a.body,k=a.offset;
            for(let p=S.map[n.parent];p;p=S.map[p.parent])if(p.body&&!p.body.d2){
                const parent=actors.get(p);
                if(parent?.body)pull(parent);
                break;
            }
            const p=vecAt(data,k+1),r=rotAt(data,k+4);
            if(n.dead||!api.owns(n,false)||n.body!==b)return;
            if(!publish){api.assign(n,'p',p);api.assign(n,'q',r)}
            else if(!samePose(S.world(n),{p,q:r})){S.move(n,p);S.turn(n,r)}
            b.velocity=vecAt(data,k+8);b.angular=vecAt(data,k+11);b.sleeping=!!data[k+14];
            if(!b.kinematic)b.massDirty=false;
            if(!b.kinematic&&!b.customCom)b.com=vecAt(data,k+15);
            if(!b.kinematic&&!b.customInertia){b.inertia=vecAt(data,k+18);b.inertiaRotation=rotAt(data,k+21)}
            a.transform=S.world(n);a.linear={...b.velocity};a.angular={...b.angular};
        }
    }
    function report(event,phase,motion=event.motion) {
        const a=event.a.b,b=event.b.b;
        if(a.n.dead||b.n.dead)return;
        const left=motion?.[0]||actors.get(a.owner)?.incoming||v();
        const right=motion?.[2]||actors.get(b.owner)?.incoming||v();
        const relative=sub(right,left);
        const list=phase==='Exit'?[]:event.contacts;
        const normal=list[0]?.normal||v(),point=list[0]?.point||v();
        api.notify(a,b,phase,normal,relative,point,list,true,undefined,motion);
        const reverse=list.map(c=>({...c,normal:scale(c.normal,-1),impulse:scale(c.impulse,-1)}));
        api.notify(b,a,phase,scale(normal,-1),scale(relative,-1),point,reverse,true,undefined,motion,true);
    }
    function flush(count,breaks){
        const need=13*count+breaks;
        if(need){
            if(contacts.length<need)contacts=new Float32Array(need*2);
            if(send([21],contacts)!==need)throw Error('Incomplete PhysX contact stream');
        }
        const details=stream?.read(count);
        stream?.publish(count,contacts);
        for(let i=13*count;i<need;i++)api.joints3D.broken(contacts[i]);
        const changed=new Map(),lost=new Map();
        const motion=i=>{
            if(!details||!S.doc.contactEvents.motion)return null;
            const j=i/13*15+3;
            return [vecAt(details,j),vecAt(details,j+3),vecAt(details,j+6),vecAt(details,j+9)];
        };
        for(let i=0;i<13*count;i+=13) {
            const a=byId.get(contacts[i]),b=byId.get(contacts[i+1]),phase=contacts[i+2];
            if(!a||!b)continue;
            const key=a.id<b.id?a.id+'_'+b.id:b.id+'_'+a.id;
            if(phase===2||phase===4){lost.set(key,motion(i));continue}
            let value=changed.get(key);
            if(!value){
                value={a,b,trigger:phase===3,contacts:[],motion:motion(i)};
                changed.set(key,value);
            }
            if(phase<2)value.contacts.push({point:vecAt(contacts,i+3),normal:vecAt(contacts,i+6),
                impulse:vecAt(contacts,i+9),separation:contacts[i+12]});
        }
        // PhysX supplies found/lost pairs for triggers. Synthesize one
        // Unity OnTriggerStay every overlapping step, including sleeping pairs.
        for(const [key,value] of pairs){
            // In Unity, removing a 3D shape or disabling its owner retires
            // this pair silently. A separation between two live shapes
            // still delivers Exit, including when the solver puts one to sleep.
            if(!byId.has(value.a.id)||!byId.has(value.b.id))pairs.delete(key);
            else if(lost.has(key)){
                report(value,'Exit',lost.get(key));pairs.delete(key);
            }else if(value.trigger&&!changed.has(key))report(value,'Stay');
        }
        for(const [key,event] of changed){
            const previous=pairs.get(key);
            if(previous&&previous.trigger!==event.trigger)report(previous,'Exit');
            if(previous?.trigger===event.trigger)report(event,'Stay');
            else{
                report(event,'Enter');
                if(event.trigger)report(event,'Stay');
            }
            pairs.set(key,event);
        }
    }
    // RunSimulationStages may separate native simulation from transform
    // publication. Keep that scene's result packet until publication, and
    // expose the new Rigidbody pose and velocity immediately after Run.
    let prepared=false,unpublished=false,lastDelta=0;
    function run(dt){
        const data=[20,dt,...xyz(S.gravity),0];
        let count=0;
        links?.load(dt);
        for(const actor of actors.values())if(actor.body&&!actor.link){
            count++;
            apply(data,actor,actor.body);
        }else if(actor.controller){
            count++;
            const pose=S.world(actor.n);
            const c=actor.n.character;
            const target=c?.target;
            const moving=target&&equal(target.end,pose.p);
            const start=moving?target.start:pose.p;
            const teleport=!equal(actor.transform.p,start)||!samePose({p:pose.p,q:actor.transform.q},pose);
            const flags=(teleport?1:0)|(moving&&!equal(start,pose.p)?8:0);
            if(flags){
                data[5]++;
                data.push(actor.id,flags);
                if(flags&1)data.push(...xyz(start),...xyzw(pose.q));
                if(flags&8)data.push(...xyz(pose.p),...xyzw(pose.q));
                actor.transform=pose;
            }
            if(c)c.target=null;
        }
        const size=3+25*count;
        if(buffer.length<size)buffer=new Float32Array(size*2);
        if(send(data,buffer)!==size||buffer[0]!==count)throw Error('Incomplete PhysX actor stream');
        prepared=false;
        lastDelta=dt;
        unpublished=true;
    }
    let pendingRelease=false;
    function releaseResults(){
        if(simulating||unpublished){pendingRelease=true;return}
        pendingRelease=false;
        stream?.release();
        buffer=new Float32Array(64);contacts=new Float32Array(64);
        if(started)send([23]);
    }
    function step(dt,stages=7,options=3) {
        if(simulating||(stages&2&&(!(dt>0)||dt>1||!Number.isFinite(dt))))return false;
        if(!started&&options&2){
            let activeBody=false;
            for(const n of S.physical)if(!n.body?.d2&&(n.body||n.character)&&S.active(n)&&api.owns(n,false)){activeBody=true;break}
            if(!activeBody)return true;
        }
        simulating=true;
        try{
            if(stages&1){
                if(unpublished)return false;
                synchronize();prepared=true;
            }
            if(stages&2){
                if(!prepared||unpublished)return false;
                stream?.expire();
                run(dt);
                if(!(stages&4))receive(buffer,false);
            }
            if(stages&4&&unpublished){
                unpublished=false;
                receive(buffer,true);
                api.remember(false);
                if(api.wheels)api.wheels.results(send,byId,idFor);
                if(api.joints3D)api.joints3D.results(send);
                flush(buffer[1],buffer[2]);
            }
            return true;
        }finally{
            simulating=false;
            if(pendingRelease&&!unpublished)releaseResults();
        }
    }
    // The solver stores accelerations and velocity changes at submission.
    // Deferring conversion until Simulate would use a later mass or frame.
    // Keep Single operations in the same order as the native body, including
    // the symmetric world matrix and the singular inverse used for locks.
    const round=Math.fround;
    function productSum(a,x,b,y,c,z){
        return round(round(round(a*x)+round(b*y))+round(c*z));
    }
    function applyBasis([a,b,c],d){
        return v(productSum(a.x,d.x,b.x,d.y,c.x,d.z),
            productSum(a.y,d.x,b.y,d.y,c.y,d.z),
            productSum(a.z,d.x,b.z,d.y,c.z,d.z));
    }
    const relative=(r,d)=>applyBasis(M.transformBasis(r,null,true),d);
    function massFrame(a,b){
        if(!b)return a;
        const x=round(a.x),y=round(a.y),z=round(a.z),w=round(a.w);
        const i=round(b.x),j=round(b.y),k=round(b.z),l=round(b.w);
        return q(round(productSum(w,i,l,x,y,k)-round(j*z)),
            round(productSum(w,j,l,y,z,i)-round(k*x)),
            round(productSum(w,k,l,z,x,j)-round(i*y)),
            round(productSum(w,l,-x,i,-y,j)-round(z*k)));
    }
    // A body's pose and its centre-of-mass pose are different frames.
    // Conversions through the engine Transform and PhysX each round to
    // Single at different points. A nearly singular tensor can magnify
    // a one-ULP difference in that rotation into a large torque readback.
    const frames=new WeakMap();
    function normalized(value,unity=false){
        const {x,y,z,w}=M.single(value);
        const xx=round(x*x),yy=round(y*y),zz=round(z*z),ww=round(w*w);
        const xy=round(xx+yy),d=unity?round(xy+round(zz+ww)):round(round(xy+zz)+ww);
        if(!(d>0))return q();
        const s=round(1/round(Math.sqrt(d)));
        return q(round(x*s),round(y*s),round(z*s),round(w*s));
    }
    function frame(n){
        const b=n.body,r=S.physics.pose(n,false).q,prev=frames.get(b);
        return prev&&prev.actor===r&&prev.axes===b.inertiaRotation?
            prev.solver:massFrame(r,b.inertiaRotation);
    }
    function saveFrame(n,solver){
        const b=n.body,axes=b.inertiaRotation;
        const actor=axes?massFrame(solver,inv(axes)):solver;
        S.physics.assign(n,'q',actor,true);
        frames.set(b,{actor,axes,solver});
    }
    function orientation(n,value){
        saveFrame(n,massFrame(normalized(value),n.body.inertiaRotation));
    }
    function rebuildFrame(n,automatic,lock){
        // Recompute automatic mass properties before restoring any custom
        // tensor. Each principal frame change preserves the actor pose.
        const b=n.body,axes=b.inertiaRotation;
        const toActor=(solver,r)=>massFrame(solver,inv(r));
        let solver=massFrame(S.physics.pose(n,false).q,automatic);
        if(b.customInertia)solver=massFrame(toActor(solver,automatic),axes);
        if(lock){
            // Unity reapplies the constraints to the world mass pose
            // and then returns an actor pose to the native setter.
            const compose=(a,r)=>normalized(M.transformProduct(a,r),true);
            const center=compose(toActor(solver,axes),axes);
            solver=massFrame(normalized(compose(center,inv(axes))),axes);
        }
        saveFrame(n,solver);
    }
    function inverseTensor(n){
        const body=n.body,m=S.physics.moments(body);
        const rot=frame(n);
        const [x,y,z]=M.transformBasis(rot,null,true);
        const reciprocal=a=>a?round(1/round(a)):0;
        const i=reciprocal(m.x),j=reciprocal(m.y),k=reciprocal(m.z);
        const entry=(a,b)=>productSum(round(i*x[a]),x[b],round(j*y[a]),y[b],round(k*z[a]),z[b]);
        const xy=entry('x','y'),xz=entry('x','z'),yz=entry('y','z');
        return [v(entry('x','x'),xy,xz),v(xy,entry('y','y'),yz),v(xz,yz,entry('z','z'))];
    }
    function tensor(n){
        const [a,b,c]=inverseTensor(n);
        const cross=(u,w)=>v(round(round(u.y*w.z)-round(u.z*w.y)),
            round(round(u.z*w.x)-round(u.x*w.z)),round(round(u.x*w.y)-round(u.y*w.x)));
        const x=cross(b,c),det=productSum(a.x,x.x,a.y,x.y,a.z,x.z);
        if(!det||!Number.isFinite(round(1/det)))return [v(1),v(0,1),v(0,0,1)];
        const s=round(1/det);
        const row=u=>v(round(u.x*s),round(u.y*s),round(u.z*s));
        return [row(x),row(cross(c,a)),row(cross(a,b))];
    }
    const times=(u,k)=>v(round(u.x*k),round(u.y*k),round(u.z*k));
    const sum=(u,w)=>v(round(u.x+w.x),round(u.y+w.y),round(u.z+w.z));
    function force(n,vector,mode,torque=false){
        const body=n.body;
        if(body.kinematic)return;
        const impulse=mode===1||mode===2;
        const i=(impulse?4:6)+Number(torque);
        let value=times(vector,1);
        if(mode!==2&&mode!==5){
            value=torque?applyBasis(inverseTensor(n),value):times(value,round(1/round(body.mass)));
        }
        if(!body.forces)body.forces=[];
        body.forces[i]=body.forces[i]?sum(body.forces[i],value):value;
    }
    function accumulated(n,torque,step){
        const body=n.body,offset=+torque;
        if(!body.forces)return v();
        const inertia=torque?tensor(n):null;
        function read(index){
            const x=body.forces[index+offset];
            return !x?v():inertia?applyBasis(inertia,x):times(x,body.mass);
        }
        return sum(read(6),times(read(4),round(1/round(step))));
    }
    function mass(n,lock=false){
        if(simulating||prepared||unpublished||!S.active(n))return;
        synchronize();
        const item=actors.get(n),body=n.body;
        if(!item||!body)return;
        const staged=S.doc.physicsVersion>=67&&!body.kinematic;
        send(staged?[16,item.id,1]:[16,item.id]);
        if(!body.customCom)body.com=vecAt(reply,0);
        if(!body.customInertia)body.inertia=vecAt(reply,3);
        if(!body.customInertia||staged)body.inertiaRotation=rotAt(reply,6);
        if(staged)rebuildFrame(n,rotAt(reply,10),lock);
    }
    function ignore(a,b,value){
        send([15,idFor(a),idFor(b),+value]);
    }
    function close() {
        stream?.expire();stream=null;
        links?.close();api.wheels?.close();
        send([99]);pending.clear();dynamic.clear();available.length=0;nextMesh=1;modelIds.clear();faceIds.clear();actors.clear();index.clear();shapes.clear();byId.clear();pairs.clear();
        started=prepared=unpublished=pendingRelease=false;
    }
    return {links,mesh,releaseResults,generate:send,delta:()=>lastDelta,penetration,closest,sweep,raycast,character,overlap,step,force,accumulated,relative,orientation,settings,ignore,mass,retire,prune,close};
}
