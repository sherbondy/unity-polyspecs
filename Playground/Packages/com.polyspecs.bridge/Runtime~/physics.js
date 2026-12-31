// Bounded tabletop physics. Broad-phase bounds can be computed in the NDK.
// Contact generation and gameplay callbacks use the same code on both paths.
function polyPhysics(M,S) {
    const {v,v2,v3,q,add,sub,scale,len,dot,unit,product,euler,clamp,deg}=M;
    const G=polyGeometry(M,S);
    const material=raw=>({$type:'PhysicsMaterial2D',name:'',friction:.4,bounciness:0,frictionCombine:1,bounceCombine:4,...raw});
    const surfaceMaterial=raw=>({$type:'PhysicsMaterial',name:'',dynamicFriction:.6,staticFriction:.6,bounciness:0,frictionCombine:0,bounceCombine:0,...raw});
    const defaultMaterial=material();
    function coefficients(shape,body){
        const item=shape.material2D&&!shape.material2D.$dead?shape.material2D:body?.material2D;
        if(item&&!item.$dead)return item;
        return shape.material2D!==undefined||body?.material2D!==undefined?defaultMaterial:null;
    }
    function combineMaterial(a,b,x,y){
        switch(Math.max(x,y)){
            case 0:return (a+b)*.5;
            case 1:return Math.sqrt(a*b);
            case 2:return a*b;
            case 3:return Math.min(a,b);
            default:return Math.max(a,b);
        }
    }
    let previous=Object.create(null),boundsBuffer,outputBuffer;
    function owner(n,d2){
        for(let p=n;p;p=S.map[p.parent])if(p.body&&!!p.body.d2===d2)return p;
        return null;
    }
    // A Transform is the presentation pose. Physics has its own published
    // pose until the next synchronization point. Body setters edit that
    // second pose immediately, while MovePosition/Rotation queue a target.
    const snapshots=[new WeakMap(),new WeakMap()];
    const uses=two=>two?!!S.doc.world2D:!!S.doc.world3D||S.doc.sync3D!=null;
    const auto=two=>two?simulation.autoSyncTransforms:spatialSettings.autoSyncTransforms;
    function capture(n,two,force=false){
        const entries=snapshots[+two],world=two?S.world(n):S.physicsWorld(n);
        let item=entries.get(n);
        if(!item||item.body!==n.body){
            item={transform:world,pose:world,body:n.body};
            entries.set(n,item);
        }else if(force||world!==item.transform){
            // Incoming Transform changes are teleports in the simulation.
            // They supersede motion which has not reached a physics step.
            if(!force&&n.body&&!!n.body.d2===two){
                if(two){
                    const p=item.transform.p,q=item.transform.q;
                    const moved=p.x!==world.p.x||p.y!==world.p.y;
                    const turned=Math.abs(q.z*world.q.w-q.w*world.q.z)>1e-10;
                    if(moved)n.body.moveTo=null;
                    if(turned)n.body.turnTo=null;
                    if(item.pose!==item.transform&&(!moved||!turned)){
                        // A change on a single Transform channel must not
                        // overwrite a staged Rigidbody pose on the other.
                        item.pose={...world,p:moved?world.p:v(item.pose.p.x,item.pose.p.y,world.p.z),
                            q:turned?world.q:item.pose.q};
                        item.transform=world;
                        return item;
                    }
                }else n.body.motionPosition=n.body.motionRotation=null;
            }
            item.pose=item.transform=world;
        }
        return item;
    }
    function record(n,two){
        const current=snapshots[+two].get(n);
        return !current||current.body!==n.body||auto(two)?capture(n,two):current;
    }
    function pose(n,two=!!n.body?.d2,body=null){
        if(!uses(two)||n.character)return two?S.world(n):S.physicsWorld(n);
        const item=record(n,two);
        if(!body||body===n)return item.pose;
        const parent=record(body,two);
        if(parent.pose===parent.transform)return item.pose;
        if(item.at===parent.pose&&item.from===item.pose)return item.placed;
        const rotation=product(parent.pose.q,M.inv(parent.transform.q));
        item.at=parent.pose;item.from=item.pose;
        return item.placed={p:add(parent.pose.p,M.rotate(rotation,sub(item.pose.p,parent.transform.p))),
            q:product(rotation,item.pose.q),s:item.pose.s,shear:item.pose.shear};
    }
    function assign(n,key,value,canonical=false){
        const two=!!n.body.d2;
        if(!uses(two))return key==='p'?S.move(n,value):S.turn(n,value);
        const item=record(n,two);
        // Direct Rigidbody2D setters supersede the pending target on that
        // channel. Writing a position leaves the rotation target intact.
        if(two){
            if(key==='p')n.body.moveTo=null;
            else n.body.turnTo=null;
        }
        item.pose={...item.pose,[key]:canonical?value:key==='p'?M.copy(value):M.qnorm(value)};
        if(S.spatialRead)moved(n);
    }
    // Position constraints refer to the centre of mass of the published
    // Transform. Direct body setters write the simulation pose first, so
    // preserve that distinction until a publish or automatic mass refresh.
    function anchor(n){
        const b=n.body,mask=b.constraints&14;
        if(!mask||b.d2||b.kinematic||!(S.doc.physicsVersion>=67)||!uses(false))return;
        const item=record(n,false),from=item.transform,to=item.pose;
        if(from===to)return;
        const center=b.com||v(),start=add(from.p,M.rotate(from.q,center)),arm=M.rotate(to.q,center);
        const p=v(mask&2?start.x-arm.x:to.p.x,mask&4?start.y-arm.y:to.p.y,mask&8?start.z-arm.z:to.p.z);
        item.pose={...to,p};
    }
    function publish(n){
        const two=!!n.body.d2;
        if(!uses(two))return;
        if(!two)anchor(n);
        const item=record(n,two),current=item.pose;
        S.move(n,current.p);S.turn(n,current.q);capture(n,two,true);
        for(const child of S.physical)if(child!==n&&owner(child,two)===n)capture(child,two,true);
    }
    function sync(two,step=false,key){
        if(!uses(two))return;
        const publishNow=[];
        S.readSpace(()=>{
            for(const n of S.physical){
                if(!S.active(n)||n.character||key!==undefined&&domain(n,two)!==key)continue;
                if(n.body&&!!n.body.d2===two){
                    const item=capture(n,two);
                    if(step&&item.pose!==item.transform)publishNow.push(n);
                }else if(n.shapes?.some(c=>!!c.d2===two))capture(n,two);
            }
        });
        for(const n of publishNow)publish(n);
    }
    function remember(two,key=0,bodies=null){
        if(!uses(two))return;
        S.readSpace(()=>{
            for(const n of S.physical)if(!n.character&&domain(n,two)===key&&S.active(n)&&
                (n.body&&!!n.body.d2===two||n.shapes?.some(c=>!!c.d2===two))){
                const latest=capture(n,two,true);
                // Publish the same immutable transform snapshot to the
                // solver and API. A later script edit still invalidates it.
                if(two&&bodies&&n.body?.d2&&n.body.bodyType!==2){
                    const entry=bodies.get(n);
                    if(entry)entry.pose=latest.transform;
                }
            }
        });
    }
    // Unity copies solver defaults when the body becomes live. Later edits
    // to Physics.* apply to newly created actors, including pooled prefabs
    // that have not yet been enabled. A body can override any one limit.
    const actorDefaults=['iterations','velocityIterations','depenetration','maxAngularVelocity','sleepThreshold'];
    function prime(group){
        for(const n of group){
            const b=n.body;
            if(!b||b.d2||n.articulation||!S.active(n))continue;
            for(const k of actorDefaults)if(b[k]==null)b[k]=spatialSettings[k];
        }
        if(!uses(true)&&!uses(false))return;
        S.readSpace(()=>{
            for(const n of group)if(S.physical.has(n)&&S.active(n)&&!n.character){
                for(const two of [false,true])if(uses(two)&&
                    (n.body&&!!n.body.d2===two||n.shapes?.some(c=>!!c.d2===two)))capture(n,two,true);
            }
        });
    }
    // Physics callbacks may edit size axes in place, replace polygon paths
    // or reparent a collider to a different body. Reuse only exact matches.
    // A WeakMap also keeps cache records out of prefab copies and live diffs.
    const shapes=new WeakMap();
    function shape(n,c) {
        const body=owner(n,!!c.d2),w=pose(n,!!c.d2,body),p=shapes.get(c),s=c.size,o=c.center;
        if(p&&p.w===w&&p.b.n===n&&p.b.owner===body&&p.paths===c.paths&&p.pieces===c.pieces&&
            p.surface===c.surface&&p.cooked===c.cooked&&p.empty===c.empty&&
            p.edge===c.edge&&p.cap===c.capsule&&p.ball===c.sphere&&p.sx===s.x&&p.sy===s.y&&
            p.sz===s.z&&p.x===o.x&&p.y===o.y&&p.z===o.z)return p.b;
        const b=G.build(w,c,c.tileChanges&&body?pose(body,true).q:null);
        b.n=n;b.owner=body;
        shapes.set(c,{w,b,surface:c.surface,cooked:c.cooked,empty:c.empty,paths:c.paths,pieces:c.pieces,edge:c.edge,cap:c.capsule,ball:c.sphere,
            sx:s.x,sy:s.y,sz:s.z,x:o.x,y:o.y,z:o.z});
        return b;
    }
    function all(two,mask=-1,key=queryKey,reuse=null,retainMassShapes=false){
        return S.readSpace(()=>{
            const out=[];
            for(const n of S.physical)if(n.shapes&&(mask&(1<<n.layer))&&S.active(n))
                for(const c of n.shapes)if(c.enabled&&!c.merged&&!c.empty&&(two===undefined||!!c.d2===two)&&domain(n,!!c.d2)===key){
                    if(c.kind==='TerrainCollider'&&c.data?.trees&&S.terrain?.foliage)
                        S.terrain.foliage.colliders(n,c,out,G.build,owner(n,false));
                    const b=reuse&&reuse(n,c)||shape(n,c);
                    if(b.empty)continue;
                    if(b.d2){
                        const m=coefficients(c,b.owner?.body);
                        if(m){
                            c.bounce=m.bounciness;c.friction=m.friction;
                            c.frictionCombine=m.frictionCombine;c.bounceCombine=m.bounceCombine;
                        }
                    }
                    if(!b.owner||b.owner.body.simulated!==false&&(retainMassShapes||b.owner.body.detect!==false))out.push(b);
                }
            return out;
        });
    }
    function destroy(c){
        const n=c.$node;
        if(!n||n.dead||c.$dead||c.$dying)return;
        if(c.shape){
            const fixture=c.shape;
            if(!n.shapes?.includes(fixture))return;
            const attached=owner(n,!!fixture.d2);
            if(attached)attached.body.massDirty=true;
            c.$enabled=fixture.enabled=false;
            c.$dying=true;
            clearQueries();
            dropPairs(fixture);
            // Exit events can destroy another collider, the GameObject, or
            // this same component. Recheck membership after the callbacks.
            if(fixture.d2)detach2D(fixture);
            const i=n.shapes.indexOf(fixture);
            if(i>=0)n.shapes.splice(i,1);
            if(n.character===c)n.character=null;
            if(!n.dead){
                if(fixture.d2)S.composites?.remove(fixture);
                if(fixture.data?.$type==='TerrainData')S.terrain.release(fixture);
                if(fixture.cooked)S.cooking.release(fixture);
            }
            c.$dying=false;
        }else if(c.$type==='Rigidbody2D'){
            if(n.joints2D?.some(j=>!j.$dead)||n.effectors2D?.some(f=>f.$type==='ConstantForce2D'&&!f.$dead))return;
            detach2D(null,n,true);
            smooth.delete(n);
            delete n.components.Rigidbody2D;
            n.body=null;track(n);
        }else if(c.$type==='ArticulationBody'){
            articulations.remove(c);
        }else if(c.$type==='Rigidbody'){
            if(n.components.ConstantForce||n.joints3D?.some(j=>!j.$dead))return;
            smooth.delete(n);
            delete n.components.Rigidbody;
            n.body=null;track(n);
        }else return;
        c.$dead=true;
        clearQueries();
        if(!n.body&&!n.shapes?.length)S.physical.delete(n);
    }
    function attached(c){return owner(c.$node,!!c.shape.d2)}
    function attached2D(n,findTriggers=true){
        const hits=[];
        for(const node of S.physical)if(node.shapes&&S.active(node)&&owner(node,true)===n)
            for(const sh of node.shapes)if(sh.d2&&sh.enabled&&!sh.merged&&(findTriggers||!sh.trigger))hits.push(sh.component);
        if(hits.length>1)hits.sort((a,b)=>(a.shape.attachment??Infinity)-(b.shape.attachment??Infinity));
        return hits;
    }
    const mobile=b=>b.source.kind==='CharacterController'||b.owner&&!(b.d2&&b.owner.body.bodyType===2);
    function invMass(n){return n&&!n.body.kinematic?1/Math.max(.0001,n.body.mass):0}
    function velocity(n){return n?n.body.velocity:v()}
    let reusable=null,reusable2D=null;
    function notify(a,b,phase,normal,relative,point,contacts,enabled=true,sensor=a.source.trigger||b.source.trigger,motion=null,flip=false) {
        if(a.d2&&(!captured(a,b)||!((a.source.callbacks??-1)&(1<<b.n.layer))))return;
        const two=a.d2?'2D':'';
        const c=b.source.component;
        const targets=a.owner&&a.owner!==a.n?[a.n,a.owner]:[a.n];
        const target=b.owner||b.n;
        if(sensor){
            if(!a.d2&&phase==='Stay'&&!spatialSettings.generateOnTriggerStayEvents)return;
            for(const n of targets)S.hook(n,'OnTrigger'+phase+two,[c],true);
        }else{
            if(!a.d2&&!spatialSettings.invokeCollisionCallbacks)return;
            // The two worlds have independent reuse switches and payload types.
            const buffer=a.d2?(simulation.reuseCollisionCallbacks?(reusable2D||(reusable2D={})):{}):
                spatialSettings.reuseCollisionCallbacks?(reusable||(reusable={})):{};
            const payload=Object.assign(buffer,{
                $type:'Collision'+two,contacts:undefined,impulse:undefined,
                gameObject:S.component(target,'GameObject'),transform:S.component(target,'Transform'),collider:c,
                articulationBody:S.component(b.owner,'ArticulationBody'),thisArticulationBody:S.component(a.owner,'ArticulationBody'),
                rigidbody:S.component(b.owner,'Rigidbody'+two),relativeVelocity:M.single(a.d2?v2(relative.x,relative.y):relative),
                contactCount:phase==='Exit'?0:1,normal:M.single(a.d2?v2(normal.x,normal.y):normal),point:M.single(a.d2?v2(point.x,point.y):point)
            });
            if(a.d2){
                const other={otherCollider:a.source.component,otherRigidbody:S.component(a.owner,'Rigidbody2D'),enabled:+enabled};
                Object.assign(payload,other);
                if(contacts){
                    payload.contactCount=contacts.length;
                    payload.contacts=contacts.map(hit=>({...other,collider:c,rigidbody:payload.rigidbody,normal:payload.normal,relativeVelocity:payload.relativeVelocity,...hit}));
                }
            }
            if(!a.d2){
                const self=a.owner||a.n;
                payload.thisGameObject=S.component(self,'GameObject');
                payload.thisTransform=S.component(self,'Transform');
                payload.thisCollider=a.source.component;
                payload.thisRigidbody=S.component(a.owner,'Rigidbody');
                payload.thisBody=payload.thisRigidbody||payload.thisArticulationBody;
                payload.body=payload.rigidbody||payload.articulationBody;
                if(S.doc.contactEvents?.motion){
                    const i=flip?2:0,j=2-i;
                    payload.thisLinearVelocity=motion?.[i]||v();
                    payload.thisAngularVelocity=motion?.[i+1]||v();
                    payload.linearVelocity=motion?.[j]||v();
                    payload.angularVelocity=motion?.[j+1]||v();
                }
            }
            if(!a.d2&&contacts){
                payload.contactCount=contacts.length;
                payload.contacts=contacts.map(p=>({...p,thisCollider:a.source.component,otherCollider:c}));
                payload.impulse=contacts.reduce((sum,p)=>add(sum,p.impulse),v());
            }
            for(const n of targets)S.hook(n,'OnCollision'+phase+two,[payload],true);
        }
    }
    // A 16-bit index is unsigned. Multiplication preserves the complete
    // pair in JS even when the first index would set a signed high bit.
    function candidates(boxes,visit){
        const size=boxes.length;
        if(size<2||!boxes.some(mobile))return;
        if(S.native?.pairs&&size<=65536) {
            if(!boundsBuffer||boundsBuffer.length!==size*7){
                boundsBuffer=new Float32Array(size*7);
                outputBuffer=new Uint16Array(Math.min(size*(size-1),65536));
            }
            for(let i=0;i<size;i++){
                const b=boxes[i],k=i*7;
                boundsBuffer[k]=b.min.x;boundsBuffer[k+1]=b.min.y;boundsBuffer[k+2]=b.min.z;
                boundsBuffer[k+3]=b.max.x;boundsBuffer[k+4]=b.max.y;boundsBuffer[k+5]=b.max.z;boundsBuffer[k+6]=mobile(b)?1:0;
            }
            const count=S.native.pairs(boundsBuffer.buffer,outputBuffer.buffer);
            if(Number.isInteger(count)&&count>=0&&count*2<=outputBuffer.length) {
                const pairs=[];
                for(let i=0;i<count;i++)pairs.push(outputBuffer[i*2]*65536+outputBuffer[i*2+1]);
                pairs.sort((a,b)=>a-b);
                for(const pair of pairs)visit(boxes[Math.floor(pair/65536)],boxes[pair%65536]);
                return;
            }
        }
        // Browser playback and native buffer overflow share a streaming
        // fallback. Bound storage by the number of shapes even when every
        // shape overlaps. Visit in (i,j) order to match native notifications.
        const moving=boxes.map(b=>!!mobile(b));
        const intersects=(a,b)=>a.min.x<=b.max.x&&b.min.x<=a.max.x&&a.min.y<=b.max.y&&b.min.y<=a.max.y&&a.min.z<=b.max.z&&b.min.z<=a.max.z;
        const active=[];
        for(let i=0;i<size;i++)if(moving[i])active.push(i);
        if(size<256||active.length<16){
            let next=0;
            for(let i=0;i<size;i++){
                if(moving[i]){
                    next++;
                    for(let j=i+1;j<size;j++)if(intersects(boxes[i],boxes[j]))visit(boxes[i],boxes[j]);
                }else for(let k=next;k<active.length;k++){
                    const j=active[k];
                    if(intersects(boxes[i],boxes[j]))visit(boxes[i],boxes[j]);
                }
            }
            return;
        }
        // Split by the longest axis. Each subtree stores the last eligible
        // index, so a query skips both static pairs and previously seen rows.
        function tree(ids){
            const lo=v(Infinity,Infinity,Infinity),hi=v(-Infinity,-Infinity,-Infinity);
            let last=-1,lastMoving=-1;
            for(const j of ids){
                const b=boxes[j];
                lo.x=Math.min(lo.x,b.min.x);lo.y=Math.min(lo.y,b.min.y);lo.z=Math.min(lo.z,b.min.z);
                hi.x=Math.max(hi.x,b.max.x);hi.y=Math.max(hi.y,b.max.y);hi.z=Math.max(hi.z,b.max.z);
                last=Math.max(last,j);
                if(moving[j])lastMoving=Math.max(lastMoving,j);
            }
            const root={min:lo,max:hi,last,lastMoving};
            if(ids.length<=12)root.ids=ids;
            else{
                const x=hi.x-lo.x,y=hi.y-lo.y,z=hi.z-lo.z,key=x>=y&&x>=z?'x':y>=z?'y':'z';
                const center=i=>boxes[i].min[key]+boxes[i].max[key];
                ids.sort((a,b)=>center(a)-center(b)||a-b);
                const mid=ids.length>>1;
                root.left=tree(ids.slice(0,mid));root.right=tree(ids.slice(mid));
            }
            return root;
        }
        const root=tree(boxes.map((b,i)=>i)),hits=[];
        function row(i,node){
            if((moving[i]?node.last:node.lastMoving)<=i||!intersects(boxes[i],node))return;
            if(node.ids){
                for(const j of node.ids)if(j>i&&(moving[i]||moving[j])&&intersects(boxes[i],boxes[j]))hits.push(j);
            }else{row(i,node.left);row(i,node.right)}
        }
        for(let i=0;i<size;i++){
            hits.length=0;row(i,root);hits.sort((a,b)=>a-b);
            for(const j of hits)visit(boxes[i],boxes[j]);
        }
    }
    function moments(b){
        const a=b.inertia||v(1,1,1);
        // With both mass properties authored Unity leaves the effective
        // tensor intact. The spin constraint still applies after integration.
        const mask=S.doc.physicsVersion>=67&&b.customCom&&b.customInertia?0:b.constraints;
        return v(mask&16?0:a.x,mask&32?0:a.y,mask&64?0:a.z);
    }
    // Rotate into principal axes before applying inertia, inverse inertia,
    // or projecting velocities. Linear constraints stay in world space.
    function angular(n,vector,power=0,orientation=null){
        const b=n.body,mask=b.constraints;
        if(!power&&!(mask&112))return vector;
        if((mask&112)===112)return v();
        const r=product(orientation||pose(n,false).q,b.inertiaRotation||q());
        const p=M.rotate(M.inv(r),vector);
        if(!power){
            if(mask&16)p.x=0;
            if(mask&32)p.y=0;
            if(mask&64)p.z=0;
        }else{
            const a=moments(b);
            const apply=(x,i)=>power<0?(i?x/i:0):x*i;
            p.x=apply(p.x,a.x);p.y=apply(p.y,a.y);p.z=apply(p.z,a.z);
        }
        return M.rotate(r,p);
    }
    function constrain(n,b) {
        const mask=b.constraints;
        if(mask&(b.d2?1:2))b.velocity.x=0;
        if(mask&(b.d2?2:4))b.velocity.y=0;
        if(b.d2||mask&8)b.velocity.z=0;
        if(b.d2){b.angular.x=b.angular.y=0;if(mask&4)b.angular.z=0}
        else if(mask&112)b.angular=angular(n,b.angular);
    }

    function allowed(a,b){
        if(a.n===b.n||a.d2!==b.d2||domain(a.n,!!a.d2)!==domain(b.n,!!b.d2)||a.source.detectCollisions===false||b.source.detectCollisions===false)return false;
        if(a.owner===b.owner&&(a.owner||!a.source.trigger&&!b.source.trigger))return false;
        return layerPair(a,b);
    }
    function layerPair(a,b){
        const matrix=a.d2?layers2D:S.doc.matrix;
        const base=!matrix||!!(matrix[a.n.layer]&(1<<b.n.layer));
        if(ignores(a.source,b.source))return false;
        function filter(x,y){
            const bit=1<<y.n.layer,c=x.source,r=x.owner?.body;
            return ((c.exclude|r?.exclude)&bit)?-1:((c.include|r?.include)&bit)?1:0;
        }
        const left=filter(a,b),right=filter(b,a);
        if(!left&&!right)return base;
        if(!left||!right||left===right)return (left||right)>0;
        return (a.source.priority||0)>(b.source.priority||0)?left>0:
            (a.source.priority||0)<(b.source.priority||0)&&right>0;
    }
    function integrate(dt,dimension) {
        for(const n of S.physical){
            const b=n.body;
            if(!b||b.kinematic||b.simulated===false||!S.active(n)||domain(n,!!b.d2)||!b.d2&&b.sleeping||
                planar&&b.d2||world3D&&!b.d2||dimension!==undefined&&!!b.d2!==dimension)continue;
            const w=S.world(n);
            if(b.d2){
                if(b.totalForce)b.velocity=add(b.velocity,scale(b.totalForce,dt/b.mass));
                if(b.totalTorque&&b.inertia)b.angular.z+=b.totalTorque*dt/b.inertia;
            }
            b.velocity=scale(add(b.velocity,scale(b.d2?S.gravity2:S.gravity,dt*b.gravity)),Math.max(0,1-b.drag*dt));
            b.angular=scale(b.angular,Math.max(0,1-b.angularDrag*dt));
            const maxAngular=b.d2?Math.PI/(2*dt):b.maxAngularVelocity??spatialSettings.maxAngularVelocity;
            if(!b.d2&&b.maxLinearVelocity!==undefined){
                const speed=len(b.velocity);
                if(speed>b.maxLinearVelocity)b.velocity=scale(b.velocity,b.maxLinearVelocity/speed);
            }
            const angularSpeed=len(b.angular);
            if(angularSpeed>maxAngular)b.angular=scale(b.angular,maxAngular/angularSpeed);
            constrain(n,b);
            S.move(n,M.single(add(w.p,M.single(scale(b.velocity,dt)))));
            if(len(b.angular)>1e-7){
                // Box2D integrates a planar angle. In 3D use the angular
                // velocity axis directly, never three sequential Euler turns.
                S.turn(n,M.qnorm(product(M.axisAngle(len(b.angular)*dt*deg,b.angular),w.q)));
            }
        }
    }
    function respond(n,normal,distance,impulse){
        const b=n.body;
        const change=scale(normal,distance);
        if(b.constraints&(b.d2?1:2))change.x=0;
        if(b.constraints&(b.d2?2:4))change.y=0;
        if(b.d2||b.constraints&8)change.z=0;
        S.move(n,add(S.world(n).p,change));
        b.velocity=add(b.velocity,scale(normal,impulse));
        constrain(n,b);
    }
    function solve(current,boxes,triggers) {
        candidates(boxes,(a,b)=>{
            if(!!(a.source.trigger||b.source.trigger)!==triggers)return;
            if(planar&&a.d2&&!triggers&&!a.owner?.body.fullKinematic&&!b.owner?.body.fullKinematic)return;
            if(!allowed(a,b)||!S.active(a.n)||!S.active(b.n))return;
            const hit=G.contact(a,b,0,true);
            if(!hit)return;
            const ia=invMass(a.owner),ib=invMass(b.owner),sum=ia+ib;
            const normal=M.single(hit.normal),rel=sub(velocity(a.owner),velocity(b.owner));
            if(!a.source.trigger&&!b.source.trigger&&sum>0){
                const speed=dot(rel,normal);
                const impulse=-(1+Math.max(a.source.bounce||0,b.source.bounce||0))*Math.min(0,speed)/sum;
                if(ia)respond(a.owner,normal,hit.penetration*ia/sum,impulse*ia);
                if(ib)respond(b.owner,normal,-hit.penetration*ib/sum,-impulse*ib);
            }
            const incoming=scale(rel,-1);
            const key=a.n.instance+'_'+a.source.index+'_'+b.n.instance+'_'+b.source.index;
            if(current[key])return;
            current[key]={a,b,normal,point:hit.point,relative:incoming};
            const phase=previous[key]?'Stay':'Enter';
            const opposite=scale(normal,-1),outgoing=scale(incoming,-1);
            notify(a,b,phase,normal,incoming,hit.point);notify(b,a,phase,opposite,outgoing,hit.point);
            // Unity's 3D trigger callbacks include Stay in the entry step.
            // Contacts and Trigger2D start Stay on the following step.
            if(triggers&&!a.d2&&phase==='Enter'&&!a.n.dead&&!b.n.dead){
                notify(a,b,'Stay',normal,incoming,hit.point);notify(b,a,'Stay',opposite,outgoing,hit.point);
            }
        });
    }
    const ignored=new WeakMap();
    const layers2D=S.doc.matrix2D?.slice()||Array(32).fill(-1);
    function ignores(a,b){
        return !!a&&!!b&&ignored.get(a)?.get(b)===(b.filterGeneration||0);
    }
    function retireActor(b){
        if(b.d2){
            b.velocity=v();b.angular=v();b.asleep=false;
            b.totalForce=b.moveTo=b.turnTo=null;b.totalTorque=0;
        }else{
            b.motionPosition=b.motionRotation=b.forces=null;
            b.maxLinearVelocity=undefined;
        }
    }
    function dropPairs(c){
        const peers=ignored.get(c);
        if(!peers)return;
        for(const other of peers.keys()){
            const reverse=ignored.get(other);
            reverse?.delete(c);
            if(!reverse?.size)ignored.delete(other);
        }
        ignored.delete(c);
        refilter();
    }
    function detach2D(shape,owner=null,silent=false){
        // Removal changes all contact queries now, even when the exit
        // callback has to wait for the current dispatch to finish.
        if(planar)for(const local of planarWorlds.values())
            local.world.detach(shape,owner,!silent&&simulation.callbacksOnDisable);
    }
    function disableShape(c){
        if(!c.enabled)return;
        c.enabled=c.component.$enabled=false;
        const node=owner(c.component.$node,true);
        if(node)node.body.massDirty=true;
        clearQueries();
        detach2D(c);
        if(c.merged||c.bodyPaths)S.composites?.changed(c);
    }
    function deactivate2D(n){
        // Unity keeps IgnoreCollision across simulated and enabled changes,
        // but drops a GameObject's pair exceptions on deactivation.
        if(n.shapes)for(const c of n.shapes)if(c.d2){
            dropPairs(c);
            detach2D(c);
            c.filterGeneration=(c.filterGeneration||0)+1;
        }
    }
    function refilter(){for(const local of planarWorlds.values())local.world?.refilter()}
    function ignore(a,b,off=true) {
        if(!a||!b||a===b||a.d2!==b.d2||ignores(a,b)===!!off)return;
        if(a.d2&&off&&(!S.active(a.component.$node)||!S.active(b.component.$node)))return;
        for(const [x,y] of [[a,b],[b,a]]){
            // Native 2D worlds enumerate active pair exceptions when a
            // filter changes. Both sides drop references on destruction
            // or GameObject deactivation. 3D ignores stay weak.
            if(!ignored.has(x))ignored.set(x,x.d2?new Map():new WeakMap());
            const peers=ignored.get(x);
            if(off)peers.set(y,y.filterGeneration||0);
            else if(peers.delete(y)&&x.d2&&!peers.size)ignored.delete(x);
        }
        if(a.d2)refilter();
        else if(world3D)spatial(a.component?.$node)?.ignore(a,b,!!off);
    }
    const validLayer=x=>Number.isInteger(x)&&x>=0&&x<32;
    function checkLayer2D(index,number){
        if(validLayer(index))return;
        const reason='layer'+number+' is out of range. Layer numbers must be in the range 0 to 31.';
        throw Object.assign(S.exception(reason,'System.ArgumentOutOfRangeException'),{paramName:reason});
    }
    function layer(a,b,off,two=false){
        if(two){checkLayer2D(a,1);checkLayer2D(b,2)}
        else if(!validLayer(a)||!validLayer(b))return false;
        const matrix=two?layers2D:(S.doc.matrix||(S.doc.matrix=Array(32).fill(-1)));
        if(off===undefined)return !(matrix[a]&(1<<b));
        if(!!off===!(matrix[a]&(1<<b)))return;
        for(const [x,y] of [[a,b],[b,a]])matrix[x]=off?matrix[x]&~(1<<y):matrix[x]|(1<<y);
        if(two)refilter();
    }
    function layerMask(index,mask){
        checkLayer2D(index,1);
        if(mask===undefined)return layers2D[index];
        // Publish the whole symmetric row before asking any existing
        // contact graph to re-evaluate pair membership.
        const delta=layers2D[index]^mask;
        if(!delta)return;
        layers2D[index]=mask|0;
        for(let i=0;i<32;i++)if(i!==index&&(delta&(1<<i)))
            layers2D[i]=mask&(1<<i)?layers2D[i]|(1<<index):layers2D[i]&~(1<<index);
        refilter();
    }
    function contactMask(c){
        const body=attached(c)?.body,raw=c.shape;
        return (layers2D[c.$node.layer]|raw.include|body?.include)&~(raw.exclude|body?.exclude);
    }
    const captured=(a,b)=>!!((a.source.capture??-1)&(1<<b.n.layer))&&!!((b.source.capture??-1)&(1<<a.n.layer));
    function canContact(x,y){
        const live=c=>c?.shape?.enabled&&!c.$dead&&!c.shape.merged&&!c.shape.empty&&S.active(c.$node);
        if(!live(x)||!live(y))return false;
        const a=shape(x.$node,x.shape),b=shape(y.$node,y.shape);
        if(!allowed(a,b)||a.owner?.body.simulated===false||b.owner?.body.simulated===false)return false;
        const type=c=>c.owner?c.owner.body.bodyType??+!!c.owner.body.kinematic:2;
        const ka=type(a),kb=type(b);
        if(ka&&kb&&(ka===2&&kb===2||!a.source.trigger&&!b.source.trigger&&
            !a.owner?.body.fullKinematic&&!b.owner?.body.fullKinematic))return false;
        const blocked=(u,w)=>u.owner?.joints2D?.some(c=>c.$enabled&&!c.$dead&&!c.$joint.enableCollision&&
            w.owner&&c.$joint.connectedBody?.$node===w.owner);
        return !blocked(a,b)&&!blocked(b,a);
    }
    const spatialSettings={generateOnTriggerStayEvents:true,invokeCollisionCallbacks:true,reuseCollisionCallbacks:true,flags:0,contactOffset:.01,iterations:6,velocityIterations:1,sleepThreshold:.005,
        simulationMode:0,maxAngularVelocity:7,depenetration:10,bounceThreshold:2,autoSyncTransforms:!!S.doc.sync3D,...S.doc.world3D};
    const wheels=S.doc.wheels?polyWheels(M,S):null;
    const joints3D=S.doc.joints3D?polyJoints3D(M,S):null;
    const articulations=S.doc.articulations?polyArticulations(M,S):null;
    // Spatial and planar worlds are independently selected. Scene handles
    // are monotonic, and key zero means the common automatic simulation.
    const spatialWorlds=new Map(),planarWorlds=new Map();
    let queryKey=0;
    function domain(n,two){
        if(!S.scenePhysics||!S.scenes||!n)return 0;
        const scene=S.scenes.of(n);
        return (two?scene.local2D:scene.local3D)?.domain||0;
    }
    function query(key,fn){
        const before=queryKey;
        queryKey=key;
        try{return fn()}finally{queryKey=before}
    }
    function scope(key){
        return {owns:(n,two)=>domain(n,two)===key,
            all:(two,mask,reuse,retainMassShapes)=>all(two,mask,key,reuse,retainMassShapes),remember:(two,bodies)=>{
                remember(two,key,bodies);
                // Keep the published body pose as the interpolation endpoint.
                // A contact callback can teleport this body or its parent
                // before the solver returns. sample() rejects that stale pose.
                for(const [n,state] of smooth)if(state.before&&!n.dead&&n.body&&
                    !!n.body.d2===two&&domain(n,two)===key)state.after=S.world(n);
            }};
    }
    function spatialSolver(key){
        if(!S.doc.world3D||!S.native?.openPhysics3D)return null;
        let world=spatialWorlds.get(key);
        if(!world){
            world=polyWorld3D(M,S,{...scope(key),key,owner,allowed,notify,assign,pose,
                settings:spatialSettings,articulations:articulations?.solver(),wheels:wheels?.solver(),joints3D:joints3D?.solver(),meshHit:G.surfaces?.meshHit});
            spatialWorlds.set(key,world);
        }
        return world;
    }
    const world3D=spatialSolver(0);
    const spatial=n=>world3D&&(S.scenePhysics?spatialSolver(n?domain(n,false):queryKey):world3D);
    function close(){
        clearQueries();
        for(const world of spatialWorlds.values())world.close();
        spatialWorlds.clear();planarWorlds.clear();
        S.core2D?.$close();
    }
    function releaseResults(key){
        spatialWorlds.get(key)?.releaseResults();
    }
    function release(key,dimensions=3){
        clearQueries();
        if(dimensions&2){
            spatialWorlds.get(key)?.close();
            spatialWorlds.delete(key);
        }
        if(dimensions&1)planarWorlds.delete(key);
    }
    function prune(){
        clearQueries();
        for(const world of spatialWorlds.values())world.prune();
    }
    function retire(model){
        clearQueries();
        for(const world of spatialWorlds.values())world.retire(model);
    }
    const simulation={simulationLayers:-1,simulationMode:0,velocityIterations:8,positionIterations:3,
        callbacksOnDisable:true,contactThreshold:0,reuseCollisionCallbacks:false,useSubStepping:false,useSubStepContacts:false,minSubStepFPS:30,maxSubStepCount:4,
        maxLinearCorrection:.2,maxAngularCorrection:8,defaultContactOffset:S.doc.skin2D??.01,
        bounceThreshold:1,baumgarteScale:.2,baumgarteTOIScale:.75,maxTranslation:100,maxRotation:360,
        timeToSleep:.5,linearSleepTolerance:.01,angularSleepTolerance:2,...S.doc.world2D,subStepCount:0,subStepLostTime:0};
    function planarSolver(key,steps){
        let local=planarWorlds.get(key);
        if(!local){
            const settings=key?{...simulation,subStepCount:0,subStepLostTime:0}:simulation;
            const world=S.doc.world2D?polyWorld2D(M,S,{...scope(key),owner,allowed,notify,candidates,layers2D,ignored,combineMaterial,polygons:G.polygons,simulation:settings},steps):null;
            local={world,settings};
            planarWorlds.set(key,local);
        }
        return local;
    }
    let planar=planarSolver(0).world;
    // A Single load with no surviving Physics2D participants starts with
    // an empty broad phase, contact graph and joint list. Reusing the last
    // level's islands until the next step changes simultaneous contacts.
    function replaceScene(){
        if(!planar||busy)return;
        for(const n of S.nodes)if(!n.dead&&!n.prefab&&
            (n.body?.d2||n.shapes?.some(c=>c.d2)||n.joints2D?.length||n.effectors2D?.length))return;
        // Instrumentation spans the whole run. Keep counter identity even
        // though no fixture, impulse or contact belongs to the new scene.
        planarWorlds.delete(0);
        simulation.subStepCount=simulation.subStepLostTime=0;
        planar=planarSolver(0,planar.steps).world;
    }
    function substeps(key){return planarSolver(key).settings}
    let busy=false;
    function simulate(dt,layers=simulation.simulationLayers,key=0){
        if(!planar||busy||dt<=0||!Number.isFinite(dt))return 0;
        const local=planarSolver(key),settings=local.settings;
        if(key){
            const {subStepCount,subStepLostTime}=settings;
            Object.assign(settings,simulation,{subStepCount,subStepLostTime});
        }
        busy=true;
        const meter=S.host?.meters;
        meter?.start('Planar');
        try{
            let count=1,elapsed=dt;
            if(simulation.useSubStepping&&simulation.simulationMode!==0){
                const rate=Math.max(1,simulation.minSubStepFPS);
                // Unity splits the accepted time evenly. Time beyond the
                // configured simulation budget is dropped for this call.
                elapsed=Math.min(dt,simulation.maxSubStepCount/rate);
                count=Math.max(1,Math.ceil(Math.fround(elapsed*rate)));
                if(count>512)throw S.exception('Reduce Physics2D substeps below 513 per simulation call');
            }
            settings.subStepCount=count;
            settings.subStepLostTime=Math.max(0,dt-elapsed);
            sync(true,true,key);
            local.world.step(elapsed,layers,settings);
        }finally{busy=false;meter?.end('Planar')}
        return 1;
    }
    // Physics and Rigidbody APIs always use the authoritative pose. After
    // PreUpdate the Transform API and renderer see the interpolated one.
    // A teleport or reparent invalidates the pair until the next step.
    const smooth=new Map();
    function track(n){
        if(!n.dead&&n.body?.interpolation)smooth.set(n,{});
        else smooth.delete(n);
    }
    function sample(interval,key=0){
        let remaining=interval;
        const updates=[];
        for(const [n,snapshot] of smooth){
            const b=n.body,end=snapshot.after,start=snapshot.before;
            if(!start||!end||!b||domain(n,!!b.d2)!==key||!S.active(n)||S.world(n)!==end||
                (!key&&(b.d2?simulation:spatialSettings).simulationMode!==0))continue;
            if(key)remaining=Math.max(0,S.time.time-snapshot.time);
            let position,rotation;
            if(b.interpolation===1){
                if(start===end)continue;
                const t=clamp(remaining/(key?snapshot.delta:S.time.fixedDeltaTime));
                position=add(start.p,scale(sub(end.p,start.p),t));
                rotation=M.slerp(start.q,end.q,t);
            }else if(b.interpolation===2){
                if(b.sleeping||b.sleep||remaining<=0)continue;
                const angular=b.angular,spin=len(angular);
                rotation=spin>1e-7?product(M.axisAngle(deg*spin*remaining,angular),end.q):end.q;
                position=add(end.p,scale(b.velocity,remaining));
                if(b.com&&spin>1e-7){
                    const offset=v3(b.com);
                    position=add(position,sub(M.rotate(end.q,offset),M.rotate(rotation,offset)));
                }
            }else continue;
            let depth=0;
            for(let p=S.map[n.parent];p;p=S.map[p.parent])depth++;
            updates.push({n,position,rotation,depth,p:n.p,q:n.q,cache:n.worldCache});
        }
        if(updates.length>1)updates.sort((a,b)=>a.depth-b.depth);
        return updates;
    }
    function interpolate(key,reset){prepare(0,key,reset)}
    function prepare(remaining,key=0,reset=false){
        for(const [n,snapshot] of smooth)if(domain(n,!!n.body?.d2)===key)snapshot.visual=null;
        if(reset)return;
        for(const {n,position,rotation} of sample(remaining,key)){
            const parent=S.map[n.parent],w=parent&&S.viewWorld(parent);
            const p=parent?S.viewProject(parent,position,true):position;
            const q=w?M.qnorm(S.relativeRotation(w.s,product(M.inv(w.q),rotation))):rotation;
            smooth.get(n).visual={p,q,s:n.s};
        }
    }
    function local(n){
        const snap=smooth.get(n);
        return snap?.visual&&snap.after===S.world(n)?snap.visual:n;
    }
    function present(remaining,render){
        if(!smooth.size)return render(S);
        const updates=sample(remaining);
        try{
            for(const u of updates){S.move(u.n,u.position);S.turn(u.n,u.rotation)}
            return render(S);
        }finally{
            for(const u of updates){u.n.p=u.p;u.n.q=u.q;u.n.worldCache=u.cache}
        }
    }
    function step(dt){
        for(const [n,snapshot] of smooth){
            if(domain(n,!!n.body?.d2))continue;
            // A direct Rigidbody2D pose assignment in FixedUpdate is a
            // teleport before this step. Interpolate from that staged
            // position. MovePosition and MoveRotation are still targets.
            snapshot.before=S.active(n)?(n.body.d2&&uses(true)?capture(n,true).pose:S.world(n)):null;
            snapshot.after=null;
        }
        fixedSimulation(dt);
        for(const [n,snapshot] of smooth)if(snapshot.before&&!snapshot.after&&!n.dead&&!domain(n,!!n.body?.d2))snapshot.after=S.world(n);
    }
    function fixedSimulation(dt){
        const current=Object.create(null);
        if(planar&&simulation.simulationMode===0)simulate(dt);
        if(world3D&&spatialSettings.simulationMode===0)simulate3D(dt);
        const external=!!world3D||spatialSettings.simulationMode!==0;
        if(external&&planar)return;
        compact(dt,external?true:planar?false:undefined,current);
    }
    let spatialPairs=Object.create(null),stepping3D=false;
    function simulate3D(dt,key=0,stages=7,options=3){
        if(stepping3D||!stages||((stages&2)&&(!Number.isFinite(dt)||dt<=0||dt>1)))return;
        stepping3D=true;
        const meter=S.host?.meters;
        meter?.start('Spatial');
        const saved=previous;
        try{
            if(world3D){
                const solver=key?spatialSolver(key):world3D;
                if(key&&(stages&1))for(const [n,snapshot] of smooth)if(!n.body?.d2&&domain(n,false)===key){
                    snapshot.before=S.active(n)?S.world(n):null;snapshot.after=null;snapshot.visual=null;
                }
                if(stages&1&&options&1)sync(false,true,key);
                solver.step(dt,stages,options);
                if(key&&(stages&4))for(const [n,snapshot] of smooth)if(!n.body?.d2&&domain(n,false)===key&&snapshot.before&&!n.dead){
                    if(!snapshot.after)snapshot.after=S.world(n);
                    snapshot.time=S.time.time;snapshot.delta=solver.delta();
                }
                return;
            }
            previous=spatialPairs;
            compact(dt,false,Object.create(null));
            spatialPairs=previous;
        }finally{previous=saved;stepping3D=false;meter?.end('Spatial')}
    }
    function compact(dt,dimension,current){
        if(dimension!==true)sync(false,true);
        let steps=1;
        // Conservative substeps for continuous bodies. This is not swept CCD.
        for(const n of S.physical)if(n.body&&!(planar&&n.body.d2)&&!(world3D&&!n.body.d2)&&n.body.continuous&&!n.body.kinematic&&S.active(n)){
            let size=Infinity;
            for(const c of n.shapes||[]){
                const h=shape(n,c).h;
                size=Math.min(size,h.x,h.y,...(c.d2?[]:[h.z]));
            }
            if(size>1e-6)steps=Math.max(steps,Math.min(8,Math.ceil(len(n.body.velocity)*dt/size)));
        }
        let sensors=false;
        for(const n of S.physical)if(n.shapes&&n.shapes.some(c=>!(planar&&c.d2)&&!(world3D&&!c.d2)&&c.trigger&&c.enabled)&&S.active(n)){sensors=true;break}
        for(let i=0;i<steps;i++){
            // Discrete trigger pairs are observed at the start of the physics
            // phase, after FixedUpdate has moved any kinematic transforms.
            // Deliver messages against the integrated poses, as in Unity.
            const before=sensors?all(dimension):null;
            integrate(dt/steps,dimension);
            if(dimension!==true)remember(false);
            if(before)solve(current,before,true);
            solve(current,all(dimension),false);
            if(dimension!==true)remember(false);
        }
        if(!planar&&dimension!==false)for(const n of S.physical)if(n.body?.d2&&!domain(n,true)){n.body.totalForce=null;n.body.totalTorque=0}
        separated(current);
        previous=current;
    }
    function separated(current){
        for(const key in previous)if(!current[key]){
            const {a,b,normal,point}=previous[key];
            if(a.n.dead||b.n.dead)continue;
            notify(a,b,'Exit',normal,v(),point);notify(b,a,'Exit',scale(normal,-1),v(),point);
        }
    }
    function matches(b,two,mask,trigger,low,high){
        if(b.d2!==two||!(mask&(1<<b.n.layer)))return false;
        if(b.source.trigger){
            if(trigger===1)return false;
            if(trigger!==2&&(two?S.doc.queriesHitTriggers2D:S.doc.queriesHitTriggers)===false)return false;
        }
        if(two&&(low!==-Infinity||high!==Infinity)){
            const depth=S.world(b.n).p.z;
            if(depth<low||depth>high)return false;
        }
        return true;
    }
    // First read collider snapshots through all(). A new transform, a
    // scaled mesh or an edit made by a callback replaces the immutable
    // bounds record. Refit just its leaf and ancestors. Never cache hits,
    // trigger decisions, hierarchy state or the contents of an input ray.
    const querySets=[];
    let batch=null,batch2D=null;
    function endRead(){batch=batch2D=null}
    function clearQueries(){endRead();querySets.length=0}
    function queryTree(list,mask,key,planar=false){
        if(list.length<(planar?32:128)||list.length>65536)return null;
        let tree=querySets.find(e=>e.mask===mask&&e.key===key&&e.planar===planar);
        if(!tree){
            if(querySets.length>=4)querySets.shift();
            querySets.push(tree={mask,key,planar,source:[],leaves:[]});
        }
        function extend(a,b){
            if(b.min.x<a.min.x)a.min.x=b.min.x;
            if(b.min.y<a.min.y)a.min.y=b.min.y;
            if(b.min.z<a.min.z)a.min.z=b.min.z;
            if(b.max.x>a.max.x)a.max.x=b.max.x;
            if(b.max.y>a.max.y)a.max.y=b.max.y;
            if(b.max.z>a.max.z)a.max.z=b.max.z;
        }
        function fit(row){
            row.min.x=row.min.y=row.min.z=Infinity;
            row.max.x=row.max.y=row.max.z=-Infinity;
            if(row.ids)for(const i of row.ids)extend(row,list[i]);
            else{extend(row,row.left);extend(row,row.right)}
            row.margin=2e-6*Math.max(-row.min.x,row.max.x,-row.min.y,row.max.y,-row.min.z,row.max.z);
            if(planar){
                if(!row.ids)row.margin=Math.max(row.margin,row.left.margin,row.right.margin);
                else for(const i of row.ids){
                    const c=list[i].source;
                    row.margin=Math.max(row.margin,(c.skin2D??S.doc.skin2D??.01)+(c.edge||0));
                }
            }
        }
        function build(ids,parent){
            const row={ids,parent,min:v(),max:v()};
            fit(row);
            if(ids.length<=8){
                for(const i of ids)tree.leaves[i]=row;
            }else{
                const x=row.max.x-row.min.x,y=row.max.y-row.min.y,z=row.max.z-row.min.z;
                const axis=x>=y&&x>=z?'x':y>=z?'y':'z';
                ids.sort((a,b)=>list[a].center[axis]-list[b].center[axis]);
                const mid=ids.length>>1;
                row.left=build(ids.slice(0,mid),row);
                row.right=build(ids.slice(mid),row);
                row.ids=null;
            }
            return row;
        }
        // Bounds are immutable once published. Only replacements need a
        // finiteness check or a membership check. Validate before touching
        // the tree so an invalid collider can safely fall back to a scan.
        const last=tree.source,edits=tree.edits||(tree.edits=[]);
        edits.length=0;
        let membership=last.length!==list.length;
        for(let i=0;i<list.length;i++){
            const b=list[i],previous=last[i];
            if(b===previous)continue;
            if(!b.min||!b.max||!Number.isFinite(b.min.x+b.min.y+b.min.z+b.max.x+b.max.y+b.max.z))return null;
            if(!membership&&(b.source!==previous.source||b.owner!==previous.owner))membership=true;
            if(last.length===list.length)edits.push(i);
        }
        if(last.length!==list.length||edits.length>list.length/4){
            tree.leaves.length=0;
            tree.root=build(list.map((_,i)=>i),null);
        }else if(!edits.length)return tree;
        else{
            // Adjacent moving colliders often share a leaf. Refit common
            // ancestors just once, after both children have been updated.
            for(const i of edits)for(let row=tree.leaves[i];row&&!row.dirty;row=row.parent)row.dirty=true;
            const refresh=row=>{
                if(!row.dirty)return;
                if(!row.ids){refresh(row.left);refresh(row.right)}
                fit(row);
                row.dirty=false;
            };
            refresh(tree.root);
        }
        if(membership){
            tree.slots=new WeakMap();
            tree.compounds=new Map();
            for(let i=0;i<list.length;i++){
                const b=list[i];
                tree.slots.set(b.source,i);
                if(!b.owner)continue;
                let members=tree.compounds.get(b.owner);
                if(!members)tree.compounds.set(b.owner,members=[]);
                members.push(i);
            }
        }
        tree.source=list;
        tree.refit=i=>{for(let row=tree.leaves[i];row;row=row.parent)fit(row)};
        return tree;
    }
    // The mask is tested per candidate, so rays, swept volumes and
    // compound bodies can share a single tree inside a proven read phase.
    // Keep separate snapshots for PhysicsScene queries and always acquire
    // fresh shapes outside a compiler-checked interval.
    function indexed(mask=-1,key=queryKey){
        if(S.spatialRead&&batch&&batch.key===key)return batch;
        const layers=S.spatialRead?-1:mask;
        const list=all(false,layers,key);
        const tree=world3D&&list.length>=128?queryTree(list,layers,key):null;
        const result={tree,list:tree?.source||list,key};
        if(S.spatialRead&&tree)batch=result;
        return result;
    }
    // The mask and contact filter belong to a query, not its scene snapshot.
    // A body cast can use one snapshot for both ends even when the caller
    // is not in a compiler-checked interval. Keep the two dimensions separate.
    function planarIndex(){
        if(S.spatialRead&&batch2D&&batch2D.key===queryKey)return batch2D;
        const list=all(true);
        const tree=S.spatialRead?queryTree(list,-1,queryKey,true):null;
        const result={tree,list:tree?.source||list,key:queryKey};
        if(tree)batch2D=result;
        return result;
    }
    function planarSources(index,node){
        const {list,tree}=index;
        if(!tree)return list.filter(b=>b.owner===node);
        const ids=tree.compounds.get(node);
        return ids?ids.map(i=>list[i]):[];
    }
    function planarCandidates(index,x,y,u,w){
        const {list,tree}=index;
        if(!tree||x>u||y>w)return list;
        const ids=[];
        function visit(row){
            // A 2D contact may extend beyond the geometric bounds. Ignore Z
            // here. Unity applies depth filtering to the original Transform.
            const d=row.margin;
            if(row.max.x+d<x||row.max.y+d<y||row.min.x-d>u||row.min.y-d>w)return;
            if(row.ids)ids.push(...row.ids);
            else{visit(row.left);visit(row.right)}
        }
        visit(tree.root);
        // Equal-distance results must retain scene insertion order.
        return ids.length*2>list.length?list:ids.sort((a,b)=>a-b).map(i=>list[i]);
    }
    // A Warp or immediate Rigidbody pose edit can move a whole subtree.
    // Re-evaluate the same poses as a new all() call, including delayed
    // transform synchronization. Unknown membership changes end the batch.
    function moved(n){
        if(!batch&&!batch2D)return;
        if(batch2D)refitMoved(n,batch2D,true);
        if(batch)refitMoved(n,batch,false);
    }
    function refitMoved(n,{tree,list,key},two){
        function update(node){
            if(node.shapes&&S.active(node)&&domain(node,two)===key){
                for(const c of node.shapes){
                    if(!!c.d2!==two||!c.enabled||c.empty||c.merged)continue;
                    const i=tree.slots.get(c);
                    const box=shape(node,c);
                    if(i===undefined||list[i].owner!==box.owner||box.empty||
                        !Number.isFinite(box.min.x+box.min.y+box.min.z+box.max.x+box.max.y+box.max.z)){
                        endRead();return;
                    }
                    if(list[i]!==box){
                        list[i]=box;
                        tree.refit(i);
                    }
                }
            }
            for(const child of S.childNodes(node)){
                if(!(two?batch2D:batch))break;
                update(child);
            }
        }
        try{S.readSpace(()=>update(n))}catch(e){endRead();throw e}
    }
    function subset(index,origin,dir,maxDistance,half){
        const {tree,list}=index;
        if(!tree||Math.max(Math.abs(origin.x),Math.abs(origin.y),Math.abs(origin.z))>1e7||
            half&&(!Number.isFinite(half.x+half.y+half.z)||Math.min(half.x,half.y,half.z)<0))return list;
        // All nodes in the index have finite bounds. Precompute a
        // conservative float margin once per box when fitting the tree,
        // and once per cast for the moving end. A parallel axis requires
        // a separate range test even when the travel distance is zero.
        const x=origin.x,y=origin.y,z=origin.z,dx=dir.x,dy=dir.y,dz=dir.z;
        const u=half?.x||0,v=half?.y||0,w=half?.z||0;
        const slack=2e-6*Math.max(1,Math.abs(x),Math.abs(y),Math.abs(z),u,v,w);
        function meets(min,max,margin){
            const pad=slack+margin;
            const a=u+pad,b=v+pad,c=w+pad;
            let lo=0,hi=maxDistance;
            if(dx===0){
                if(x<min.x-a||x>max.x+a)return false;
            }else{
                const l=(min.x-x-a)/dx,h=(max.x-x+a)/dx;
                lo=Math.max(lo,dx>0?l:h);hi=Math.min(hi,dx>0?h:l);
                if(lo>hi)return false;
            }
            if(dy===0){
                if(y<min.y-b||y>max.y+b)return false;
            }else{
                const l=(min.y-y-b)/dy,h=(max.y-y+b)/dy;
                lo=Math.max(lo,dy>0?l:h);hi=Math.min(hi,dy>0?h:l);
                if(lo>hi)return false;
            }
            if(dz===0)return z>=min.z-c&&z<=max.z+c;
            const l=(min.z-z-c)/dz,h=(max.z-z+c)/dz;
            return lo<=(dz>0?h:l)&&hi>=(dz>0?l:h);
        }
        const ids=[];
        function visit(row){
            if(!meets(row.min,row.max,row.margin))return;
            if(!row.ids){visit(row.left);visit(row.right);return}
            // A tall or wide collider can bring a leaf into almost every
            // cast. Reject its siblings before entering the native bridge.
            for(const id of row.ids){
                const b=list[id];
                if(meets(b.min,b.max,row.margin))ids.push(id);
            }
        }
        visit(tree.root);
        // Preserve insertion order when equidistant hits sort together.
        if(ids.length*2>list.length)return list;
        return ids.sort((a,b)=>a-b).map(i=>list[i]);
    }
    function planarRay(origin,dir,maxDistance,mask){
        if(!S.spatialRead)return all(true,mask);
        // Keep a zero component finite on an unbounded line.
        const x=origin.x,y=origin.y;
        const u=dir.x?x+dir.x*maxDistance:x,w=dir.y?y+dir.y*maxDistance:y;
        return planarCandidates(planarIndex(),Math.min(x,u),Math.min(y,w),Math.max(x,u),Math.max(y,w));
    }
    function planarOverlap(query,skin,mask){
        if(!S.spatialRead)return all(true,mask);
        const {center,h,r}=query,x=h?h.x:r,y=h?h.y:r;
        return planarCandidates(planarIndex(),center.x-x-skin,center.y-y-skin,
            center.x+x+skin,center.y+y+skin);
    }
    function rayCandidates(origin,dir,maxDistance,mask){
        return subset(indexed(mask),origin,dir,maxDistance);
    }
    function cast(ray,maxDistance=Infinity,mask=-5,trigger=0,two=false,low=-Infinity,high=Infinity,boxes=null,includeOrigin=S.doc.queriesStartInColliders!==false,faceLimit=1){
        const origin=v3(ray.origin),raw=v3(ray.direction),hits=[];
        if(!(maxDistance>=0)||!Number.isFinite(origin.x)||!Number.isFinite(origin.y)||!Number.isFinite(origin.z))return hits;
        // PhysicsScene.Raycast divides by the managed float magnitude.
        // Using a double reciprocal here changes the hit point on slopes.
        let dir;
        if(two)dir=unit(raw);
        else{
            const input=M.single(raw),d=Math.fround(len(input));
            if(!(d>0&&Number.isFinite(d)))return hits;
            dir=M.single(v(input.x/d,input.y/d,input.z/d));
        }
        if(!(len(dir)>=.5))return hits;
        function append(b,hit){
            const point=hit.point||add(origin,scale(dir,hit.distance)),normal=hit.normal;
            hits.push({$type:two?'RaycastHit2D':'RaycastHit',$struct:true,triangleIndex:-1,barycentricCoordinate:v(1),textureCoord:v2(),textureCoord2:v2(),...hit,distance:hit.distance,fraction:two&&maxDistance===Infinity?hit.distance:maxDistance>0?hit.distance/maxDistance:0,
                point:two?v2(point.x,point.y):point,centroid:two?v2(point.x,point.y):point,
                normal:two?v2(normal.x,normal.y):normal,collider:b.source.component,
                transform:S.component(b.owner||b.n,'Transform'),rigidbody:S.component(b.owner,two?'Rigidbody2D':'Rigidbody')});
        }
        for(const b of boxes||(two?planarRay(origin,dir,maxDistance,mask):rayCandidates(origin,dir,maxDistance,mask))){
            if(!matches(b,two,mask,trigger,low,high))continue;
            if(!two&&faceLimit>1&&b.surface&&!b.surface.model.convex&&!b.surface.model.terrain){
                const faces=[];
                G.surfaces.ray(b,origin,dir,maxDistance,faces,faceLimit);
                for(const value of faces)append(b,value);
                continue;
            }
            let hit;
            if(!two&&world3D)hit=spatial(b.n).raycast(b,origin,dir,maxDistance);
            if(hit===undefined)hit=G.ray(b,origin,dir,maxDistance,two&&includeOrigin);
            if(!hit)continue;
            append(b,hit);
        }
        return hits.sort((a,b)=>a.distance-b.distance);
    }
    function raycast(ray,maxDistance,mask,trigger,boxes){return cast(ray,maxDistance,mask,trigger,false,-Infinity,Infinity,boxes)[0]||null}
    function overlap(p,r,mask=-1,trigger=0,two=false,low=-Infinity,high=Infinity,rotation=q()){
        const query=typeof r==='number'?G.sphere(v3(p),r,two):G.build({p:v3(p),q:rotation,s:v(1,1,1)},{size:scale(r,2),center:v(),d2:two});
        return intersections(query,mask,trigger,two,low,high,r);
    }
    function overlapCapsule(a,b,r,mask=-1,trigger=0){
        const span=len(sub(b,a))*.5;
        const query={a,b,span,r,round:true,d2:false,dir:span?unit(sub(b,a)):v(0,1),center:scale(add(a,b),.5)};
        return intersections(query,mask,trigger,false,-Infinity,Infinity,r);
    }
    function intersections(query,mask,trigger,two,low,high,r){
        const skin=two&&r!==0?simulation.defaultContactOffset:0;
        const half=two?null:query.h||v(Math.abs(query.a.x-query.b.x)*.5+query.r,
            Math.abs(query.a.y-query.b.y)*.5+query.r,Math.abs(query.a.z-query.b.z)*.5+query.r);
        const boxes=two?planarOverlap(query,skin,mask):subset(indexed(mask),query.center,v(),0,half);
        const hits=boxes.filter(b=>{
            if(!matches(b,two,mask,trigger,low,high))return false;
            if(!two&&world3D){
                const value=spatial(b.n).overlap(query,b);
                if(value!==undefined)return value;
            }
            return G.contact(query,b,(query.round?0:skin)+(b.round||!skin?0:b.source.skin2D??S.doc.skin2D??.01));
        });
        if(two)hits.sort((a,b)=>S.world(a.n).p.z-S.world(b.n).p.z);
        return hits.map(b=>b.source.component);
    }
    // Physics2D's polygon distance API includes a skin. Raycasts still
    // intersect the original box faces.
    function closest(box,point){
        if(world3D&&!box.d2&&(!box.surface||box.surface.model.convex))return spatial(box.n).closest(box,point);
        return G.closest(box,point,box.d2?(box.source.skin2D??S.doc.skin2D??.01):0);
    }
    function overlapPoint(n,source,point){
        if(!source.enabled||source.merged||source.empty||!S.active(n))return false;
        const b=shape(n,source);
        return !b.empty&&(!b.owner||b.owner.body.simulated!==false)&&!!G.contact(G.sphere(v(point.x,point.y),0,true),b);
    }
    function placed(c,position,rotation,scale){
        // ClosestPointCommand scales the offset from its supplied pivot.
        // The collider's cooked geometry keeps the scene dimensions. Direct
        // queries also inherit the hierarchy's shear for the center.
        const w=S.physicsWorld(c.$node);
        return G.build({p:position,q:rotation,s:w.s,centerScale:scale,shear:scale?null:w.shear},c.shape);
    }
    function penetration(a,b){
        if(a.empty||b.empty)return null;
        if(world3D&&!a.d2&&!b.d2){
            // The native SDK still applies the old local-space rule for
            // sphere / convex queries. Use the transformed hull in 6.7.
            if(S.doc.physicsVersion>=67&&(a.surface?.model.convex&&b.source.sphere||
                b.surface?.model.convex&&a.source.sphere))return G.surfaces.penetration(a,b);
            return spatial(a.n||b.n).penetration(a,b);
        }
        return a.surface||b.surface?G.surfaces.penetration(a,b):G.contact(a,b);
    }
    function castCollider(c,ray,distance){
        if(!c.shape.enabled||c.shape.empty||!S.active(c.$node))return null;
        const b=shape(c.$node,c.shape);
        return raycast(ray,distance,-1,2,[b]);
    }
    const sweeps=typeof polySweeps==='function'?polySweeps(M,S,G,all,matches):null;
    function pairs2D(){
        if(!planar)return Object.values(previous).filter(p=>p.a.d2);
        const local=planarSolver(queryKey);
        const live=c=>domain(c.n,true)===queryKey;
        return [...local.world.pairs()].filter(p=>live(p.a)&&live(p.b));
    }
    return {indexed,subset,planarIndex,planarSources,planarCandidates,planarRay,layerPair,moved,domain,query,spatial,substeps,releaseResults,release,close,retire,prune,clearQueries,endRead,interpolate,pose,assign,sync,prime,publish,anchor,moments,angular,constrain,world3D,articulations,wheels,joints3D,destroy,track,present,smooth,prepare,local,simulate3D,spatialSettings,ignore,ignores,layer,layerMask,canContact,contactMask,captured,disableShape,detach2D,deactivate2D,retireActor,refilter,surfaceMaterial,pairs2D,allowed,step,simulation,simulate,replaceScene,get planar(){return planar},owner,material,coefficients,combineMaterial,shape,overlapPoint,raycast,cast,sweeps,overlap,overlapCapsule,placed,castCollider,penetration,all,attached,attached2D,closest,contact:G.contact,
        clearance:G.clearance,capsule:G.build};
}
