// Bounded tabletop physics. Broad-phase bounds can be computed in the NDK.
// Contact generation and gameplay callbacks use the same code on both paths.
function polyPhysics(M,S) {
    const {v,v2,v3,q,add,sub,scale,len,dot,unit,product,euler,clamp,deg}=M;
    const G=polyGeometry(M);
    let previous=Object.create(null),boundsBuffer,outputBuffer;
    function owner(n,d2){
        for(let p=n;p;p=S.map[p.parent])if(p.body&&!!p.body.d2===d2)return p;
        return null;
    }
    function shape(n,source) {
        const b=G.build(S.world(n),source);
        b.n=n;b.owner=owner(n,b.d2);
        return b;
    }
    function all(){
        const out=[];
        for(const n of S.physical)if(n.shapes&&S.active(n))
            for(const c of n.shapes)if(c.enabled){
                const b=shape(n,c);
                if(!b.owner||b.owner.body.simulated!==false&&b.owner.body.detect!==false)out.push(b);
            }
        return out;
    }
    function attached(c){return owner(c.$node,!!c.shape.d2)}
    function invMass(n){return n&&!n.body.kinematic?1/Math.max(.0001,n.body.mass):0}
    function velocity(n){return n?n.body.velocity:v()}
    function notify(a,b,phase,normal,relative,point) {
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
            for(const n of targets)S.hook(n,'OnCollision'+phase+two,[payload]);
        }
    }
    function candidates(boxes){
        const pairs=[];
        if(S.native&&boxes.length>1&&boxes.length<=1024) {
            if(!boundsBuffer||boundsBuffer.length!==boxes.length*7){
                boundsBuffer=new Float32Array(boxes.length*7);
                outputBuffer=new Uint16Array(Math.min(boxes.length*(boxes.length-1),65536));
            }
            for(let i=0;i<boxes.length;i++){
                const b=boxes[i],k=i*7;
                boundsBuffer[k]=b.min.x;boundsBuffer[k+1]=b.min.y;boundsBuffer[k+2]=b.min.z;
                boundsBuffer[k+3]=b.max.x;boundsBuffer[k+4]=b.max.y;boundsBuffer[k+5]=b.max.z;boundsBuffer[k+6]=b.owner?1:0;
            }
            const count=S.native.pairs(boundsBuffer.buffer,outputBuffer.buffer);
            if(Number.isInteger(count)&&count>=0) {
                for(let i=0;i<count;i++)pairs.push(outputBuffer[i*2]*1024+outputBuffer[i*2+1]);
                return pairs.sort((a,b)=>a-b);
            }
        }
        if(boxes.length>1024)throw Error('Standalone physics supports up to 1024 active shapes');
        for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
            const a=boxes[i],b=boxes[j];
            if((a.owner||b.owner)&&a.min.x<=b.max.x&&b.min.x<=a.max.x&&a.min.y<=b.max.y&&b.min.y<=a.max.y&&a.min.z<=b.max.z&&b.min.z<=a.max.z)pairs.push(i*1024+j);
        }
        return pairs;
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
        if(a.n===b.n||a.d2!==b.d2||a.owner===b.owner)return false;
        const matrix=a.d2?S.doc.matrix2D:S.doc.matrix;
        return !matrix||!!(matrix[a.n.layer]&(1<<b.n.layer));
    }
    function integrate(dt) {
        for(const n of S.physical){
            const b=n.body;
            if(!b||b.kinematic||b.simulated===false||!S.active(n))continue;
            const w=S.world(n);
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
            if(!allowed(a,b)||!S.active(a.n)||!S.active(b.n))continue;
            const hit=G.contact(a,b);
            if(!hit)continue;
            const ia=invMass(a.owner),ib=invMass(b.owner),sum=ia+ib;
            const normal=hit.normal,rel=sub(velocity(a.owner),velocity(b.owner));
            if(!a.source.trigger&&!b.source.trigger&&sum>0){
                const speed=dot(rel,normal);
                const impulse=-(1+Math.max(a.source.bounce||0,b.source.bounce||0))*Math.min(0,speed)/sum;
                if(ia)respond(a.owner,normal,hit.penetration*ia/sum,impulse*ia);
                if(ib)respond(b.owner,normal,-hit.penetration*ib/sum,-impulse*ib);
            }
            const key=a.n.id+'_'+a.source.index+'_'+b.n.id+'_'+b.source.index;
            if(current[key])continue;
            current[key]={a,b,normal,point:hit.point};
            const phase=previous[key]?'Stay':'Enter';
            notify(a,b,phase,normal,rel,hit.point);notify(b,a,phase,scale(normal,-1),scale(rel,-1),hit.point);
        }
    }
    function step(dt){
        const current=Object.create(null);
        let steps=1;
        // Conservative substeps for continuous bodies. This is not swept CCD.
        for(const n of S.physical)if(n.body&&n.body.continuous&&!n.body.kinematic&&S.active(n)){
            let size=Infinity;
            for(const c of n.shapes||[]){
                const h=shape(n,c).h;
                size=Math.min(size,h.x,h.y,...(c.d2?[]:[h.z]));
            }
            if(size>1e-6)steps=Math.max(steps,Math.min(8,Math.ceil(len(n.body.velocity)*dt/size)));
        }
        let sensors=false;
        for(const n of S.physical)if(n.shapes&&n.shapes.some(c=>c.trigger&&c.enabled)&&S.active(n)){sensors=true;break}
        for(let i=0;i<steps;i++){
            // Discrete trigger pairs are observed at the start of the physics
            // phase, after FixedUpdate has moved any kinematic transforms.
            // Deliver messages against the integrated poses, as in Unity.
            const before=sensors?all():null;
            integrate(dt/steps);
            if(before)solve(current,before,true);
            solve(current,all(),false);
        }
        for(const key in previous)if(!current[key]){
            const {a,b,normal,point}=previous[key];
            notify(a,b,'Exit',normal,v(),point);notify(b,a,'Exit',scale(normal,-1),v(),point);
        }
        previous=current;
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
        for(const b of boxes||all()){
            if(!matches(b,two,mask,trigger,low,high))continue;
            const hit=G.ray(b,origin,dir,maxDistance,two&&S.doc.queriesStartInColliders!==false);
            if(!hit)continue;
            const point=add(origin,scale(dir,hit.distance)),normal=hit.normal;
            hits.push({distance:hit.distance,fraction:maxDistance>0?hit.distance/maxDistance:0,
                point:two?v2(point.x,point.y):point,centroid:two?v2(point.x,point.y):point,
                normal:two?v2(normal.x,normal.y):normal,collider:b.source.component,
                transform:S.component(b.owner||b.n,'Transform'),rigidbody:S.component(b.owner,two?'Rigidbody2D':'Rigidbody')});
        }
        return hits.sort((a,b)=>a.distance-b.distance);
    }
    function raycast(ray,maxDistance,mask,trigger,boxes){return cast(ray,maxDistance,mask,trigger,false,-Infinity,Infinity,boxes)[0]||null}
    function overlap(p,r,mask=-1,trigger=0,two=false,low=-Infinity,high=Infinity,rotation=q()){
        const query=typeof r==='number'?G.sphere(v3(p),r,two):G.build({p:v3(p),q:rotation,s:v(1,1,1)},{size:scale(r,2),center:v(),d2:two});
        const hits=all().filter(b=>matches(b,two,mask,trigger,low,high)&&G.contact(query,b));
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
    return {step,shape,raycast,cast,overlap,all,attached,closest,contact:G.contact};
}
