// XRMeshSubsystem supplies immutable observations, shared with the installed
// AR Foundation manager and with games using UnityEngine.XR directly.
// Snap exposes one combined render mesh, not a readable buffer per TrackedMesh.
function polyARMeshes(M,S,context){
    const {v,q,sub,dot,cross,copy,scale}=M;
    const {value,array}=context.values;
    const host=context.host.meshes;
    const type='XR.XRMeshSubsystem',description=type+'Descriptor';
    const descriptor={$type:description,id:'PolySpecs-Mesh'};
    const supported=()=>host&&host.available!==false&&!closed;
    let service=null,enabled=false,closed=false,serial=0,stamp=0,record=null,job=null;
    let changed=false,transformChanged=false,removed=null,callbacks=[];
    const owns=x=>x===descriptor||x?.m_SubsystemDescriptor===descriptor;
    function matches(x,query){
        if(!owns(x))return false;
        if(query===x.$type)return true;
        if(x===descriptor)return query==='ISubsystemDescriptor'||query==='IntegratedSubsystemDescriptor'||
            query==='IntegratedSubsystemDescriptor`1'||query==='IntegratedSubsystemDescriptor`1<'+type+'>';
        return query==='ISubsystem'||query==='IntegratedSubsystem'||query==='IntegratedSubsystem`1'||
            query==='IntegratedSubsystem`1<'+description+'>';
    }
    function create(){
        if(!supported())return null;
        return service??={$type:type,m_SubsystemDescriptor:descriptor,subsystemDescriptor:descriptor,
            running:false,meshDensity:.5};
    }
    if(supported())create();
    function discover(query,list,descriptors){
        const x=descriptors?descriptor:service;
        if(supported()&&x&&(!query||matches(x,query)))S.collections.addList(list,x);
    }
    const running=()=>!!service?.running&&enabled&&supported();
    // These are actual managed value types. Use the same storage as Unity's
    // player module, including the two UInt64s reinterpreted as TrackableId.
    const meshId=n=>value('XR.MeshId',{m_SubId1:n,m_SubId2:0});
    const number=x=>typeof x==='number'?x:x?.hi===0?x.lo:NaN;
    const current=id=>!!record&&number(id?.m_SubId1)===record.serial&&number(id?.m_SubId2)===0;
    const empty=()=>({position:v(),rotation:q(),scale:v(1,1,1)});
    const field=key=>'<'+key+'>k__BackingField';
    const info=(id,state)=>value('XR.MeshInfo',{[field('MeshId')]:meshId(id),
        [field('ChangeState')]:state,[field('PriorityHint')]:0});
    const placed=(type,id,time,pose)=>value(type,{[field('MeshId')]:copy(id),[field('Timestamp')]:time,
        [field('Position')]:copy(pose.position),[field('Rotation')]:copy(pose.rotation),[field('Scale')]:copy(pose.scale)});
    function finish(request,status,attributes=0){
        if(request===job)job=null;
        if(!request.callback)return;
        const result=placed('XR.MeshGenerationResult',request.id,status?0:request.stamp,empty());
        result[field('Mesh')]=request.mesh;
        result[field('MeshCollider')]=request.collider;
        result[field('Status')]=status;
        result[field('Attributes')]=attributes;
        callbacks.push([request.callback,result]);
    }
    function retire(){
        if(job)finish(job,3); // Canceled
        if(record?.reported)removed=record.serial;
        record=null;changed=transformChanged=false;
    }
    function reset(){
        retire();
        host?.reset?.();
    }
    function configure(want){
        if(!want&&job)finish(job,3);
        if(enabled===want)return;
        enabled=want&&host.configure(true)!==false;
        if(!want)host?.configure(false);
    }
    function pause(){configure(false)}
    function close(){
        if(closed)return;
        closed=true;pause();retire();host?.close?.();
        service=null;callbacks=[];
    }
    function poll(){
        const data=host.scan(S.time.unscaledTime);
        if(data===undefined)return; // No new observation this frame.
        if(data===null){retire();return}
        if(data.reset)retire();
        if(!record){
            record={serial:++serial,reported:false};
            transformChanged=true;
        }
        stamp=Math.max(stamp+1,Math.floor(S.time.unscaledTime*1e9));
        record.data=data;record.stamp=stamp;changed=true;
    }
    function infos(out){
        if(!out)throw S.exception('Expected a mesh info list','System.ArgumentNullException');
        S.collections.call('System.Collections.Generic.List`1','Clear',out,[]);
        if(!running())return 0;
        if(removed!==null){S.collections.addList(out,info(removed,2));removed=null}
        if(record){
            S.collections.addList(out,info(record.serial,record.reported?(changed?1:3):0));
            record.reported=true;changed=false;
        }
        return 1;
    }
    function transforms(allocator){
        // The aggregate is baked in session coordinates. Its transform is
        // identity, even with ConsumeTransform. A geometry edit is not a move.
        const type='XR.MeshTransform';
        const rows=running()&&record&&transformChanged?
            [placed(type,meshId(record.serial),record.stamp,empty())]:[];
        const initial=placed(type,meshId(0),0,{position:v(),rotation:q(0,0,0,0),scale:v()});
        const list=array(rows,allocator,initial,64);
        if(rows.length)transformChanged=false;
        return list;
    }
    function generate([id,mesh,collider,flags,callback]){
        if(!mesh)throw S.exception('Expected a mesh','System.ArgumentNullException');
        const next={id:copy(id),mesh,collider:collider||null,callback,flags,stamp:record?.stamp};
        if(!current(id))return finish(next,1); // InvalidMeshId
        if(!running())return finish(next,3);
        if(job)return finish(next,2); // GenerationAlreadyInProgress
        // Pin this revision. A later update can replace record.data during
        // the copy without joining two reconstructions into a torn mesh.
        job=next;job.source=record.data;
    }
    function setup(j){
        const data=j.source,p=data.positions,indices=data.indices;
        const n=p?.length/3;
        if(!Number.isInteger(n)||n<3||n>262144||!indices?.length||indices.length%3||
            indices.length>1572864)throw Error('invalid reconstruction size');
        const {origin,x,y,z}=data.basis;
        const T=S.locomotion?.main();
        const root=T&&S.locomotion.trackables(T);
        const point=(p,dir)=>root?S.unityProject(root,p,true,dir):p;
        // Project the basis once. The normal matrix is the inverse transpose
        // of the linear transform, including a nonuniform XR Origin scale.
        const o=point(origin,false),a=point(x,true),b=point(y,true),c=point(z,true);
        const det=dot(a,cross(b,c));
        if(!Number.isFinite(det)||Math.abs(det)<1e-20)throw Error('invalid tracking transform');
        const normal=(a,b)=>scale(cross(a,b),1/det);
        const normals=(j.flags&1)&&data.normals?.length===n*3;
        j.basis={o,a,b,c,flip:det<0,d:normal(b,c),e:normal(c,a),f:normal(a,b)};
        j.pos=0;j.face=0;
        j.points=new Array(n);j.normals=normals?new Array(n):null;
        j.indices=new Array(indices.length);
        j.lo=v(Infinity,Infinity,Infinity);j.hi=v(-Infinity,-Infinity,-Infinity);
    }
    function advance(j){
        if(j.mesh.$dead||j.collider?.$dead||j.collider?.$node?.dead)return finish(j,3);
        if(!j.points)setup(j);
        const {a,b,c,o,d,e,f,flip}=j.basis,{positions:p,normals:r,indices:ix}=j.source;
        const lo=j.lo,hi=j.hi,n=j.points.length;
        const stop=Math.min(n,j.pos+3072);
        for(;j.pos<stop;j.pos++){
            const k=j.pos*3,x=p[k],y=p[k+1],z=p[k+2];
            const X=Math.fround(o.x+a.x*x+b.x*y+c.x*z);
            const Y=Math.fround(o.y+a.y*x+b.y*y+c.y*z);
            const Z=Math.fround(o.z+a.z*x+b.z*y+c.z*z);
            if(!Number.isFinite(X+Y+Z))throw Error('invalid world vertex');
            j.points[j.pos]=v(X,Y,Z);
            lo.x=Math.min(lo.x,X);lo.y=Math.min(lo.y,Y);lo.z=Math.min(lo.z,Z);
            hi.x=Math.max(hi.x,X);hi.y=Math.max(hi.y,Y);hi.z=Math.max(hi.z,Z);
            if(j.normals){
                const i=r[k],l=r[k+1],m=r[k+2];
                const u=d.x*i+e.x*l+f.x*m,w=d.y*i+e.y*l+f.y*m,h=d.z*i+e.z*l+f.z*m;
                const len=Math.sqrt(u*u+w*w+h*h);
                if(len>1e-12&&Number.isFinite(len))j.normals[j.pos]=v(Math.fround(u/len),Math.fround(w/len),Math.fround(h/len));
                else j.normals=null;
            }
        }
        for(const end=Math.min(ix.length,j.face+18432);j.face<end;j.face+=3){
            const k=j.face,u=ix[k],w=ix[k+1],h=ix[k+2];
            if(!(u>=0&&u<n&&w>=0&&w<n&&h>=0&&h<n&&(u|0)===u&&(w|0)===w&&(h|0)===h))
                throw Error('world index outside vertex buffer');
            j.indices[k]=u;j.indices[k+1]=flip?h:w;j.indices[k+2]=flip?w:h;
        }
        if(j.pos<n||j.face<ix.length)return;
        const data=S.meshes.create();
        data.vertexCount=n;data.format=n>65535?1:0;data.vertices=j.points;
        data.normals=j.normals||[];data.parts[0].indices=j.indices;
        data.bounds=S.meshes.bounds(scale(M.add(lo,hi),.5),sub(hi,lo));
        S.meshes.replace(j.mesh,data,j.collider);
        finish(j,0,j.normals?1:0);
    }
    function tick(active){
        configure(!!service?.running&&active&&!!supported());
        if(running()){
            poll();
            if(job)try{advance(job)}catch(e){
                S.adapter.log?.('XR mesh generation: '+String(e.message||e));
                finish(job,4);
            }
        }
        if(callbacks.length){
            const list=callbacks;callbacks=[];
            for(const [fn,result] of list)S.broadcast(fn,[result]);
        }
    }
    function call(x,name,args){
        if(x===descriptor){
            if(name==='get_id')return descriptor.id;
            if(name==='Create')return create();
        }
        if(name==='get_running')return +(x===service&&running());
        if(x!==service){
            if(name==='Stop'||name==='Destroy')return;
            throw S.exception('The XR mesh subsystem was destroyed','System.InvalidOperationException');
        }
        switch(name){
            case 'get_SubsystemDescriptor':case 'get_subsystemDescriptor':return descriptor;
            case 'Start':service.running=true;configure(!!supported()&&!S.paused&&context.available());return;
            case 'Stop':service.running=false;pause();return;
            case 'Destroy':pause();retire();service.running=false;service=null;removed=null;return;
            case 'get_meshDensity':return x.meshDensity;
            case 'set_meshDensity':x.meshDensity=args[0];return;
            case 'TryGetMeshInfos':return infos(args[0]);
            case 'GenerateMeshAsync':return generate(args);
            case 'GetUpdatedMeshTransforms':return transforms(args[0]);
            // Snap's per-vertex last-face label cannot faithfully describe
            // submesh boundaries. Never manufacture face classifications.
            case 'get_submeshClassificationEnabled':case 'SetBoundingVolume':return 0;
            case 'set_submeshClassificationEnabled':return;
            case 'TryGetSubmeshClassifications':
                S.write(args[2],0);
                for(const dst of [args[3],args[4]])S.write(dst,S.zero('Unity.Collections.NativeArray`1'));
                return 0;
        }
        throw Error(type+'.'+name);
    }
    return {call,owns,discover,matches,tick,pause,reset,close};
}
