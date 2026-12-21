// Stateful Box2D stepping for rigid bodies, joints and compound fixtures.
// Script owns authoring, mass, queries and callback delivery. On an unsupported
// request it can continue the same tick in the script solver, starting from
// the last accepted world pose and the current accumulated forces.
function polyPlanar(M,S,api,world,bodies,joints,fields){
    const {v,v2,rad}=M,B=polyBox2D;
    const execute=S.adapter.openPlanar();
    const entries=new Map(),ids=new WeakMap();
    const stride=21,empty=new ArrayBuffer(0);
    let nextJoint=1,firstContact=2,next=1,fixtureId=1,at=0,buffer=new Float64Array(1024),reply=new Float32Array(2048);
    function reserve(extra){
        if(buffer.length>=at+extra)return;
        const out=new Float64Array(Math.max(at+extra,buffer.length*2));
        out.set(buffer);
        buffer=out;
    }
    // Keep shape geometry and the native contact graph alive through
    // mask/material changes. Resolve active pair exceptions per world.
    let dirty=false;
    const owners=new WeakMap();
    function refilter(){dirty=true}
    function filters(){
        if(!dirty)return true;
        const start=at;
        reserve(2);at+=2;
        let pairs=0,count=0;
        for(const r of bodies.values())for(const slot of r.slots.values()){
            const raw=slot.shape.source,exceptions=api.ignored.get(raw);
            if(!exceptions)continue;
            const id=owners.get(raw);
            if(!id)continue;
            for(const other of exceptions.keys()){
                const target=owners.get(other);
                if(!(target>id))continue;
                if(++pairs>65536)return false;
                reserve(2);
                buffer[at++]=id;buffer[at++]=target;
            }
        }
        for(const r of bodies.values())for(const slot of r.slots.values()){
            const b=slot.shape,c=b.source,owner=b.owner?.body,id=owners.get(c);
            if(!id)continue;
            reserve(11);
            count++;
            buffer[at++]=id;
            buffer[at++]=api.layers2D[b.n.layer]|0;
            buffer[at++]=c.include|owner?.include;
            buffer[at++]=c.exclude|owner?.exclude;
            buffer[at++]=c.priority||0;
            buffer[at++]=c.send??-1;
            buffer[at++]=c.receive??-1;
            buffer[at++]=c.frictionCombine??1;
            buffer[at++]=c.bounceCombine??4;
            buffer[at++]=slot.fixtures[0].GetFriction();
            buffer[at++]=slot.fixtures[0].GetRestitution();
        }
        buffer[start]=pairs;buffer[start+1]=count;
        dirty=false;
        return true;
    }
    const effectIds=new WeakMap();
    let effectId=0;
    function surfaces(){
        const start=at;
        reserve(2);at+=2;
        let count=0;
        for(const r of bodies.values())for(const slot of r.slots.values()){
            const list=fields.owner(slot.shape);
            if(!list)continue;
            const id=owners.get(slot.shape.source);
            if(!id)continue;
            for(const c of list){
                if(!c.$enabled)continue;
                const e=c.$effector,surface=e.type==='SurfaceEffector2D';
                if(!surface&&e.type!=='PlatformEffector2D')continue;
                if(!effectIds.has(c))effectIds.set(c,++effectId);
                if(++count>65536||effectId>0xffffff)return false;
                const theta=surface?0:fields.angle(c.$node)+e.rotationalOffset*rad;
                reserve(9);
                buffer[at++]=id;
                buffer[at++]=effectIds.get(c);
                buffer[at++]=e.useColliderMask?e.colliderMask|0:-1;
                buffer[at++]=surface?1|e.useFriction<<3|e.useBounce<<4:
                    e.useOneWay<<1|e.useOneWayGrouping<<2|e.useSideFriction<<3|e.useSideBounce<<4;
                buffer[at++]=-Math.sin(theta);buffer[at++]=Math.cos(theta);
                buffer[at++]=surface?0:Math.cos(e.surfaceArc*rad*.5);
                buffer[at++]=surface?0:Math.sin(e.sideArc*rad*.5);
                buffer[at++]=fields.assigned.get(c)??-1;
            }
        }
        buffer[start]=fields.revision;
        buffer[start+1]=count;
        return true;
    }
    const retired=[];
    function forget(slot,removed=false){
        if(api.ignored.has(slot.shape.source))dirty=true;
        owners.delete(slot.shape.source);
        for(const fixture of slot.fixtures){
            const number=ids.get(fixture);
            if(number&&entries.delete(number)&&removed)retired.push(number);
        }
    }
    function put(slot,f,compound){
        const b=slot.shape,c=b.source,r=b.owner?.body;
        if(c.detectCollisions===false)return false;
        const s=f.GetShape(),kind=s.m_type;
        if((s.polyContact&&!s.axis)||s.m_oneSided||kind<0||kind>2)return false;
        const n=s.axis?2:kind===0?1:kind===1?2:s.m_count;
        if(n<1||n>8)return false;
        let id=ids.get(f);
        if(!id){
            if(fixtureId>0xffffff)return false;
            id=fixtureId++;ids.set(f,id);entries.set(id,slot);
        }
        if(slot.fixtures[0]===f){
            owners.set(c,id);
            if(api.ignored.has(c))dirty=true;
        }
        const prev=s.polyBefore,next=s.polyAfter;
        reserve(25+n*2);
        buffer[at++]=id;
        buffer[at++]=b.n.layer;
        buffer[at++]=api.layers2D[b.n.layer]|0;
        buffer[at++]=c.include|r?.include;
        buffer[at++]=c.exclude|r?.exclude;
        buffer[at++]=c.priority||0;
        buffer[at++]=c.frictionCombine??1;
        buffer[at++]=c.bounceCombine??4;
        buffer[at++]=+f.IsSensor();
        buffer[at++]=f.GetDensity();
        buffer[at++]=f.GetFriction();
        buffer[at++]=f.GetRestitution();
        buffer[at++]=f.GetRestitutionThreshold();
        buffer[at++]=s.m_radius;
        buffer[at++]=ids.get(slot.fixtures[0]);
        buffer[at++]=c.proxyOrder||0;
        buffer[at++]=f.GetUserData().cell??-1;
        buffer[at++]=+!!compound|(s.polyBoxBody?2:0)|(prev?4:0)|(next?8:0)|(s.axis?16:0);
        buffer[at++]=n;
        buffer[at++]=c.send??-1;
        buffer[at++]=c.receive??-1;
        for(let j=0;j<n;j++){
            const p=s.axis?s.axis[j]:kind===0?s.m_p:kind===1?(j?s.m_vertex2:s.m_vertex1):s.m_vertices[j];
            buffer[at++]=p.x;buffer[at++]=p.y;
        }
        if(prev||next){
            buffer[at++]=prev?s.m_vertex0.x:0;buffer[at++]=prev?s.m_vertex0.y:0;
            buffer[at++]=next?s.m_vertex3.x:0;buffer[at++]=next?s.m_vertex3.y:0;
        }
        return true;
    }
    function pack(r){
        const b=r.body;
        if(next>0xffffff)return false;
        const changed=!r.planarId||r.rebuildPlanar;
        if(!r.planarId)r.planarId=next++;
        b.planarId=r.planarId;
        reserve(20);
        const p=b.GetPosition(),vel=b.GetLinearVelocity(),center=b.GetLocalCenter();
        buffer[at++]=r.planarId;
        buffer[at++]=b.GetType()|b.IsAwake()<<2|b.IsBullet()<<3|b.IsFixedRotation()<<4|b.IsSleepingAllowed()<<5|(b.polyLinearLocks&3)<<6;
        buffer[at++]=p.x;buffer[at++]=p.y;buffer[at++]=b.GetAngle();
        buffer[at++]=vel.x;buffer[at++]=vel.y;buffer[at++]=b.GetAngularVelocity();
        buffer[at++]=b.m_force.x;buffer[at++]=b.m_force.y;buffer[at++]=b.m_torque;
        buffer[at++]=b.GetGravityScale();buffer[at++]=b.GetLinearDamping();buffer[at++]=b.GetAngularDamping();
        buffer[at++]=b.GetMass();buffer[at++]=center.x;buffer[at++]=center.y;buffer[at++]=b.m_I;
        buffer[at++]=changed?r.fixtureCount:-1;
        buffer[at++]=r.proxySeq||0;
        if(changed){
            r.rebuildPlanar=false;
            for(const slot of r.slots.values())for(const f of slot.fixtures)if(!put(slot,f,b.polyCompound))return false;
        }
        return true;
    }
    function packJoint(link){
        const k=link.constraint,d=link.definition;
        const mouse=d.type===5,hinge=d.type===1,wheel=d.type===7,slider=d.type===2;
        const kind=d.type===B.b2JointType.e_motorJoint?11:d.type;
        if(![1,2,3,5,7,8,9,11].includes(kind)||nextJoint>0xffffff)return false;
        if(!link.serial)link.serial=nextJoint++;
        const a=mouse?k.m_localAnchorB:d.localAnchorA,b=d.localAnchorB;
        const offset=mouse?k.GetTarget():d.linearOffset;
        const motor=wheel||slider||hinge;
        reserve(30);
        buffer[at++]=link.serial;
        buffer[at++]=kind;
        buffer[at++]=d.bodyA.planarId||0;
        buffer[at++]=d.bodyB.planarId||0;
        buffer[at++]=+!!d.collideConnected;
        buffer[at++]=a?.x??0;buffer[at++]=a?.y??0;
        buffer[at++]=b?.x??0;buffer[at++]=b?.y??0;
        buffer[at++]=d.referenceAngle??0;
        buffer[at++]=motor?+k.IsMotorEnabled():0;
        buffer[at++]=motor?k.GetMotorSpeed():0;
        buffer[at++]=slider?k.GetMaxMotorForce():motor?k.GetMaxMotorTorque():0;
        buffer[at++]=+!!d.enableLimit;
        buffer[at++]=hinge?d.lowerAngle:d.lowerTranslation??0;
        buffer[at++]=hinge?d.upperAngle:d.upperTranslation??0;
        buffer[at++]=d.localAxisA?.x??1;buffer[at++]=d.localAxisA?.y??0;
        buffer[at++]=d.length??0;buffer[at++]=d.minLength??0;
        buffer[at++]=Math.min(d.maxLength??0,3.4028234663852886e38);
        buffer[at++]=wheel?k.polyOmega:d.stiffness??0;
        buffer[at++]=wheel?k.polyRatio:d.damping??0;
        buffer[at++]=d.maxForce??0;buffer[at++]=d.maxTorque??0;
        buffer[at++]=offset?.x??0;buffer[at++]=offset?.y??0;
        buffer[at++]=d.angularOffset??0;
        buffer[at++]=d.correctionFactor??0;
        buffer[at++]=+!!k.polyAngularOnly;
        return true;
    }
    function solve(dt,settings,it,sensors){
        const links=world.GetJointCount();
        if(links>4096||bodies.size>4096)return 'joint or body count';
        at=stride;
        buffer[0]=fields?4:3;
        buffer[2]=bodies.size;
        buffer[3]=dt;
        buffer[4]=S.gravity2.x;buffer[5]=S.gravity2.y;
        buffer[6]=it.velocityIterations;buffer[7]=it.positionIterations;
        buffer[8]=settings.subStepCount;buffer[9]=+!!settings.useSubStepContacts;
        buffer[10]=it.correction;buffer[11]=it.toiCorrection;buffer[12]=it.maxLinear;
        buffer[13]=settings.maxTranslation??100;buffer[14]=(settings.maxRotation??360)*rad;
        buffer[15]=it.linearSleep;buffer[16]=it.angularSleep;buffer[17]=it.sleepTime;
        buffer[18]=settings.bounceThreshold??1;
        let fixtureCount=0;
        for(const r of bodies.values()){
            fixtureCount+=r.fixtureCount;
            if(fixtureCount>16384||!pack(r))return 'fixture or constraint';
        }
        buffer[19]=links;buffer[20]=it.maxAngular;
        if(links)for(const joint of joints.links())if(!packJoint(joint))return 'joint';
        // Protocols 5/6 keep the 3/4 layout up to the end of the joints.
        if(settings.contactThreshold>0||retired.length||sensors){
            reserve(2+retired.length);
            buffer[0]+=2;
            buffer[at++]=settings.contactThreshold??0;
            // Versions 7/8 add an ordered list of removed proxies. Reusing
            // pooled objects can remove and create fixtures in one tick.
            if(retired.length){
                buffer[0]+=2;
                buffer[at++]=retired.length;
                for(const id of retired)buffer[at++]=id;
                retired.length=0;
            }
        }
        if(fields&&!surfaces())return 'effector count';
        if(!filters())return 'filter count';
        buffer[1]=at;
        let code=execute(buffer.buffer,reply.buffer);
        if(code>reply.length){
            if(code>2+4096*11+(fields?23:21)*65536)throw Error('Bad planar packet length');
            reply=new Float32Array(Math.ceil(code*1.125));
            const again=execute(empty,reply.buffer);
            if(again!==code)throw Error('Incomplete planar packet');
        }
        if(code<0)return 'planar packet '+code;
        if(reply[0]!==bodies.size||code<2+7*bodies.size+links*4)throw Error('Bad planar body count');
        let i=2;
        // Mirror the pinned JS body's working pose without maintaining a
        // second broad phase each step. Yield rebuilds proxies on demand.
        for(const r of bodies.values()){
            const b=r.body;
            if(!b.GetType()){i+=7;continue}
            const p=b.m_xf,t=b.m_sweep;
            p.p.Set(reply[i],reply[i+1]);p.q.Set(reply[i+2]);
            B.b2Transform.MultiplyVec2(p,t.localCenter,t.c);
            t.c0.Copy(t.c);t.a0=t.a=reply[i+2];
            b.m_linearVelocity.Set(reply[i+3],reply[i+4]);
            b.m_angularVelocity=reply[i+5];b.m_awakeFlag=!!reply[i+6];
            i+=7;
        }
        if(links)for(const {constraint:k} of joints.links()){
            const packet=k.polyResult||(k.polyResult={});
            packet.x=reply[i];packet.y=reply[i+1];packet.torque=reply[i+2];
            k.m_motorImpulse=reply[i+3];
            i+=4;
        }
        firstContact=i;
        return null;
    }
    function release(){
        for(const {constraint} of joints.links())constraint.polyResult=null;
        // Body creation order and first-collider order can differ.
        const active=Array.from(bodies.values()).sort((a,b)=>(a.proxySeq||0)-(b.proxySeq||0));
        for(const r of active){
            // Recreate the script broad phase at the most recently accepted
            // transform. The next Step finds stationary pairs immediately.
            r.body.SetEnabled(true);
        }
    }
    function collect(started=null){
        const current=new Map();
        let i=firstContact;
        for(let n=reply[1];n>0;n--){
            const left=entries.get(reply[i]).shape,right=entries.get(reply[i+1]).shape;
            const swapped=left.n.instance>right.n.instance;
            const a=swapped?right:left,b=swapped?left:right;
            const key=a.n.instance+'_'+a.source.index+'_'+b.n.instance+'_'+b.source.index;
            const sign=swapped?1:-1,normal=v(reply[i+2]*sign,reply[i+3]*sign);
            // A negative count is a disabled contact with an intact manifold.
            const friction=reply[i+4],bounciness=reply[i+5],signed=reply[i+6],enabled=signed>=0;
            const count=Math.abs(signed);
            if(!Number.isInteger(count)||count>2||!enabled&&buffer[0]<5)throw Error('Invalid planar manifold');
            i+=7;
            const resolved=i;
            if(fields&&count)i+=2;
            // For a sensor the unused normal.x word marks overlap at
            // the start only. Omit transient pairs from deferred queries.
            const early=!count&&buffer[0]>=5&&reply[resolved-5]===1;
            const target=early?started:current;
            if(!target)continue;
            let pair=target.get(key);
            if(!pair){
                pair={a,b,enabled,sensor:!count,normal:count?normal:v(),point:count?v2(reply[i],reply[i+1]):v(),
                    relative:count?v(-sign*reply[i+3],-sign*reply[i+4]):v(),contacts:[]};
                if(fields&&count)pair.solvedPoint=v2(reply[resolved],reply[resolved+1]);
                target.set(key,pair);
            }
            if(enabled)pair.enabled=true;
            for(let j=0;j<count;j++,i+=7)if(pair.contacts.length<64){
                const point=v2(reply[i],reply[i+1]);
                pair.contacts.push({point,enabled:+enabled,normal:v2(normal.x,normal.y),separation:reply[i+2],
                    relativeVelocity:v2(-sign*reply[i+3],-sign*reply[i+4]),
                    friction,bounciness,normalImpulse:reply[i+5],tangentImpulse:reply[i+6]});
            }
        }
        return current;
    }
    return {solve,release,forget,collect,refilter};
}
