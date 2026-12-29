// Physics.ContactEvent observes the native contact stream before Unity
// messages. Only subscribers pay for detailed packets or array views.
function polyContactEvents(M,S){
    const {v,copy,add}=M,B=S.buffers;
    const header='ContactPairHeader',pair='ContactPair',point='ContactPairPoint';
    const none=0xffffffff;
    let subscribers=null;
    const interested=(node,stay)=>node&&node.scripts.some(script=>{
        if(script.$dead||script.$dying)return false;
        const methods=S.doc.types?.[script.$type];
        return methods&&(Number.isInteger(methods.OnCollisionStay)||!stay&&
            (Number.isInteger(methods.OnCollisionEnter)||Number.isInteger(methods.OnCollisionExit)));
    });
    function receives(shape,phase){
        return shape.source.provides||interested(shape.n,phase===1)||
            shape.owner!==shape.n&&interested(shape.owner,phase===1);
    }
    const edits=S.doc.contactEvents.modifySize?polyContactEdits(M,S,body,entity):null;
    const zero=type=>{
        if(type.startsWith('Modifiable'))return edits.zero(type);
        if(type===header)return {$type:header,$struct:true,pairs:[],body:null,otherBody:null,
            bodyLinearVelocity:v(),bodyAngularVelocity:v(),otherBodyLinearVelocity:v(),otherBodyAngularVelocity:v()};
        if(type===pair)return {$type:pair,$struct:true,points:[],collider:null,otherCollider:null,phase:-1,impulseSum:v()};
        return {$type:point,$struct:true,position:v(),normal:v(),impulse:v(),separation:0,face:none};
    };
    const vec=(a,i)=>v(a[i],a[i+1],a[i+2]);
    function body(x){
        return x.owner&&(S.component(x.owner,'Rigidbody')||S.component(x.owner,'ArticulationBody'))||null;
    }
    function entity(c){
        return c?S.entityId(c):{$type:'EntityId',$struct:true,[S.doc.entityBits===64?'m_rawData':'m_Data']:0};
    }
    function ref(items,i){
        if(!Number.isInteger(i)||i<0||i>=items.length)
            throw S.exception('Invalid contact index.','System.IndexOutOfRangeException');
        return S.ref(items,i);
    }
    function call(type,name,target,args){
        const [a]=args;
        if(type==='ModifiableContactPair'||type==='Physics'&&name.includes('ContactModify'))
            return edits.call(type,name,target,args);
        if(type==='Physics'){
            subscribers=S.combine(subscribers,a,name==='remove_ContactEvent');
            return;
        }
        const x=S.get(target);
        if(x.frame&&!x.frame.live)
            throw S.exception('The physics scene has already simulated again.','System.ObjectDisposedException');
        switch(name){
            case 'GetContactPair':return ref(x.pairs,a);
            case 'GetContactPoint':return ref(x.points,a);
            case 'GetContactPointFaceIndex':return x.points[a]?.face??none;
            case 'CopyToNativeArray':{
                B.check(a,true);
                if(B.count(a)<x.points.length)
                    throw S.exception('The buffer must fit every contact point.','System.ArgumentException');
                for(let i=0;i<x.points.length;i++)B.put(a,i,x.points[i]);
                return;
            }
        }
        // Unity also exposes obsolete capitalized property aliases.
        const k=name[4].toLowerCase()+name.slice(5);
        switch(k){
            case 'pairCount':return x.pairs.length;
            case 'contactCount':return x.points.length;
            case 'isCollisionEnter':return +(x.phase===0);
            case 'isCollisionStay':return +(x.phase===1);
            case 'isCollisionExit':return +(x.phase===2);
        }
        if(k.endsWith('EntityId'))return entity(x[k.slice(0,-8)]);
        if(k.endsWith('InstanceID')){
            const c=x[k.slice(0,-10)];
            return c?S.identity(c):0;
        }
        return copy(x[k]);
    }
    // Local scenes run independently. A read-only native array expires on
    // the next Run stage in its own world. Explicit point copies live on.
    function stream(key,send,byId,faceIds){
        let storage,frame,details=new Float32Array(0);
        function expire(){
            if(!storage)return;
            frame.live=storage.live=false;
            storage.data=null;
            frame=storage=null;
        }
        function face(a,b,index){
            if(index<0)return none;
            const source=b.b.surface&&!b.b.surface.model.convex?b:a;
            const model=source.b.surface?.model;
            if(!model||model.convex||model.grid)return none;
            const slot=faceIds.get(source.pose[11])?.[index];
            return slot===undefined?none:model.indices[slot+3]>>>0;
        }
        function read(count){
            if(!count||!subscribers&&!S.doc.contactEvents.motion)return;
            const size=count*15;
            if(details.length<size)details=new Float32Array(size);
            if(send([22],details)!==size)throw Error('Incomplete PhysX contact metadata');
            return details;
        }
        function release(){
            expire();
            details=new Float32Array(0);
        }
        function publish(count,hits){
            if(!subscribers||!count)return;
            const groups=new Map(),rows=[];
            frame={$type:'$ContactFrame',live:true};
            for(let i=0,j=0;i<13*count;i+=13,j+=15){
                const phase=hits[i+2],id=details[j];
                if(phase>2||!id)continue;
                const left=byId.get(hits[i]),right=byId.get(hits[i+1]);
                if(!left||!right)continue;
                const a=left.b,b=right.b;
                if(!receives(a,phase)&&!receives(b,phase))continue;
                let group=groups.get(id);
                if(!group){
                    group={$type:header,$struct:true,frame,pairs:[],body:body(a),otherBody:body(b),
                        bodyLinearVelocity:vec(details,j+3),bodyAngularVelocity:vec(details,j+6),
                        otherBodyLinearVelocity:vec(details,j+9),otherBodyAngularVelocity:vec(details,j+12)};
                    rows.push(group);groups.set(id,group);
                }
                const collider=a.source.component,otherCollider=b.source.component;
                let entry=group.pairs[group.pairs.length-1];
                if(!entry||entry.collider!==collider||entry.otherCollider!==otherCollider||entry.phase!==phase){
                    entry={$type:pair,$struct:true,frame,points:[],phase,collider,otherCollider,impulseSum:v()};
                    group.pairs.push(entry);
                }
                if(details[j+1]){
                    const impulse=vec(hits,i+9);
                    entry.points.push({$type:point,$struct:true,position:vec(hits,i+3),normal:vec(hits,i+6),
                        impulse,separation:hits[i+12],face:face(left,right,details[j+2])});
                    entry.impulseSum=add(entry.impulseSum,impulse);
                }
            }
            if(!rows.length)return;
            const input=B.borrow(rows,S.doc.contactEvents.headerSize);
            storage=input.block;
            const view=B.call(input.$type,'AsReadOnly',input,[]);
            try{S.broadcast(subscribers,[S.scenePhysics.spatial(key),view])}
            catch(e){S.reportCallback(e,'Physics.ContactEvent')}
        }
        return {expire,release,read,publish,modify:edits?.connect(key,byId,face)};
    }
    return {zero,call,stream};
}
