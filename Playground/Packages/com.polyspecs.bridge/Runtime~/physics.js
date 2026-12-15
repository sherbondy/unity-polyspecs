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
    const uses=two=>two?!!S.doc.world2D:!!S.doc.world3D;
    const auto=two=>two?simulation.autoSyncTransforms:spatialSettings.autoSyncTransforms;
    function capture(n,two,force=false){
        const entries=snapshots[+two],world=S.world(n);
        let item=entries.get(n);
        if(!item||item.body!==n.body){
            item={transform:world,pose:world,body:n.body};
            entries.set(n,item);
        }else if(force||world!==item.transform){
            // Incoming Transform changes are teleports in the simulation.
            // They supersede motion which has not reached a physics step.
            if(!force&&n.body&&!!n.body.d2===two){
                if(two)n.body.moveTo=n.body.turnTo=null;
                else n.body.motionPosition=n.body.motionRotation=null;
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
        if(!uses(two)||n.character)return S.world(n);
        const item=record(n,two);
        if(!body||body===n)return item.pose;
        const parent=record(body,two);
        if(parent.pose===parent.transform)return item.pose;
        if(item.at===parent.pose&&item.from===item.pose)return item.placed;
        const rotation=product(parent.pose.q,M.inv(parent.transform.q));
        item.at=parent.pose;item.from=item.pose;
        return item.placed={p:add(parent.pose.p,M.rotate(rotation,sub(item.pose.p,parent.transform.p))),
            q:product(rotation,item.pose.q),s:item.pose.s};
    }
    function assign(n,key,value){
        const two=!!n.body.d2;
        if(!uses(two))return key==='p'?S.move(n,value):S.turn(n,value);
        const item=record(n,two);
        item.pose={...item.pose,[key]:key==='p'?M.copy(value):M.qnorm(value)};
    }
    function publish(n){
        const two=!!n.body.d2;
        if(!uses(two))return;
        const item=record(n,two),current=item.pose;
        S.move(n,current.p);S.turn(n,current.q);capture(n,two,true);
        for(const child of S.physical)if(child!==n&&owner(child,two)===n)capture(child,two,true);
    }
    function sync(two,step=false){
        if(!uses(two))return;
        const publishNow=[];
        S.readSpace(()=>{
            for(const n of S.physical){
                if(!S.active(n)||n.character)continue;
                if(n.body&&!!n.body.d2===two){
                    const item=capture(n,two);
                    if(step&&item.pose!==item.transform)publishNow.push(n);
                }else if(n.shapes?.some(c=>!!c.d2===two))capture(n,two);
            }
        });
        for(const n of publishNow)publish(n);
    }
    function remember(two){
        if(!uses(two))return;
        S.readSpace(()=>{
            for(const n of S.physical)if(!n.character&&S.active(n)&&
                (n.body&&!!n.body.d2===two||n.shapes?.some(c=>!!c.d2===two)))capture(n,two,true);
        });
    }
    function prime(group){
        if(!S.doc.world2D&&!S.doc.world3D)return;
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
    function all(two,mask=-1){
        return S.readSpace(()=>{
            const out=[];
            for(const n of S.physical)if(n.shapes&&(mask&(1<<n.layer))&&S.active(n))
                for(const c of n.shapes)if(c.enabled&&!c.merged&&!c.empty&&(two===undefined||!!c.d2===two)){
                    const b=shape(n,c);
                    if(b.empty)continue;
                    if(b.d2){
                        const m=coefficients(c,b.owner?.body);
                        if(m){
                            c.bounce=m.bounciness;c.friction=m.friction;
                            c.frictionCombine=m.frictionCombine;c.bounceCombine=m.bounceCombine;
                        }
                    }
                    if(!b.owner||b.owner.body.simulated!==false&&b.owner.body.detect!==false)out.push(b);
                }
            return out;
        });
    }
    function destroy(c){
        const n=c.$node;
        if(!n||n.dead||c.$dead)return;
        if(c.shape){
            const i=n.shapes.indexOf(c.shape);
            if(i<0)return;
            c.$enabled=c.shape.enabled=false;
            n.shapes.splice(i,1);
            if(n.character===c)n.character=null;
            if(c.shape.d2&&c.shape.merged)S.composites?.changed(c.shape);
        }else if(c.$type==='Rigidbody2D'){
            if(n.joints2D?.some(j=>!j.$dead)||n.effectors2D?.some(f=>f.$type==='ConstantForce2D'&&!f.$dead))return;
            delete n.components.Rigidbody2D;
            n.body=null;track(n);
        }else if(c.$type==='Rigidbody'){
            if(n.joints3D?.some(j=>!j.$dead))return;
            delete n.components.Rigidbody;
            n.body=null;track(n);
        }else return;
        c.$dead=true;
        if(!n.body&&!n.shapes?.length)S.physical.delete(n);
    }
    function attached(c){return owner(c.$node,!!c.shape.d2)}
    function attached2D(n){
        const hits=[];
        for(const node of S.physical)if(node.shapes&&S.active(node)&&owner(node,true)===n)
            for(const sh of node.shapes)if(sh.d2&&sh.enabled&&!sh.merged)hits.push(sh.component);
        if(hits.length>1)hits.sort((a,b)=>(a.shape.attachment??Infinity)-(b.shape.attachment??Infinity));
        return hits;
    }
    const mobile=b=>b.source.kind==='CharacterController'||b.owner&&!(b.d2&&b.owner.body.bodyType===2);
    function invMass(n){return n&&!n.body.kinematic?1/Math.max(.0001,n.body.mass):0}
    function velocity(n){return n?n.body.velocity:v()}
    function notify(a,b,phase,normal,relative,point,contacts) {
        if(a.d2&&(!captured(a,b)||!((a.source.callbacks??-1)&(1<<b.n.layer))))return;
        const two=a.d2?'2D':'';
        const c=b.source.component;
        const targets=a.owner&&a.owner!==a.n?[a.n,a.owner]:[a.n];
        const target=b.owner||b.n;
        if(a.source.trigger||b.source.trigger){
            for(const n of targets)S.hook(n,'OnTrigger'+phase+two,[c]);
        }else{
            const payload={
                gameObject:S.component(target,'GameObject'),transform:S.component(target,'Transform'),collider:c,
                rigidbody:S.component(b.owner,'Rigidbody'+two),relativeVelocity:a.d2?v2(relative.x,relative.y):relative,
                contactCount:phase==='Exit'?0:1,normal:a.d2?v2(normal.x,normal.y):normal,point:a.d2?v2(point.x,point.y):point
            };
            if(a.d2){
                const other={otherCollider:a.source.component,otherRigidbody:S.component(a.owner,'Rigidbody2D'),enabled:1};
                Object.assign(payload,other);
                if(contacts){
                    payload.contactCount=contacts.length;
                    payload.contacts=contacts.map(hit=>({...other,collider:c,rigidbody:payload.rigidbody,normal:payload.normal,relativeVelocity:payload.relativeVelocity,...hit}));
                }
            }
            if(!a.d2&&contacts){
                payload.contactCount=contacts.length;
                payload.contacts=contacts.map(p=>({...p,thisCollider:a.source.component,otherCollider:c}));
                payload.impulse=contacts.reduce((sum,p)=>add(sum,p.impulse),v());
            }
            for(const n of targets)S.hook(n,'OnCollision'+phase+two,[payload]);
        }
    }
    function candidates(boxes){
        const pairs=[];
        if(!boxes.some(mobile))return pairs;
        if(S.native?.pairs&&boxes.length>1&&boxes.length<=1024) {
            if(!boundsBuffer||boundsBuffer.length!==boxes.length*7){
                boundsBuffer=new Float32Array(boxes.length*7);
                outputBuffer=new Uint16Array(Math.min(boxes.length*(boxes.length-1),65536));
            }
            for(let i=0;i<boxes.length;i++){
                const b=boxes[i],k=i*7;
                boundsBuffer[k]=b.min.x;boundsBuffer[k+1]=b.min.y;boundsBuffer[k+2]=b.min.z;
                boundsBuffer[k+3]=b.max.x;boundsBuffer[k+4]=b.max.y;boundsBuffer[k+5]=b.max.z;boundsBuffer[k+6]=mobile(b)?1:0;
            }
            const count=S.native.pairs(boundsBuffer.buffer,outputBuffer.buffer);
            if(Number.isInteger(count)&&count>=0) {
                for(let i=0;i<count;i++)pairs.push(outputBuffer[i*2]*1024+outputBuffer[i*2+1]);
                return pairs.sort((a,b)=>a-b);
            }
        }
        if(boxes.length>1024)throw Error('Standalone physics supports up to 1024 active shapes');
        // The browser fallback does not need to visit every static-static
        // pair. Preserve the native (i,j) ordering for callback determinism.
        for(let i=0;i<boxes.length;i++){
            const a=boxes[i];if(!mobile(a))continue;
            for(let j=0;j<boxes.length;j++){
                const b=boxes[j];
                if(i===j||j<i&&mobile(b)||a.d2!==b.d2)continue;
                if(a.min.x<=b.max.x&&b.min.x<=a.max.x&&a.min.y<=b.max.y&&b.min.y<=a.max.y&&a.min.z<=b.max.z&&b.min.z<=a.max.z)
                    pairs.push(i<j?i*1024+j:j*1024+i);
            }
        }
        return pairs.sort((a,b)=>a-b);
    }
    function moments(b){
        const a=b.inertia||v(1,1,1),mask=b.constraints;
        return v(mask&16?0:a.x,mask&32?0:a.y,mask&64?0:a.z);
    }
    // Rotate into principal axes before applying inertia, inverse inertia,
    // or projecting velocities. Linear constraints stay in world space.
    function angular(n,vector,power=0){
        const b=n.body,mask=b.constraints;
        if(!power&&!(mask&112))return vector;
        if((mask&112)===112)return v();
        const r=product(S.world(n).q,b.inertiaRotation||q());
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
        if(a.n===b.n||a.d2!==b.d2||a.source.detectCollisions===false||b.source.detectCollisions===false)return false;
        if(a.owner===b.owner&&(a.owner||!a.source.trigger&&!b.source.trigger))return false;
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
            if(!b||b.kinematic||b.simulated===false||!S.active(n)||!b.d2&&b.sleeping||
                planar&&b.d2||world3D&&!b.d2||dimension!==undefined&&!!b.d2!==dimension)continue;
            const w=S.world(n);
            if(b.d2){
                if(b.totalForce)b.velocity=add(b.velocity,scale(b.totalForce,dt/b.mass));
                if(b.totalTorque&&b.inertia)b.angular.z+=b.totalTorque*dt/b.inertia;
            }
            b.velocity=scale(add(b.velocity,scale(b.d2?S.gravity2:S.gravity,dt*b.gravity)),Math.max(0,1-b.drag*dt));
            b.angular=scale(b.angular,Math.max(0,1-b.angularDrag*dt));
            const maxAngular=b.d2?Math.PI/(2*dt):b.maxAngularVelocity===undefined?7:b.maxAngularVelocity;
            const angularSpeed=len(b.angular);
            if(angularSpeed>maxAngular)b.angular=scale(b.angular,maxAngular/angularSpeed);
            constrain(n,b);
            S.move(n,add(w.p,scale(b.velocity,dt)));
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
        for(const pair of candidates(boxes)) {
            const a=boxes[pair>>10],b=boxes[pair&1023];
            if(!!(a.source.trigger||b.source.trigger)!==triggers)continue;
            if(planar&&a.d2&&!triggers&&!a.owner?.body.fullKinematic&&!b.owner?.body.fullKinematic)continue;
            if(!allowed(a,b)||!S.active(a.n)||!S.active(b.n))continue;
            const hit=G.contact(a,b,0,true);
            if(!hit)continue;
            const ia=invMass(a.owner),ib=invMass(b.owner),sum=ia+ib;
            const normal=hit.normal,rel=sub(velocity(a.owner),velocity(b.owner));
            if(!a.source.trigger&&!b.source.trigger&&sum>0){
                const speed=dot(rel,normal);
                const impulse=-(1+Math.max(a.source.bounce||0,b.source.bounce||0))*Math.min(0,speed)/sum;
                if(ia)respond(a.owner,normal,hit.penetration*ia/sum,impulse*ia);
                if(ib)respond(b.owner,normal,-hit.penetration*ib/sum,-impulse*ib);
            }
            const key=a.n.instance+'_'+a.source.index+'_'+b.n.instance+'_'+b.source.index;
            if(current[key])continue;
            const incoming=a.d2?scale(rel,-1):rel;
            current[key]={a,b,normal,point:hit.point,relative:incoming};
            const phase=previous[key]?'Stay':'Enter';
            notify(a,b,phase,normal,incoming,hit.point);notify(b,a,phase,scale(normal,-1),scale(incoming,-1),hit.point);
        }
    }
    const ignored=new WeakMap();
    const layers2D=S.doc.matrix2D?.slice()||Array(32).fill(-1);
    function ignores(a,b){
        return !!a&&!!b&&ignored.get(a)?.get(b)===(b.filterGeneration||0);
    }
    function deactivate2D(n){
        // Unity keeps IgnoreCollision across simulated and enabled changes,
        // but drops a GameObject's pair exceptions on deactivation.
        if(n.shapes)for(const c of n.shapes)if(c.d2){
            ignored.delete(c);
            c.filterGeneration=(c.filterGeneration||0)+1;
        }
    }
    function refilter(){planar?.refilter()}
    function ignore(a,b,off=true) {
        if(!a||!b||a===b||a.d2!==b.d2||ignores(a,b)===!!off)return;
        if(a.d2&&off&&(!S.active(a.component.$node)||!S.active(b.component.$node)))return;
        for(const [x,y] of [[a,b],[b,a]]){
            if(!ignored.has(x))ignored.set(x,new WeakMap());
            if(off)ignored.get(x).set(y,y.filterGeneration||0);else ignored.get(x).delete(y);
        }
        if(a.d2)refilter();
        else world3D?.ignore(a,b,!!off);
    }
    const validLayer=x=>Number.isInteger(x)&&x>=0&&x<32;
    function layer(a,b,off,two=false){
        if(!validLayer(a)||!validLayer(b))return false;
        const matrix=two?layers2D:(S.doc.matrix||(S.doc.matrix=Array(32).fill(-1)));
        if(off===undefined)return !(matrix[a]&(1<<b));
        if(!!off===!(matrix[a]&(1<<b)))return;
        for(const [x,y] of [[a,b],[b,a]])matrix[x]=off?matrix[x]&~(1<<y):matrix[x]|(1<<y);
        if(two)refilter();
    }
    function layerMask(index,mask){
        if(!validLayer(index))return 0;
        if(mask===undefined)return layers2D[index];
        for(let i=0;i<32;i++)layer(index,i,!(mask&(1<<i)),true);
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
    const spatialSettings={contactOffset:.01,iterations:6,velocityIterations:1,sleepThreshold:.005,
        simulationMode:0,maxAngularVelocity:7,depenetration:10,bounceThreshold:2,...S.doc.world3D};
    const joints3D=S.doc.joints3D?polyJoints3D(M,S):null;
    const world3D=S.doc.world3D&&S.native?.openPhysics3D?
        polyWorld3D(M,S,{all,owner,allowed,notify,joints3D,settings:spatialSettings,remember,pose}):null;
    const simulation={simulationLayers:-1,simulationMode:0,velocityIterations:8,positionIterations:3,
        callbacksOnDisable:true,useSubStepping:false,useSubStepContacts:false,minSubStepFPS:30,maxSubStepCount:4,
        maxLinearCorrection:.2,maxAngularCorrection:8,defaultContactOffset:S.doc.skin2D??.01,
        bounceThreshold:1,baumgarteScale:.2,baumgarteTOIScale:.75,maxTranslation:100,maxRotation:360,
        timeToSleep:.5,linearSleepTolerance:.01,angularSleepTolerance:2,...S.doc.world2D,subStepCount:0,subStepLostTime:0};
    const planar=S.doc.world2D?polyWorld2D(M,S,{all,owner,allowed,notify,combineMaterial,simulation,remember}):null;
    let passive=Object.create(null),busy=false;
    function simulate(dt,layers=simulation.simulationLayers){
        if(!planar||busy||dt<=0||!Number.isFinite(dt))return 0;
        busy=true;
        const current=Object.create(null),before=previous;
        previous=passive;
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
            simulation.subStepCount=count;
            simulation.subStepLostTime=Math.max(0,dt-elapsed);
            sync(true,true);
            const kinematics=planar.step(elapsed,layers,simulation);
            // Box2D omits pairs with no dynamic body. Unity also sends
            // kinematic sensor events and optional full kinematic contacts.
            if(kinematics){
                solve(current,kinematics,true);
                solve(current,kinematics,false);
            }
            separated(current);
            passive=current;
        }finally{previous=before;busy=false}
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
    function sample(remaining){
        const updates=[];
        for(const [n,snapshot] of smooth){
            const b=n.body,end=snapshot.after,start=snapshot.before;
            if(!start||!end||!b||!S.active(n)||S.world(n)!==end||
                (b.d2?simulation:spatialSettings).simulationMode!==0)continue;
            let position,rotation;
            if(b.interpolation===1){
                if(start===end)continue;
                const t=clamp(remaining/S.time.fixedDeltaTime);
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
    function prepare(remaining){
        for(const snapshot of smooth.values())snapshot.visual=null;
        for(const {n,position,rotation} of sample(remaining)){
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
            snapshot.before=S.active(n)?S.world(n):null;
            snapshot.after=null;
        }
        fixedSimulation(dt);
        for(const [n,snapshot] of smooth)if(snapshot.before&&!n.dead)snapshot.after=S.world(n);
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
    function simulate3D(dt){
        if(stepping3D||!Number.isFinite(dt)||dt<=0||dt>1)return;
        stepping3D=true;
        const saved=previous;
        try{
            if(world3D){sync(false,true);world3D.step(dt);return}
            previous=spatialPairs;
            compact(dt,false,Object.create(null));
            spatialPairs=previous;
        }finally{previous=saved;stepping3D=false}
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
        if(!planar&&dimension!==false)for(const n of S.physical)if(n.body?.d2){n.body.totalForce=null;n.body.totalTorque=0}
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
    function cast(ray,maxDistance=Infinity,mask=-5,trigger=0,two=false,low=-Infinity,high=Infinity,boxes=null,includeOrigin=S.doc.queriesStartInColliders!==false){
        const dir=unit(v3(ray.direction)),origin=v3(ray.origin),hits=[];
        if(maxDistance<0||len(dir)<.5)return hits;
        for(const b of boxes||all(two,mask)){
            if(!matches(b,two,mask,trigger,low,high))continue;
            const hit=G.ray(b,origin,dir,maxDistance,two&&includeOrigin);
            if(!hit)continue;
            const point=add(origin,scale(dir,hit.distance)),normal=hit.normal;
            hits.push({$type:two?'RaycastHit2D':'RaycastHit',$struct:true,triangleIndex:-1,barycentricCoordinate:v(1),textureCoord:v2(),textureCoord2:v2(),...hit,distance:hit.distance,fraction:two&&maxDistance===Infinity?hit.distance:maxDistance>0?hit.distance/maxDistance:0,
                point:two?v2(point.x,point.y):point,centroid:two?v2(point.x,point.y):point,
                normal:two?v2(normal.x,normal.y):normal,collider:b.source.component,
                transform:S.component(b.owner||b.n,'Transform'),rigidbody:S.component(b.owner,two?'Rigidbody2D':'Rigidbody')});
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
        const hits=all(two,mask).filter(b=>{
            if(!matches(b,two,mask,trigger,low,high))return false;
            if(!two&&world3D){
                const value=world3D.overlap(query,b);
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
        if(world3D&&!box.d2&&(!box.surface||box.surface.model.convex))return world3D.closest(box,point);
        return G.closest(box,point,box.d2?(box.source.skin2D??S.doc.skin2D??.01):0);
    }
    function overlapPoint(n,source,point){
        if(!source.enabled||source.merged||source.empty||!S.active(n))return false;
        const b=shape(n,source);
        return !b.empty&&(!b.owner||b.owner.body.simulated!==false)&&!!G.contact(G.sphere(v(point.x,point.y),0,true),b);
    }
    function placed(c,position,rotation){
        const w=S.world(c.$node);
        return G.build({p:position,q:rotation,s:w.s},c.shape);
    }
    function penetration(a,b){
        if(a.empty||b.empty)return null;
        // Preserve the incident triangle and edge normal at internal seams,
        // including on mirrored concave surfaces. The R-tree's traversal
        // order can select a different incident face in sphere contacts.
        if(world3D&&!a.d2&&!b.d2){
            const surface=a.surface?a:b,other=a.surface?b:a;
            if(surface.surface&&!surface.surface.model.convex&&other.round&&!other.span)
                return G.surfaces.penetration(a,b);
            return world3D.penetration(a,b);
        }
        return a.surface||b.surface?G.surfaces.penetration(a,b):G.contact(a,b);
    }
    function castCollider(c,ray,distance){
        if(!c.shape.enabled||c.shape.empty||!S.active(c.$node))return null;
        const b=shape(c.$node,c.shape);
        return raycast(ray,distance,-1,2,[b]);
    }
    const sweeps=typeof polySweeps==='function'?polySweeps(M,S,G,all,matches):null;
    function pairs2D(){return planar?[...planar.pairs(),...Object.values(passive)]:Object.values(previous).filter(p=>p.a.d2)}
    return {pose,assign,sync,prime,publish,moments,angular,constrain,world3D,joints3D,destroy,track,present,smooth,prepare,local,simulate3D,spatialSettings,ignore,ignores,layer,layerMask,canContact,contactMask,captured,deactivate2D,refilter,surfaceMaterial,pairs2D,allowed,step,simulation,simulate,planar,owner,material,coefficients,combineMaterial,shape,overlapPoint,raycast,cast,sweeps,overlap,overlapCapsule,placed,castCollider,penetration,all,attached,attached2D,closest,contact:G.contact,
        clearance:G.clearance,capsule:G.build};
}
