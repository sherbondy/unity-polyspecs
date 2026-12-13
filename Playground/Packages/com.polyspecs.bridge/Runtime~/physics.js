// Bounded tabletop physics. Broad-phase bounds can be computed in the NDK.
// Contact generation and gameplay callbacks use the same code on both paths.
function polyPhysics(M,S) {
    const {v,v2,v3,q,add,sub,scale,len,dot,unit,product,euler,clamp,deg}=M;
    const G=polyGeometry(M,S);
    const material=raw=>({$type:'PhysicsMaterial2D',name:'',friction:.4,bounciness:0,frictionCombine:1,bounceCombine:4,...raw});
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
    // Physics callbacks may edit size axes in place, replace polygon paths
    // or reparent a collider to a different body. Reuse only exact matches.
    // A WeakMap also keeps cache records out of prefab copies and live diffs.
    const shapes=new WeakMap();
    function shape(n,c) {
        const w=S.world(n),body=owner(n,!!c.d2),p=shapes.get(c),s=c.size,o=c.center;
        if(p&&p.w===w&&p.b.n===n&&p.b.owner===body&&p.paths===c.paths&&p.pieces===c.pieces&&
            p.edge===c.edge&&p.cap===c.capsule&&p.ball===c.sphere&&p.sx===s.x&&p.sy===s.y&&
            p.sz===s.z&&p.x===o.x&&p.y===o.y&&p.z===o.z)return p.b;
        const b=G.build(w,c,c.tileChanges&&body?S.world(body).q:null);
        b.n=n;b.owner=body;
        shapes.set(c,{w,b,paths:c.paths,pieces:c.pieces,edge:c.edge,cap:c.capsule,ball:c.sphere,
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
    function attached(c){return owner(c.$node,!!c.shape.d2)}
    const mobile=b=>b.source.kind==='CharacterController'||b.owner&&!(b.d2&&b.owner.body.bodyType===2);
    function invMass(n){return n&&!n.body.kinematic?1/Math.max(.0001,n.body.mass):0}
    function velocity(n){return n?n.body.velocity:v()}
    function notify(a,b,phase,normal,relative,point,contacts) {
        if(a.d2&&!((a.source.callbacks??-1)&(a.source.capture??-1)&(1<<b.n.layer)))return;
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
            for(const n of targets)S.hook(n,'OnCollision'+phase+two,[payload]);
        }
    }
    function candidates(boxes){
        const pairs=[];
        if(!boxes.some(mobile))return pairs;
        if(S.native&&boxes.length>1&&boxes.length<=1024) {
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
    function constrain(b) {
        const mask=b.constraints;
        if(mask&(b.d2?1:2))b.velocity.x=0;
        if(mask&(b.d2?2:4))b.velocity.y=0;
        if(b.d2||mask&8)b.velocity.z=0;
        if(b.d2||mask&16)b.angular.x=0;
        if(b.d2||mask&32)b.angular.y=0;
        if(mask&(b.d2?4:64))b.angular.z=0;
    }

    function allowed(a,b){
        if(a.n===b.n||a.d2!==b.d2||a.source.detectCollisions===false||b.source.detectCollisions===false)return false;
        if(a.owner===b.owner&&(a.owner||!a.source.trigger&&!b.source.trigger))return false;
        const matrix=a.d2?S.doc.matrix2D:S.doc.matrix;
        const base=!matrix||!!(matrix[a.n.layer]&(1<<b.n.layer));
        if(!a.d2)return base;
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
    function integrate(dt) {
        for(const n of S.physical){
            const b=n.body;
            if(!b||planar&&b.d2||b.kinematic||b.simulated===false||!S.active(n))continue;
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
            constrain(b);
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
        constrain(b);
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
            current[key]={a,b,normal,point:hit.point};
            const phase=previous[key]?'Stay':'Enter';
            notify(a,b,phase,normal,rel,hit.point);notify(b,a,phase,scale(normal,-1),scale(rel,-1),hit.point);
        }
    }
    const planar=S.doc.world2D?polyWorld2D(M,S,{all,owner,allowed,notify,combineMaterial}):null;
    const simulation={simulationLayers:-1,simulationMode:0,velocityIterations:8,positionIterations:3,...S.doc.world2D};
    let passive=Object.create(null),busy=false;
    function simulate(dt,layers=simulation.simulationLayers){
        if(!planar||busy||dt<=0||!Number.isFinite(dt))return 0;
        busy=true;
        const current=Object.create(null),before=previous;
        previous=passive;
        try{
            const kinematics=planar.step(dt,layers,simulation);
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
    function step(dt){
        const current=Object.create(null);
        if(planar&&simulation.simulationMode===0)simulate(dt);
        let steps=1;
        // Conservative substeps for continuous bodies. This is not swept CCD.
        for(const n of S.physical)if(n.body&&!(planar&&n.body.d2)&&n.body.continuous&&!n.body.kinematic&&S.active(n)){
            let size=Infinity;
            for(const c of n.shapes||[]){
                const h=shape(n,c).h;
                size=Math.min(size,h.x,h.y,...(c.d2?[]:[h.z]));
            }
            if(size>1e-6)steps=Math.max(steps,Math.min(8,Math.ceil(len(n.body.velocity)*dt/size)));
        }
        let sensors=false;
        for(const n of S.physical)if(n.shapes&&n.shapes.some(c=>!(planar&&c.d2)&&c.trigger&&c.enabled)&&S.active(n)){sensors=true;break}
        for(let i=0;i<steps;i++){
            // Discrete trigger pairs are observed at the start of the physics
            // phase, after FixedUpdate has moved any kinematic transforms.
            // Deliver messages against the integrated poses, as in Unity.
            const before=sensors?all(planar?false:undefined):null;
            integrate(dt/steps);
            if(before)solve(current,before,true);
            solve(current,all(planar?false:undefined),false);
        }
        if(!planar)for(const n of S.physical)if(n.body?.d2){n.body.totalForce=null;n.body.totalTorque=0}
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
    function cast(ray,maxDistance=Infinity,mask=-5,trigger=0,two=false,low=-Infinity,high=Infinity,boxes=null){
        const dir=unit(v3(ray.direction)),origin=v3(ray.origin),hits=[];
        if(maxDistance<0||len(dir)<.5)return hits;
        for(const b of boxes||all(two,mask)){
            if(!matches(b,two,mask,trigger,low,high))continue;
            const hit=G.ray(b,origin,dir,maxDistance,two&&S.doc.queriesStartInColliders!==false);
            if(!hit)continue;
            const point=add(origin,scale(dir,hit.distance)),normal=hit.normal;
            hits.push({triangleIndex:-1,barycentricCoordinate:v(1),textureCoord:v2(),textureCoord2:v2(),...hit,distance:hit.distance,fraction:maxDistance>0?hit.distance/maxDistance:0,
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
        const skin=two&&r!==0?(S.doc.skin2D??.01):0;
        const hits=all(two,mask).filter(b=>matches(b,two,mask,trigger,low,high)&&G.contact(query,b,b.tree?skin*(query.round?1:2):0));
        if(two)hits.sort((a,b)=>S.world(a.n).p.z-S.world(b.n).p.z);
        return hits.map(b=>b.source.component);
    }
    // Physics2D's polygon distance API includes a skin. Raycasts still
    // intersect the original box faces.
    function closest(box,point){
        const p=G.closest(box,point);
        if(!box.d2||box.round)return p;
        const delta=sub(v(point.x,point.y),p);
        const padding=Math.max(box.source.edge||0,S.doc.skin2D===undefined?.01:S.doc.skin2D);
        return len(delta)<=padding?v(point.x,point.y):add(p,scale(unit(delta),padding));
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
        return a.surface||b.surface?G.surfaces.penetration(a,b):G.contact(a,b);
    }
    function castCollider(c,ray,distance){
        if(!c.shape.enabled||!S.active(c.$node))return null;
        const b=shape(c.$node,c.shape);
        return raycast(ray,distance,-1,2,[b]);
    }
    const sweeps=typeof polySweeps==='function'?polySweeps(M,S,G,all,matches):null;
    function pairs2D(){return planar?[...planar.pairs(),...Object.values(passive)]:Object.values(previous).filter(p=>p.a.d2)}
    return {pairs2D,allowed,step,simulation,simulate,planar,owner,material,coefficients,combineMaterial,shape,overlapPoint,raycast,cast,sweeps,overlap,overlapCapsule,placed,castCollider,penetration,all,attached,closest,contact:G.contact,
        clearance:G.clearance,capsule:G.build};
}
