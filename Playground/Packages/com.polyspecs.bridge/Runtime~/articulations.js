// Reduced-coordinate physics uses the same shapes, actor identifiers and
// contact stream as Rigidbody. One solver instance owns one PhysicsScene.
function polyArticulations(M,S){
    const {v,q,vec,ar,rotate,inv,product,qnorm,mul,div,add,sub,cross,scale,copy,rad,deg,clamp,unit,len}=M;
    const drives=['xDrive','yDrive','zDrive'],translation=['linearLockX','linearLockY','linearLockZ'];
    const rotation=['twistLock','swingYLock','swingZLock'];
    const fields=['jointPosition','jointVelocity','jointAcceleration','jointForce','driveForce'];
    const names=['JointPositions','JointVelocities','JointAccelerations','JointForces','DriveForces'];
    const vectors=['anchorPosition','anchorRotation','parentAnchorPosition','parentAnchorRotation','inertia','inertiaRotation','com'];
    const max=3.4028234663852886e38;
    const reduced=a=>polyArticulationValue('ArticulationReducedSpace',a);
    const frame=()=>q(0,0,Math.SQRT1_2,Math.SQRT1_2);
    const drive=()=>({...polyArticulationValue('ArticulationDrive'),forceLimit:max});
    const settings=()=>({jointType:0,matchAnchors:true,
        anchorPosition:v(),anchorRotation:frame(),parentAnchorPosition:v(),parentAnchorRotation:frame(),
        linearLockX:2,linearLockY:2,linearLockZ:2,twistLock:2,swingYLock:2,swingZLock:2,
        xDrive:drive(),yDrive:drive(),zDrive:drive(),
        immovable:false,gravity:true,mass:1,drag:.05,angularDrag:.05,jointFriction:.05,ccd:0,include:0,exclude:0,
        customCom:false,com:v(),customInertia:false,inertia:v(1,1,1),inertiaRotation:q(),
        sleepThreshold:S.doc.world3D.sleepThreshold??.005,iterations:S.doc.world3D.iterations||6,
        velocityIterations:S.doc.world3D.velocityIterations||1,
        maxAngularVelocity:50,maxLinearVelocity:100,maxJointVelocity:100,depenetration:S.doc.world3D.depenetration??10});
    let serialized;
    const valid=b=>b&&b.component.$enabled&&!b.component.$dead;
    function parent(n){
        for(let m=S.map[n.parent];m;m=S.map[m.parent])
            if(valid(m.articulation))return m;
        return null;
    }
    function local(n,p){
        const w=S.world(n);
        return div(rotate(inv(w.q),sub(p,w.p)),w.s);
    }
    function point(n,p){
        const w=S.world(n);
        return add(w.p,rotate(w.q,mul(w.s,p)));
    }
    function match(n,m=parent(n)){
        const b=n.articulation;
        if(!b.matchAnchors)return;
        if(!m){
            b.parentAnchorPosition=copy(b.anchorPosition);
            b.parentAnchorRotation=copy(b.anchorRotation);
        }else{
            b.parentAnchorPosition=local(m,point(n,b.anchorPosition));
            b.parentAnchorRotation=qnorm(product(inv(S.world(m).q),product(S.world(n).q,b.anchorRotation)));
        }
        b.matched=m;
    }
    let registration=0;
    function attach(n,raw){
        if(n.articulation)return n.articulation.component;
        if(n.body||n.character)return null;
        const component=S.attach(n,'ArticulationBody');
        const b=n.articulation=settings();
        if(!serialized)serialized=Object.keys(b);
        if(raw)for(const name of serialized)if(raw[name]!==undefined){
            const value=raw[name];
            if(drives.includes(name))Object.assign(b[name],value);
            else b[name]=vectors.includes(name)?vec(value):value;
        }
        b.component=component;b.link=true;
        b.velocity=v();b.angular=v();b.constraints=0;b.sleeping=false;
        b.loads=[];b.state=fields.map(()=>[]);
        b.dirty=true;b.massDirty=true;
        if(raw?.parentAnchorPosition)b.captured=true;
        else match(n);
        component.$enabled=raw?.enabled!==false;
        if(component.$enabled)n.body=b;
        registration++;S.physical.add(n);S.physics.clearQueries();
        return component;
    }
    function snapshot(n){
        const b=n.articulation,raw={enabled:b.component.$enabled};
        for(const name of serialized){
            const value=b[name];
            if(vectors.includes(name))raw[name]=ar(value);
            else if(drives.includes(name)){
                raw[name]={...value};
                delete raw[name].$type;delete raw[name].$struct;
            }else raw[name]=value;
        }
        return raw;
    }
    function enable(c,on){
        const n=c.$node,b=n.articulation;
        if(c.$enabled===on)return;
        registration++;c.$enabled=on;b.dirty=true;
        if(!on){b.velocity=v();b.angular=v();b.state=fields.map(()=>[])}
        if(on){S.physical.delete(n);S.physical.add(n)}
        n.body=on?b:null;
        S.physics.clearQueries();
    }
    function remove(c){
        enable(c,false);
        delete c.$node.articulation;
        delete c.$node.components.ArticulationBody;
    }
    function axes(b){
        if(!b.jointType)return [];
        if(b.jointType===2)return [0];
        const locks=b.jointType===1?translation:rotation;
        const chosen=[];
        for(let i=0;i<3;i++)if(b[locks[i]]){
            chosen.push(i);
            if(b.jointType===1)break;
        }
        return chosen.length?chosen:[0];
    }
    function drivePacket(b,active){
        const packet=[b.jointType,b.jointFriction,b.maxJointVelocity];
        const slide=b.jointType===1;
        const factor=slide?1:rad;
        for(let i=0;i<3;i++){
            const mode=active.includes(i)?(b[(slide?translation:rotation)[i]]||2):0;
            const d=b[drives[i]];
            // The linear joint and angular joint express positive target
            // velocities in opposite directions in the PhysX 4 solver.
            packet.push(mode,d.driveType,d.lowerLimit*factor,d.upperLimit*factor,d.stiffness,d.damping,
                Math.min(max,d.forceLimit),d.target*factor,d.targetVelocity*(slide?-1:rad));
        }
        return packet;
    }
    function anchor(b,n,m){
        if(b.matched!==m){
            if(!b.captured)match(n,m);
            b.captured=false;b.matched=m;
        }
        return [...ar(mul(S.world(m).s,b.parentAnchorPosition)),...ar(b.parentAnchorRotation),
            ...ar(mul(S.world(n).s,b.anchorPosition)),...ar(b.anchorRotation)];
    }
    function packet(n,b){
        const {p,q:r}=S.world(n);
        return [...ar(p),...ar(r),+!!b.gravity,b.ccd,b.drag,b.angularDrag,Math.min(1e15,b.maxLinearVelocity),
            Math.min(1e15,b.maxAngularVelocity),Math.min(1e15,b.depenetration),b.mass,
            +!!b.customCom+2*!!b.customInertia,...ar(b.com),...ar(b.inertia),...ar(b.inertiaRotation)];
    }
    const center=(n,b)=>add(S.world(n).p,rotate(S.world(n).q,b.com));
    function acceleration(b,t){
        const world=product(b.member?.pose?.q||S.world(b.component.$node).q,b.inertiaRotation);
        return rotate(world,mul(b.inertia,rotate(inv(world),t)));
    }
    function wrench(b,step,torque){
        let sum=v();
        for(const [force,twist,mode] of b.loads){
            let u=torque?twist:force;
            if(mode===2||mode===5)u=torque?acceleration(b,u):scale(u,b.mass);
            if((mode===1||mode===2)&&step>0)u=scale(u,1/step);
            sum=add(sum,u);
        }
        return sum;
    }
    function invalid(message){
        throw S.exception(message,'System.ArgumentException');
    }
    function solver(){
        const groups=new Map(),plans=new Map();
        let send,owns,forget,register,refresh,samePose,assign;
        let result=new Float32Array(64);
        function open(api){
            ({send,owns,forget,register,refresh,samePose,assign}=api);
        }
        function read(data,size){
            if(result.length<size)result=new Float32Array(Math.max(size,result.length*2));
            if(send(data,result)!==size)throw Error('Incomplete articulation result '+data[0]);
            return result;
        }
        function release(g,dispose=true){
            if(dispose&&g.created)send([14,g.id]);
            for(const m of g.members){
                if(m.body.member===m)m.body.member=null;
                forget(m);
            }
            groups.delete(g.root);
        }
        function retire(item){release(item.group)}
        function prune(){
            for(const group of groups.values())if(group.members.some(m=>m.n.dead))release(group);
        }
        function close(){
            for(const g of groups.values())release(g,false);
        }
        function collect(n){
            if(plans.has(n))return plans.get(n);
            const p=parent(n);
            const prior=p&&plans.has(p)?plans.get(p):p&&owns(p,false)&&S.active(p)?collect(p):null;
            const items=prior?prior.items:[];
            if(items.length>=64)invalid('A PhysX articulation supports at most 64 active links');
            const item={n,items,index:items.length,parent:prior?.index||0};
            plans.set(n,item);items.push(item);
            return item;
        }
        function fits(g,items){
            if(!items||g.members.length!==items.length)return false;
            for(let k=0;k<items.length;k++){
                const {n,parent}=items[k],m=g.members[k],b=n.body;
                if(m.n!==n||m.parent!==parent||m.body!==b||b.dirty||b.massDirty)return false;
                const s=S.world(n).s,t=m.transform.s;
                if(s.x!==t.x||s.y!==t.y||s.z!==t.z)return false;
            }
            return true;
        }
        function build(root,items){
            const b=root.body,members=[];
            const data=[50,items.length,+!!b.immovable,b.iterations,b.velocityIterations,b.sleepThreshold];
            const g={root,members,base:b.immovable?0:6,send};
            groups.set(root,g);
            try{
                for(const {n,parent}of items){
                    const b=n.body;
                    const m=register(n);
                    members.push(m);
                    m.group=g;m.parent=parent;m.transform=S.world(n);
                    data.push(m.id,parent,...packet(n,b));
                    m.axes=members.length===1?[]:axes(b);
                    if(members.length>1)data.push(...anchor(b,n,members[parent].n),...drivePacket(b,m.axes));
                }
                g.id=members[0].id;
                send(data);g.created=true;
                return g;
            }catch(e){release(g);throw e}
        }
        let revision=-1,registered=-1;
        function synchronize(stamp){
            revision=S.hierarchyRevision();registered=registration;
            plans.clear();
            for(const n of S.physical)if(n.articulation&&valid(n.articulation)&&S.active(n)&&owns(n,false))collect(n);
            // Retire entire chains before reusing a link in a different tree.
            // A child may outlive its old root after a reparent or scene move.
            for(const g of groups.values()){
                const plan=plans.get(g.root);
                if(!plan||plan.index||g.members.length!==plan.items.length||
                    g.members.some((m,i)=>m.n!==plan.items[i].n||m.parent!==plan.items[i].parent)){
                    // A topology rebuild zeros reduced coordinates but the
                    // surviving rigid links retain their world velocities.
                    if(g.root.articulation)g.root.articulation.rebuilt=true;
                    for(const {body:b,n}of g.members){
                        b.state=fields.map(()=>[]);
                        if(valid(b)&&S.active(n))b.restoreMotion=[b.velocity,b.angular];
                    }
                    release(g);
                }else if(!fits(g,plan.items))release(g);
            }
            for(const {n,items,index}of plans.values())if(!index){
                const g=groups.get(n)||build(n,items);
                for(const m of g.members)m.stamp=stamp;
            }
            plans.clear();
        }
        // Unity first activates a Transform subtree in preorder. PhysX
        // numbers the same links breadth-first when adding a complete
        // articulation to a scene. A rebuild after a topology change uses
        // scene order. Cache both layouts once, including zero-DOF joints.
        function layoutFor(g,layout){
            const byNode=new Map();
            g.native=[];
            for(let i=0,k=1;i<g.members.length;i++,k+=3){
                const m=g.members[i];
                byNode.set(m.n,m);
                m.nativeIndex=layout[k];m.low=layout[k+1];m.count=layout[k+2];
                if(m.count!==m.axes.length)throw Error('Mismatched articulation degree count');
                g.native[m.nativeIndex]=m;
            }
            const order=[];
            if(!g.root.body.rebuilt){
                const pending=[g.root];
                while(pending.length&&order.length<g.members.length){
                    const n=pending.pop();
                    if(byNode.has(n))order.push(byNode.get(n));
                    const children=S.childrenForRead(n);
                    if(children)for(const child of Array.from(children).reverse())pending.push(child);
                }
            }
            g.ordered=order.length===g.members.length?order:g.native;
            const map=new Int32Array(g.total);
            let offset=0;
            for(let i=0;i<g.base;i++)map[i]=i;
            for(let i=0;i<g.ordered.length;i++){
                const m=g.ordered[i];m.index=i;m.offset=offset;
                for(let a=0;a<m.count;a++)map[g.base+offset++]=g.base+m.low+a;
            }
            g.columnMap=map;
        }
        function velocity(m,k,u){
            send([57,m.id,+(k==='angular'),...ar(u)]);
            m.body[k]=copy(u);
        }
        function attach(){
            for(const g of groups.values())if(!g.ready){
                try{
                    const layout=read([51,g.id],1+3*g.members.length);
                    g.columns=layout[0];g.total=g.columns+g.base;
                    layoutFor(g,layout);
                    let changed=0;
                    for(let i=0,k=1;i<g.members.length;i++,k+=3){
                        const m=g.members[i],b=m.body;
                        b.member=m;b.massDirty=b.driveDirty=b.dirty=false;
                        // Preserve the current generalized state across changes
                        // to mass, shape, active hierarchy and joint parameters.
                        const before=b.activeAxes;
                        for(let f=0;f<fields.length;f++){
                            const old=b.state[f];
                            b.state[f]=m.axes.map((axis,j)=>old[before?before.indexOf(axis):j]??0);
                            if([0,1,3].includes(f)&&b.state[f].some(x=>x!==0))changed|=f===3?4:f+1;
                        }
                        b.activeAxes=m.axes;
                    }
                    const b=g.root.body;
                    if(g.base&&!b.restoreMotion&&(len(b.velocity)>0||len(b.angular)>0))changed|=16;
                    g.ready=true;
                    if(changed)push(g,changed);
                    else sample(g);
                    for(const m of g.members)if(m.body.restoreMotion){
                        const [v0,w0]=m.body.restoreMotion;
                        m.body.restoreMotion=null;
                        velocity(m,'velocity',v0);velocity(m,'angular',w0);
                    }
                }catch(e){release(g);throw e}
            }else{
                for(const m of g.members)if(m.body.driveDirty)change(m);
                const root=g.members[0],pose=S.world(root.n);
                if(!samePose(pose,root.transform)){
                    push(g,8,pose);root.transform=pose;
                }
            }
        }
        function change(m){
            if(m.index)send([55,m.id,...drivePacket(m.body,m.axes)]);
            m.body.driveDirty=false;
        }
        function push(g,mask,pose=null,asleep=false){
            const data=[52,g.id,mask];
            for(const [bit,k]of [[1,0],[2,1],[4,3]])if(mask&bit)
                for(const m of g.native)data.push(...m.body.state[k]);
            if(mask&8)data.push(...ar(pose.p),...ar(pose.q));
            if(mask&16)data.push(...ar(g.root.body.velocity),...ar(g.root.body.angular));
            if(mask&32)data.push(+asleep);
            send(data);
            sample(g);
        }
        function load(dt){
            for(const g of groups.values())for(const m of g.members){
                const b=m.body;
                if(b.driveDirty)change(m);
                if(!b.loads.length)continue;
                send([56,m.id,...ar(wrench(b,dt,false)),...ar(wrench(b,dt,true))]);
                b.loads.length=0;
            }
        }
        const pointAt=(a,i)=>v(a[i],a[i+1],a[i+2]);
        const rotAt=(a,i)=>q(a[i],a[i+1],a[i+2],a[i+3]);
        function sample(g,publish){
            const offset=1+23*g.members.length;
            const data=read([53,g.id],offset+5*g.columns);
            let k=1;
            for(const m of g.members){
                const n=m.n,b=m.body;
                b.sleeping=!!data[0];b.velocity=pointAt(data,k+7);b.angular=pointAt(data,k+10);
                if(!b.customCom)b.com=pointAt(data,k+13);
                if(!b.customInertia){b.inertia=pointAt(data,k+16);b.inertiaRotation=rotAt(data,k+19)}
                for(let f=0;f<fields.length;f++){
                    const start=offset+f*g.columns+m.low;
                    for(let a=0;a<m.count;a++)b.state[f][a]=data[start+a];
                }
                m.pose={p:pointAt(data,k),q:rotAt(data,k+3)};
                k+=23;
                if(n.dead||n.body!==b||!owns(n,false))continue;
                if(publish===true)apply(m);
                if(publish===false){assign(n,'p',m.pose.p);assign(n,'q',m.pose.q)}
            }
        }
        function apply(m){
            if(!samePose(S.world(m.n),m.pose)){
                S.move(m.n,m.pose.p);
                S.turn(m.n,m.pose.q);
            }
            m.transform=S.world(m.n);
        }
        function receive(publish){
            for(const g of groups.values())sample(g,publish);
        }
        function derive(g,op,values=[],step){
            const data=[54,g.id,op];
            if(op===3)for(const m of g.native)for(let j=0;j<m.count;j++)data.push(values[m.offset+j]);
            if(op===4)for(const m of g.members)data.push(...ar(wrench(m.body,step,false)),...ar(wrench(m.body,step,true)));
            const size=op===0?2+6*(g.members.length-(g.base?0:1))*g.total:g.columns;
            const raw=read(data,size);
            const out=new Float32Array(size);
            if(op!==0){
                for(const m of g.members)for(let j=0;j<m.count;j++)out[m.offset+j]=raw[m.low+j];
                return out;
            }
            out[0]=raw[0];out[1]=raw[1];
            const first=g.base?0:1;
            let index=2;
            for(let j=first;j<g.ordered.length;j++){
                const r=6*(g.ordered[j].nativeIndex-first);
                for(let k=0;k<6;k++){
                    const start=2+(r+k)*g.total;
                    for(let c=0;c<g.total;c++)out[index++]=raw[start+g.columnMap[c]];
                }
            }
            return out;
        }
        function find(n){
            const b=n.articulation;
            if(!valid(b)||!S.active(n)||!owns(n,false))return null;
            const group=b.member?.group;
            if(revision!==S.hierarchyRevision()||registration!==registered||!group||groups.get(group.root)!==group||group.members.some(m=>m.body.dirty||m.body.massDirty||
                m.n.body!==m.body||!S.active(m.n)||!owns(m.n,false)||
                (m.index?group.members[m.parent].n:null)!==parent(m.n)))refresh();
            return b.member?.group.ready&&groups.get(b.member.group.root)===b.member.group?b.member:null;
        }
        return {open,retire,prune,close,synchronize,attach,load,receive,change,push,velocity,derive,apply,find,refresh:()=>refresh()};
    }
    const valueTypes=fields.concat(['linearVelocity','angularVelocity','velocity','centerOfMass','inertiaTensor','inertiaTensorRotation']);
    const direct={useGravity:'gravity',linearDamping:'drag',angularDamping:'angularDrag',
        collisionDetectionMode:'ccd',includeLayers:'include',excludeLayers:'exclude',
        solverIterations:'iterations',solverVelocityIterations:'velocityIterations',
        maxDepenetrationVelocity:'depenetration',centerOfMass:'com',inertiaTensor:'inertia',
        inertiaTensorRotation:'inertiaRotation',linearVelocity:'velocity',angularVelocity:'angular',
        computeParentAnchor:'matchAnchors'};
    const driveChanges={SetDriveTarget:'target',SetDriveTargetVelocity:'targetVelocity',SetDriveLimits:'lowerLimit',
        SetDriveStiffness:'stiffness',SetDriveDamping:'damping',SetDriveForceLimit:'forceLimit'};
    function output(list,data,append=false){
        if(!list)S.nullCall();
        if(!append)list.length=0;
        for(let i=0;i<data.length;i++)list.push(data[i]);
        list.$version=(list.$version||0)+1;
        return data.length;
    }
    const zeroes=k=>new Array(k).fill(0);
    function jointList(links,m,name,list,step){
        const g=m.group,field=name.slice(3),set=name.startsWith('Set'),f=names.indexOf(field);
        if(!list)S.nullCall();
        const total=g.total;
        if(field==='DofStartIndices'){
            output(list,g.ordered.map(x=>x.index?g.base+x.offset:0));
            return total;
        }
        if(set&&list.length<total)invalid('The joint list has fewer entries than the articulation degrees of freedom');
        if(field==='DriveTargets'||field==='DriveTargetVelocities'){
            const key=field==='DriveTargets'?'target':'targetVelocity';
            const values=zeroes(g.base);
            let cursor=g.base;
            for(const x of g.ordered)if(x.index){
                const b=x.body,slide=b.jointType===1,scale=slide?1:rad;
                if(set){
                    // Unity walks the unlocked authoring axes for each setter.
                    // A prismatic joint may expose extra unlocked drives even
                    // though only the first one is active in the solver.
                    const locks=slide?translation:rotation;
                    for(let axis=0;axis<3&&cursor<total;axis++){
                        if(!b.jointType||(b.jointType===2?axis>0:!b[locks[axis]]))continue;
                        b[drives[axis]][key]=Math.fround(list[cursor++]/scale);
                    }
                    links.change(x);
                }else for(const axis of x.axes)values.push(Math.fround(b[drives[axis]][key]*scale));
            }
            // In the Unity 6.7 player only drive-target getters append
            // for a fixed base. A floating base reserves six leading DOFs.
            if(!set)return output(list,values,!g.base);
            return;
        }
        if(f!==-1){
            if(set){
                for(const x of g.ordered)for(let i=0;i<x.count;i++)x.body.state[f][i]=list[g.base+x.offset+i];
                links.push(g,f===3?4:f+1);
                return;
            }
            const values=zeroes(g.base);
            for(const x of g.ordered)values.push(...x.body.state[f]);
            return output(list,values);
        }
        const op={JointGravityForces:1,JointCoriolisCentrifugalForces:2,JointExternalForces:4}[field];
        if(!op)throw Error('Unknown articulation list '+name);
        return output(list,[...zeroes(g.base),...links.derive(g,op,[],step)]);
    }
    function jacobian(links,m,target){
        const data=links.derive(m.group,0);
        const x=S.get(target)||polyArticulationValue('ArticulationJacobian');
        x.rows=data[0];x.columns=data[1];
        if(!x.elements)x.elements=[];
        output(x.elements,data.subarray(2));
        if(target?.$ref)S.write(target,x);
        return x.elements.length;
    }
    function closest(n,p){
        let result,dist=Infinity;
        const physics=S.physics;
        for(const shape of physics.all(false,-1,physics.domain(n,false))){
            if(shape.owner!==n||shape.source.trigger)continue;
            const hit=physics.closest(shape,p),d=len(sub(hit,p));
            if(d<dist){dist=d;result=hit}
        }
        return result||copy(p);
    }
    function snap(n,b){
        const m=parent(n);
        if(!m)return;
        const p=center(m,m.body),contact=closest(n,p);
        const axis=unit(rotate(inv(S.world(n).q),sub(p,contact)));
        b.anchorPosition=local(n,contact);
        if(len(axis)>.00001){
            const normal=cross(v(1,0,0),axis);
            b.anchorRotation=axis.x<-.999999?q(0,1,0,0):qnorm(q(normal.x,normal.y,normal.z,axis.x+1));
        }
        match(n,m);b.dirty=true;
    }
    function addForce(n,b,name,a,p,mode){
        const torque=name.endsWith('Torque');
        const u=name.includes('Relative')?rotate(S.world(n).q,a):copy(a);
        if(!len(u))return;
        if(name==='AddForceAtPosition'){
            // PxRigidBodyExt accepts force and impulse at a position.
            // Acceleration and velocity change only apply at the COM.
            if(mode===2||mode===5)return;
            const pose=b.member?.pose;
            const origin=pose?add(pose.p,rotate(pose.q,b.com)):center(n,b);
            b.loads.push([u,cross(sub(p,origin),u),mode]);
        }else b.loads.push([torque?v():u,torque?u:v(),p||0]);
    }
    function call(c,name,args){
        if(!c||c.$dead)S.nullCall();
        const n=c.$node,b=n.articulation,[a,p,t]=args;
        const get=name.startsWith('get_'),set=name.startsWith('set_');
        const key=name.slice(4),k=direct[key]||key;
        const links=S.physics.spatial(n)?.links;
        const active=valid(b)&&S.active(n);
        const current=()=>active?links.find(n):null;
        const f=fields.indexOf(key);
        if(get){
            if(key==='isRoot')return +!parent(n);
            if(key==='index')return current()?.index??-1;
            if(key==='dofCount')return current()?.count??0;
            if(key==='maxJointVelocity'&&!parent(n))return 0;
            if(!active){
                if(['velocity','angular','inertia','com'].includes(k))return v();
                if(k==='inertiaRotation')return q();
                if(['iterations','velocityIterations','sleepThreshold','maxJointVelocity','maxLinearVelocity','maxAngularVelocity','depenetration'].includes(k))return 0;
            }
            if(k==='sleepThreshold'||k==='iterations'||k==='velocityIterations'){
                const root=current()?.group.root;
                return (root?.body||b)[k];
            }
            if(key==='automaticCenterOfMass')return +!b.customCom;
            if(key==='automaticInertiaTensor')return +!b.customInertia;
            if(key==='worldCenterOfMass'){current();return center(n,b)}
            if(valueTypes.includes(key))current();
            if(f!==-1)return reduced(active?b.state[f]:[]);
            if(key.startsWith('parentAnchor')&&b.matchAnchors&&!b.captured&&b.matched!==parent(n))match(n);
            return typeof b[k]==='boolean'?+b[k]:copy(b[k]);
        }
        if(set&&f!==-1&&f<4&&f!==2){
            const m=current();
            if(!m||!m.index)return;
            if(m.count!==a.dofCount)invalid('Joint and reduced coordinate sizes must agree');
            for(let j=0;j<m.count;j++)b.state[f][j]=a[j];
            links.push(m.group,f===3?4:f+1);
            return;
        }
        if(set&&(k==='velocity'||k==='angular')){
            const m=current();
            if(m)links.velocity(m,k,a);
            return;
        }
        if(set&&drives.includes(k)||driveChanges[name]){
            if(set)b[k]={...a};
            else{
                const d=b[drives[a]];
                if(!d)invalid('Drive axis outside the joint');
                d[driveChanges[name]]=p;
                if(name==='SetDriveLimits')d.upperLimit=t;
            }
            b.driveDirty=true;
            return;
        }
        if(set){
            if(k==='include'||k==='exclude'){b[k]=a;return}
            if(k==='automaticCenterOfMass'||k==='automaticInertiaTensor'){
                b[k==='automaticCenterOfMass'?'customCom':'customInertia']=!a;
                b.massDirty=true;return;
            }
            if(k==='iterations'||k==='velocityIterations'||k==='sleepThreshold'){
                if(!active)return;
                const root=current()?.group.root?.body||b;
                root[k]=k==='sleepThreshold'?Math.max(0,a):clamp(a,1,255);
                root.dirty=true;return;
            }else if(k==='mass'){
                if(!(a>0))return;
                b.mass=Math.max(.000001,a);
            }else if(k==='com'){b.com=copy(a);b.customCom=true}
            else if(k==='inertia'){
                if(a.x<0||a.y<0||a.z<0)return;
                b.customInertia=true;b.inertia=copy(a);
            }else if(k==='inertiaRotation'){b.customInertia=true;b.inertiaRotation=qnorm(a)}
            else if(k==='anchorPosition'||k==='anchorRotation'||k==='matchAnchors'){
                b[k]=k==='matchAnchors'?!!a:k==='anchorPosition'?copy(a):qnorm(a);
                match(n);
            }else if(k==='parentAnchorPosition'||k==='parentAnchorRotation'){
                b.matchAnchors=false;b[k]=k==='parentAnchorPosition'?copy(a):qnorm(a);
            }else if(k==='jointFriction'||k==='maxJointVelocity'){
                b[k]=Math.max(a,0);b.driveDirty=true;return;
            }else if(k==='immovable'){
                if(!active||parent(n))return;
                b[k]=!!a;
            }else if(typeof b[k]==='boolean')b[k]=!!a;
            else if(typeof b[k]==='number')b[k]=Math.max(0,a);
            else throw Error('Unknown articulation property '+k);
            b.dirty=true;return;
        }
        if(name==='ResetCenterOfMass'){b.massDirty=true;b.customCom=false;return}
        if(name==='ResetInertiaTensor'){b.massDirty=true;b.customInertia=false;return}
        if(name==='SnapAnchorToClosestContact'){snap(n,b);return}
        if(name.startsWith('Add')){
            if(active)addForce(n,b,name,a,p,t||0);
            return;
        }
        if(name.startsWith('GetAccumulated'))return wrench(b,a??S.time.fixedDeltaTime,name.endsWith('Torque'));
        if(name==='GetPointVelocity'||name==='GetRelativePointVelocity'){
            current();
            const r=name==='GetPointVelocity'?sub(a,center(n,b)):rotate(S.world(n).q,sub(a,b.com));
            return add(b.velocity,cross(b.angular,r));
        }
        if(name==='GetClosestPoint')return closest(n,a);
        const m=current();
        if(!m)return name==='IsSleeping'?0:name.startsWith('Get')?0:undefined;
        const g=m.group;
        if(name==='Sleep'||name==='WakeUp'){links.push(g,32,null,name==='Sleep');return}
        if(name==='IsSleeping')return +b.sleeping;
        if(name==='TeleportRoot'){
            if(!m.index)links.push(g,8,{p:a,q:qnorm(p)});
            return;
        }
        if(name==='PublishTransform'){links.apply(m);return}
        if(name==='GetDenseJacobian')return jacobian(links,m,a);
        if(name==='GetJointForcesForAcceleration'){
            const input=zeroes(g.columns);
            if(a.dofCount!==m.count)invalid('Wrong acceleration dimension');
            for(let i=0;i<m.count;i++)input[m.offset+i]=a[i];
            const values=links.derive(g,3,input);
            return reduced(Array.from(values.subarray(m.offset,m.offset+m.count)));
        }
        return jointList(links,m,name,a,p);
    }
    return {attach,snapshot,enable,remove,solver,call};
}
