// PhysX invokes this synchronously during narrow phase and CCD, before it
// solves constraints. C# struct copies share a short-lived manifold. A
// contact point or mass edit is visible to the next subscriber immediately.
function polyContactEdits(M,S,body,entity){
    const {v,q,copy}=M,B=S.buffers,handlers=[null,null];
    const pair='ModifiableContactPair',mass='ModifiableMassProperties';
    const scales=['inverseMassScale','inverseInertiaScale','otherInverseMassScale','otherInverseInertiaScale'];
    const offsets={Point:0,Normal:3,Separation:6,TargetVelocity:7,MaxImpulse:10,
        Bounciness:11,StaticFriction:12,DynamicFriction:13,FaceIndex:14};
    const vec=(a,k)=>v(a[k],a[k+1],a[k+2]),quat=(a,k)=>q(a[k],a[k+1],a[k+2],a[k+3]);
    const scalar=(x,min=-1e7,max=1e7)=>{
        if(!Number.isFinite(x)||x<min||x>max)
            throw S.exception('Invalid contact value.','System.ArgumentOutOfRangeException');
        return x;
    };
    function zero(type){
        if(type===mass)return {$type:mass,$struct:true,inverseMassScale:0,inverseInertiaScale:0,
            otherInverseMassScale:0,otherInverseInertiaScale:0};
        return {$type:pair,$struct:true,position:v(),otherPosition:v(),rotation:q(0,0,0,0),otherRotation:q(0,0,0,0),
            bodyVelocity:v(),otherBodyVelocity:v(),bodyAngularVelocity:v(),otherBodyAngularVelocity:v(),contactCount:0};
    }
    function call(type,name,target,args){
        const [i,val]=args;
        if(type==='Physics'){
            const pass=+name.endsWith('CCD');
            handlers[pass]=S.combine(handlers[pass],i,name.startsWith('remove_'));
            return;
        }
        const x=S.get(target),frame=x.frame;
        if(frame&&!frame.live)throw S.exception('The contact modification callback has ended.','System.ObjectDisposedException');
        const a=frame?.data;
        if(name==='get_massProperties'){
            const r=zero(mass);
            if(a)for(let k=0;k<4;k++)r[scales[k]]=a[x.offset-4+k];
            return r;
        }
        if(name==='set_massProperties'){
            if(!a)throw S.exception('No contact manifold.','System.InvalidOperationException');
            const fields=scales.map(key=>scalar(i[key],0,1e8));
            a.set(fields,x.offset-4);frame.dirty=true;
            return;
        }
        if(name.startsWith('get_')){
            const key=name.slice(4);
            if(key.endsWith('EntityId'))return entity(x[key.slice(0,-8)]);
            if(key.endsWith('InstanceID')){
                const c=x[key.slice(0,-10)];
                return c?S.identity(c):0;
            }
            return copy(x[key]);
        }
        if(!Number.isInteger(i)||i<0||i>=x.contactCount)
            throw S.exception('Invalid contact point index.','System.IndexOutOfRangeException');
        const start=x.offset+15*i;
        if(name==='IgnoreContact'){
            a[start+10]=0;frame.dirty=true;
            return;
        }
        const field=name.slice(3),k=start+offsets[field];
        const triple=field==='Point'||field==='Normal'||field==='TargetVelocity';
        if(name.startsWith('Get')){
            if(field==='FaceIndex')return a[k]>>>0;
            return triple?vec(a,k):a[k];
        }
        if(triple){
            const u=scalar(val.x),w=scalar(val.y),z=scalar(val.z);
            if(field==='Normal'&&Math.abs(u*u+w*w+z*z-1)>=.001)
                throw S.exception('A contact normal must have unit length.','System.ArgumentException');
            a[k]=u;a[k+1]=w;a[k+2]=z;
        }else if(field==='MaxImpulse')a[k]=scalar(val,0,3.4028234663852886e38);
        else if(field==='Separation')a[k]=scalar(val,-1e8,1e8);
        else a[k]=scalar(val,0,field==='Bounciness'?1:1e5);
        frame.dirty=true;
    }
    function connect(key,byId,face){
        let data;
        function dispatch(){
            const used=data[0],count=data[1],pass=data[2],fn=handlers[pass];
            if(!fn)return 0;
            if(used>data.length||used<3||count<1||count>(used-3)/33)return -1;
            const rows=[],frame={$type:'$ContactEdits',live:true,data,dirty:false};
            let k=3;
            for(let n=0;n<count;++n){
                if(k+33>used)return -1;
                const left=byId.get(data[k]),right=byId.get(data[k+1]),size=data[k+2],offset=k+33;
                if(!left||!right||!Number.isInteger(size)||size<0||offset+size*15>used)return -1;
                rows.push({$type:pair,$struct:true,frame,offset,contactCount:size,
                    collider:left.b.source.component,otherCollider:right.b.source.component,
                    body:body(left.b),otherBody:body(right.b),
                    position:vec(data,k+3),rotation:quat(data,k+6),
                    otherPosition:vec(data,k+10),otherRotation:quat(data,k+13),
                    bodyVelocity:vec(data,k+17),bodyAngularVelocity:vec(data,k+20),
                    otherBodyVelocity:vec(data,k+23),otherBodyAngularVelocity:vec(data,k+26)});
                k=offset+size*15;
                for(let j=offset+14;j<k;j+=15){
                    const id=face(left,right,data[j]);
                    data[j]=id===0xffffffff?-1:id;
                }
            }
            if(k!==used)return -1;
            const view=B.borrow(rows,S.doc.contactEvents.modifySize);
            try{
                S.broadcast(fn,[S.scenePhysics.spatial(key),view]);
                return +frame.dirty;
            }catch(e){
                S.reportCallback(e,pass?'Physics.ContactModifyEventCCD':'Physics.ContactModifyEvent');
                return 0;
            }finally{
                view.block.live=frame.live=false;
                view.block.data=frame.data=null;
            }
        }
        // No callback buffer or JS reentry when a project has no listeners.
        return (run,input,output)=>{
            if(!handlers[0]&&!handlers[1])return run(input,output);
            data??=new Float32Array(16384);
            return run(input,output,data.buffer,dispatch);
        };
    }
    return {zero,call,connect};
}
