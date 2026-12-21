// Effectors act on Box2D contacts. Immediate damping and conveyor impulses
// update the current velocity. Field forces accumulate for the next solve
// and remain visible through Rigidbody2D.totalForce and totalTorque.
function polyEffectors2D(M,S,B){
    const {v,v2,copy,rotate,rad,clamp}=M;
    const templates={
        AreaEffector2D:{forceAngle:0,useGlobalAngle:false,forceMagnitude:10,forceVariation:0,forceTarget:0},
        PointEffector2D:{forceMagnitude:-10,forceVariation:0,distanceScale:1,forceSource:0,forceTarget:0,forceMode:0},
        BuoyancyEffector2D:{surfaceLevel:0,density:2,linearDamping:5,angularDamping:5,flowAngle:0,flowMagnitude:0,flowVariation:0},
        SurfaceEffector2D:{speed:1,speedVariation:0,forceScale:.1,useContactForce:false,useFriction:true,useBounce:true},
        PlatformEffector2D:{useOneWay:true,useOneWayGrouping:false,useSideFriction:false,useSideBounce:false,surfaceArc:180,sideArc:1,rotationalOffset:0},
        ConstantForce2D:{force:[0,0],relativeForce:[0,0],torque:0}
    };
    const angle=n=>{const q=S.world(n).q;return 2*Math.atan2(q.z,q.w)};
    const constants=new Set(),grouped=new Map(),through=new WeakSet();
    // Changing a platform or an effector mask in Unity 6000.2 resets
    // existing contact materials in this physics scene. Surface settings
    // apply again on a new contact or a write to that surface's flags.
    let revision=0;
    const born=new WeakMap(),assigned=new WeakMap();
    function begin(contact){through.delete(contact);born.set(contact,revision)}
    function attach(n,raw){
        if(n.components[raw.type])return n.components[raw.type];
        const c=S.attach(n,raw.type);
        c.$enabled=raw.enabled!==false;
        const e=c.$effector={linearDamping:0,angularDamping:0,useColliderMask:true,colliderMask:-1,...templates[raw.type],...raw};
        if(raw.type==='ConstantForce2D'){
            e.force=v2(...e.force);e.relativeForce=v2(...e.relativeForce);
            constants.add(c);
        }
        (n.effectors2D||(n.effectors2D=[])).push(c);
        return c;
    }
    function snapshot(n){
        return n.effectors2D.filter(c=>!c.$dead).map(c=>{
            const e={...c.$effector,enabled:c.$enabled};
            if(e.force){e.force=M.ar(e.force);e.relativeForce=M.ar(e.relativeForce)}
            return e;
        });
    }
    function remove(c){
        c.$enabled=false;c.$dead=true;constants.delete(c);
        const n=c.$node;n.effectors2D=n.effectors2D.filter(x=>x!==c);delete n.components[c.$type];
    }
    function call(c,name,a){
        const e=c.$effector,raw=name.slice(4),k=raw==='drag'?'linearDamping':raw==='angularDrag'?'angularDamping':raw;
        if(name.startsWith('get_'))return typeof e[k]==='boolean'?+e[k]:copy(e[k]);
        if(typeof e[k]==='boolean')a=!!a;
        if(['angularDamping','linearDamping','density','distanceScale'].includes(k))a=Math.max(0,a);
        if(k==='forceScale')a=clamp(a);
        if(k==='sideArc'||k==='surfaceArc')a=clamp(a,0,360);
        e[k]=copy(a);
        if(e.type==='PlatformEffector2D'||k==='colliderMask'||k==='useColliderMask')revision++;
        if(e.type==='SurfaceEffector2D'&&['useFriction','useBounce','useContactForce'].includes(k))assigned.set(c,revision);
    }
    function apply(b,fx,fy,tau=0){
        if(!b.totalForce)b.totalForce=v();
        b.totalForce.x+=fx;b.totalForce.y+=fy;
        if(tau)b.totalTorque=(b.totalTorque||0)+tau;
    }
    function fixed(){
        for(const c of constants){
            const n=c.$node,b=n.body;
            if(!c.$enabled||!b||b.kinematic||b.simulated===false||!S.active(n))continue;
            const {force,relativeForce:r,torque}=c.$effector;
            const f=rotate(S.world(n).q,v(r.x,r.y));
            apply(b,force.x+f.x,force.y+f.y,torque);
        }
    }
    function eligible(c,b){
        const e=c.$effector;
        return c.$enabled&&(!e.useColliderMask||!!(e.colliderMask&(1<<b.n.layer)));
    }
    function owner(b){
        if(!b.source.effector)return null;
        return b.n.effectors2D||b.owner?.effectors2D;
    }
    function prepare(){grouped.clear()}
    function group(c,body,contact,pass){
        let groups=grouped.get(c);
        if(!groups){groups=new Map();grouped.set(c,groups)}
        let batch=groups.get(body);
        if(!batch){batch={blocked:false,contacts:[]};groups.set(body,batch)}
        if(pass&&!batch.blocked){
            batch.blocked=true;
            for(const other of batch.contacts)other.SetEnabled(false);
        }
        batch.contacts.push(contact);
        return batch.blocked;
    }
    function pre(contact,a,b,sign){
        const list=owner(a);if(!list)return;
        for(const c of list){
            if(!eligible(c,b))continue;
            const e=c.$effector;
            if(e.type==='SurfaceEffector2D'&&(born.get(contact)===revision||assigned.get(c)===revision)){
                if(!e.useFriction)contact.SetFriction(0);
                if(!e.useBounce)contact.SetRestitution(0);
            }
            if(e.type!=='PlatformEffector2D')continue;
            const m=new B.b2WorldManifold();
            contact.GetWorldManifold(m);
            const theta=angle(c.$node)+e.rotationalOffset*rad;
            const dot=sign*(m.normal.y*Math.cos(theta)-m.normal.x*Math.sin(theta));
            if(e.useOneWay){
                // A body crossing from below can acquire a top-facing
                // manifold while still inside. Keep this contact disabled
                // until separation. BeginContact resets pooled contacts.
                let pass=through.has(contact)||dot+1e-6<Math.cos(e.surfaceArc*rad*.5);
                if(e.useOneWayGrouping)pass=group(c,b.owner||b.n,contact,pass);
                if(pass){through.add(contact);contact.SetEnabled(false);continue}
            }
            if(Math.abs(dot)<=Math.sin(e.sideArc*rad*.5)+1e-6){
                if(!e.useSideFriction)contact.SetFriction(0);
                if(!e.useSideBounce)contact.SetRestitution(0);
            }
        }
    }
    const vary=(n,d)=>d?n+d*(2*S.call('Random','get_value',null,[])-1):n;
    function center(n){
        const w=S.world(n),c=n.body?.com;
        if(!c)return w.p;
        const p=rotate(w.q,v(c.x,c.y));return v2(p.x+w.p.x,p.y+w.p.y);
    }
    function submerged(shape,y){
        let area=0,xm=0,ym=0;
        function add(x,y,a){area+=a;xm+=a*x;ym+=a*y}
        function circle(p,r){
            const h=y-p.y;
            if(h<=-r)return;
            if(h>=r){add(p.x,p.y,Math.PI*r*r);return}
            const w=Math.sqrt(Math.max(0,r*r-h*h));
            const a=r*r*(Math.asin(h/r)+Math.PI*.5)+w*h;
            add(p.x,p.y,a);ym-=2*w*w*w/3;
        }
        function poly(points){
            let a=points[points.length-1];
            const clipped=[];
            for(const b of points){
                if((b.y<=y)!==(a.y<=y))clipped.push(v2(a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y),y));
                if(b.y<=y)clipped.push(b);
                a=b;
            }
            if(clipped.length<3)return;
            let sum=0,x=0,z=0;
            const first=clipped[0];
            for(let i=2;i<clipped.length;i++){
                const b=clipped[i-1],c=clipped[i];
                const s=(b.x-first.x)*(c.y-first.y)-(b.y-first.y)*(c.x-first.x);
                sum+=s;x+=(first.x+b.x+c.x)*s;z+=(first.y+b.y+c.y)*s;
            }
            if(Math.abs(sum)>1e-12)add(x/(3*sum),z/(3*sum),Math.abs(sum)*.5);
        }
        function capsule(a,b,r){
            const theta=Math.atan2(b.y-a.y,b.x-a.x),points=[];
            for(const [p,offset] of [[a,.5],[b,1.5]])for(let i=0;i<=32;i++){
                const t=theta+(offset+i/32)*Math.PI;
                points.push(v2(p.x+r*Math.cos(t),p.y+r*Math.sin(t)));
            }
            poly(points);
        }
        function parts(t){
            if(!t.parts){parts(t.left);parts(t.right);return}
            for(const item of t.parts){
                if(item.kind===0)circle(item.points[0],item.padding);
                if(item.kind===1)capsule(...item.points,item.padding);
                if(item.kind===2)poly(item.points);
            }
        }
        if(shape.tree)parts(shape.tree);
        else if(shape.round){
            if(shape.span)capsule(shape.a,shape.b,shape.r);
            else circle(shape.center,shape.r);
        }else{
            const p=shape.center,a=shape.axis[0],b=shape.axis[1],h=shape.half;
            poly([[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,w])=>
                v2(p.x+a.x*h.x*u+b.x*h.y*w,p.y+a.y*h.x*u+b.y*h.y*w)));
        }
        return area>1e-10?{x:xm/area,y:ym/area,area}:null;
    }
    function move(c,a,b,pair,sign,dt){
        const e=c.$effector,body=b.owner.body;
        if(e.type==='PlatformEffector2D'||e.type==='ConstantForce2D')return;
        const com=center(b.owner),vel=body.velocity;
        if(e.type==='SurfaceEffector2D'){
            if(!pair.contacts.length)return;
            const tx=sign*pair.normal.y,ty=-sign*pair.normal.x;
            const impulse=(vary(e.speed,e.speedVariation)-vel.x*tx-vel.y*ty)*e.forceScale;
            if(!(body.constraints&1))vel.x+=impulse*tx;
            if(!(body.constraints&2))vel.y+=impulse*ty;
            if(e.useContactForce&&body.inertia&&!(body.constraints&4)){
                // Surface force runs after position correction. Use the
                // resolved lever arm. Callbacks retain the incoming point.
                const p=pair.solvedPoint||pair.point;
                body.angular.z+=body.mass*impulse*((p.x-com.x)*ty-(p.y-com.y)*tx)/body.inertia;
            }
            return;
        }
        if(e.type==='BuoyancyEffector2D'){
            const water=S.world(c.$node).p.y+e.surfaceLevel;
            const p=submerged(S.physics.shape(b.n,b.source),water);
            if(!p)return;
            const x=p.x-com.x,y=p.y-com.y,omega=body.angular.z;
            const speed=vary(e.flowMagnitude,e.flowVariation);
            const fx=p.area*(speed*Math.cos(e.flowAngle*rad)-S.gravity2.x*e.density*body.gravity-e.linearDamping*(vel.x-omega*y));
            const fy=p.area*(speed*Math.sin(e.flowAngle*rad)-S.gravity2.y*e.density*body.gravity-e.linearDamping*(vel.y+omega*x));
            // Unity applies its angular slop to the standalone drag
            // torque. Smaller off-centre forces still contribute torque.
            const drag=e.angularDamping*p.area*omega;
            apply(body,fx,fy,x*fy-y*fx-(Math.abs(drag)>2*rad?drag:0));
            return;
        }
        const target=e.forceTarget===1?S.physics.shape(b.n,b.source).center:com;
        let force=vary(e.forceMagnitude,e.forceVariation),fx=0,fy=0;
        if(e.type==='AreaEffector2D'){
            const t=e.forceAngle*rad+(e.useGlobalAngle?0:angle(c.$node));
            fx=force*Math.cos(t);fy=force*Math.sin(t);
        }else{
            const source=e.forceSource===1?S.physics.shape(a.n,a.source).center:center(a.owner||a.n);
            const x=target.x-source.x,y=target.y-source.y,d=Math.hypot(x,y);
            const attenuation=Math.max(1,d*e.distanceScale);
            if(e.forceMode===1)force/=attenuation;
            if(e.forceMode===2)force/=attenuation*attenuation;
            if(d>1e-9){fx=x*force/d;fy=y*force/d}
        }
        vel.x/=1+dt*e.linearDamping;vel.y/=1+dt*e.linearDamping;
        body.angular.z/=1+dt*e.angularDamping;
        apply(body,fx,fy,(target.x-com.x)*fy-(target.y-com.y)*fx);
    }
    function deliver(a,b,pair,sign,dt){
        const list=owner(a);
        if(!list||!b.owner?.body||b.owner.body.kinematic)return;
        for(const c of list)if(eligible(c,b))move(c,a,b,pair,sign,dt);
    }
    function finish(current,dt){
        for(const row of current.values()){
            if(row.enabled===false)continue;
            // row.normal points towards A. Surface velocity follows the
            // clockwise tangent of the outward normal on the effector.
            deliver(row.a,row.b,row,-1,dt);
            deliver(row.b,row.a,row,1,dt);
        }
    }
    return {attach,remove,call,begin,prepare,pre,finish,fixed,snapshot,owner,angle,assigned,
        get revision(){return revision}};
}
