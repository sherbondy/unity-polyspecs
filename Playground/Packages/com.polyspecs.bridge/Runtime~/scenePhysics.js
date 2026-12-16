// Unity creates each local physics scene independently. The other dimension
// of an additive scene may still share the default world. A value copied out
// of a Scene stays invalid after unload, even when its 3D slot is recycled.
function polyScenePhysics(S){
    const P=S.physics,versions=[1],free=[],byKey=new Map();
    const handle=(two,domain=0,index=0,version=1)=>two?
        {$type:'PhysicsScene2D',$struct:true,domain}:{$type:'PhysicsScene',$struct:true,domain,index,version};
    const defaults=[handle(false),handle(true)];
    function open(scene,mode){
        if(mode&~3)throw S.exception('Unknown local physics mode','System.ArgumentException');
        const key=scene.handle;
        if(mode&1)scene.local2D=handle(true,key);
        if(mode&2){
            const index=free.pop()??versions.length;
            versions[index]=(versions[index]||0)+1;
            scene.local3D=handle(false,key,index,versions[index]);
        }
        byKey.set(key,scene);
    }
    function release(scene){
        if(!byKey.delete(scene.handle))return;
        P.release(scene.handle);
        if(scene.local3D)free.push(scene.local3D.index);
    }
    function get(scene,two){
        if(!scene?.loaded)throw S.exception('The scene is invalid','System.ArgumentException');
        return {...(scene[two?'local2D':'local3D']||defaults[+two])};
    }
    function valid(h,two){
        if(!h)return false;
        if(!h.domain)return two||h.version===1&&!h.index;
        const scene=byKey.get(h.domain);
        return two?!!scene?.local2D:!!scene?.local3D&&scene.local3D.version===h.version;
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
            if(name==='Simulate')return P.simulate(a,b,key);
            if(name.startsWith('get_subStep'))return P.substeps(key)[name.slice(4)];
            return P.query(key,()=>S.queries2D.call(type,name,h,args,flags));
        }
        switch(name){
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
        return P.query(key,()=>dispatch('Physics',name+(bounded?'NonAlloc':''),null,args));
    }
    return {open,release,call};
}
