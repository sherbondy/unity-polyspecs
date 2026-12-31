// A 2D world belongs to one scene. A 3D world can be shared by multiple
// additive loads. A queued load owns a reference from request to activation,
// even if a Single transition unloads the scene which created the world.
function polyScenePhysics(S){
    const P=S.physics,versions=[1],free=[],planar=new Set(),worlds=new Map();
    let scoped=null;
    const handle=(two,domain=0,index=0,version=1)=>two?
        {$type:'PhysicsScene2D',$struct:true,domain}:{$type:'PhysicsScene',$struct:true,domain,index,version};
    const defaults=[handle(false),handle(true)],registered=new WeakSet();
    function valid(h,two){
        if(!h)return false;
        if(!h.domain)return two||h.version===1&&!h.index;
        if(two)return planar.has(h.domain);
        const live=worlds.get(h.domain)?.scene;
        return !!live&&live.version===h.version&&live.index===h.index;
    }
    function retain(h){
        if(h?.domain)worlds.get(h.domain).refs++;
        return h;
    }
    function drop(h){
        if(!h?.domain)return;
        const world=worlds.get(h.domain);
        if(!world||!valid(h,false)||--world.refs)return;
        worlds.delete(h.domain);
        P.release(h.domain,2);
        free.push(h.index);
    }
    function scope(name,target,args){
        const type='PhysicsSceneLoadScope',h=args[0];
        if(name==='.ctor'){
            if(scoped||!valid(h,false))throw S.exception(
                'Unable to push a new PhysicsSceneLoadScope. A previous scope has not been disposed yet or the handle is invalid.',
                'System.InvalidOperationException');
            scoped=retain({...h});
            const value={$type:type,$struct:true,scene:{...h}};
            if(target?.$ref)S.write(target,value);
            return value;
        }
        const value=S.get(target),scene=value?.scene;
        if(name==='get_scene')return {...(scene||S.zero('PhysicsScene'))};
        if(scoped&&scene&&scoped.domain===scene.domain&&scoped.version===scene.version){
            drop(scoped);
            scoped=null;
        }
        // Dispose mutates this struct instance. Copies keep the original
        // handle. A failed constructor must never pop another scope.
        if(value){
            value.scene=S.zero('PhysicsScene');
            if(target?.$ref)S.write(target,value);
        }
    }
    function capture(mode){
        if(mode&~3)throw S.exception('Unknown local physics mode','System.ArgumentException');
        if(scoped?.domain&&!(mode&2))return retain(scoped);
    }
    function open(scene,mode,shared){
        if(mode&~3)throw S.exception('Unknown local physics mode','System.ArgumentException');
        const key=scene.handle;registered.add(scene);
        if(mode&1){scene.local2D=handle(true,key);planar.add(key)}
        if(mode&2){
            const index=free.pop()??versions.length;
            versions[index]=(versions[index]||0)+1;
            scene.local3D=handle(false,key,index,versions[index]);
            worlds.set(key,{scene:scene.local3D,refs:1});
        }else if(shared)scene.local3D=shared;
    }
    function release(scene){
        if(!registered.delete(scene))return;
        if(planar.delete(scene.handle))P.release(scene.handle,1);
        drop(scene.local3D);
    }
    function get(scene,two){
        if(!scene?.loaded)throw S.exception('The scene is invalid','System.ArgumentException');
        return {...(scene[two?'local2D':'local3D']||defaults[+two])};
    }
    function call(type,name,x,args,flags,dispatch){
        const two=type.endsWith('2D'),[a,b,c]=args;
        if(name==='get_defaultPhysicsScene')return {...defaults[+two]};
        if(type.startsWith('PhysicsSceneExtensions'))return get(a,two);
        const op=name==='op_Equality'||name==='op_Inequality',h=op?a:x,key=h?.domain||0;
        const index=h?.index||0,version=h?.version||0;
        switch(name){
            case 'ToString':return two?'('+key+')':'PhysicsScene(Index: '+index+', Version: '+version+')';
            case 'GetHashCode':return two?key:Math.imul(index,397)^version;
            case 'Equals':case 'op_Equality':case 'op_Inequality':{
                const other=op?b:a;
                const same=other?.$type===type&&(other.domain||0)===key&&(two||((other.version||0)===version&&(other.index||0)===index));
                return +(same===(name!=='op_Inequality'));
            }
            case 'IsValid':return +valid(h,two);
        }
        if(!valid(h,two))throw S.exception('The physics scene is invalid','System.InvalidOperationException');
        if(name==='IsEmpty'){
            for(const n of S.physical)if(P.domain(n,two)===key&&S.active(n)&&
                (n.body&&!!n.body.d2===two&&n.body.simulated!==false||n.shapes?.some(s=>!!s.d2===two&&s.enabled)))return 0;
            return 1;
        }
        if(two){
            if(name==='Simulate')return P.simulate(a,b??-1,key);
            if(name.startsWith('get_subStep'))return P.substeps(key)[name.slice(4)];
            return P.query(key,()=>S.queries2D.call(type,name,h,args,flags));
        }
        switch(name){
            case 'ReleaseLastSimulationStepBuffers':return P.releaseResults(key);
            case 'Simulate':case 'RunSimulationStages':
                if(key||P.spatialSettings.simulationMode===2)P.simulate3D(a,key,b,c);
                return;
            case 'InterpolateBodies':case 'ResetInterpolationPoses':
                if(key)P.interpolate(key,name==='ResetInterpolationPoses');
                return;
        }
        // Scene queries reuse the Physics overloads, including the out
        // parameter and caller-owned non-allocating hit buffers.
        const bounded=args.some(Array.isArray);
        // The three-argument scene overload uses DefaultRaycastLayers.
        // Physics.OverlapBoxNonAlloc instead includes Ignore Raycast.
        if(name==='OverlapBox'&&args.length===3)args=[...args,undefined,-5,0];
        return P.query(key,()=>dispatch('Physics',name+(bounded?'NonAlloc':''),null,args));
    }
    const spatial=key=>({...key?worlds.get(key).scene:defaults[0]});
    return {open,release,scope,capture,drop,call,spatial};
}
