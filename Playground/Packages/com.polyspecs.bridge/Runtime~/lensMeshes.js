// Bind the World Mesh render asset once, and only enable reconstruction
// while an XR mesh client is running. No camera images leave the device.
function polyLensMeshes(M,coords,script,device,log){
    const mesh=script.environment,provider=mesh?.control;
    const hooks=[];
    let active=false,prior=null,closed=false,failed=false,reported=false;
    let dirty=true,reset=false,seen=false,width=0,count=0,after=-1;
    const available=()=>{
        try{return !!provider&&!closed&&!failed&&
            typeof mesh.getVertexDataForAttribute==='function'&&typeof mesh.getIndexBuffer==='function'&&
            device.worldTrackingCapabilities?.sceneReconstructionSupported===true}
        catch{return false}
    };
    function report(message){
        if(!reported){reported=true;log('World Mesh: '+message)}
    }
    function listen(kind,fn){
        const hook=script.createEvent(kind);
        hooks.push(hook);hook.bind(fn);
    }
    function stop(){
        active=false;
        for(const hook of hooks)try{script.removeEvent(hook)}catch{}
        hooks.length=0;
        if(!prior)return;
        // A second Lens script may also be observing the environment.
        try{if(provider.useNormals===true)provider.useNormals=prior.normals}catch{}
        try{if(provider.enableWorldMeshesTracking===true)provider.enableWorldMeshesTracking=prior.asset}catch{}
        try{if(device.worldOptions.enableWorldMeshesTracking===true)
            device.worldOptions.enableWorldMeshesTracking=prior.world}catch{}
        prior=null;
    }
    function configure(on){
        if(!on){stop();return true}
        if(active)return true;
        if(!available())return false;
        try{
            const options=device.worldOptions;
            prior={world:options.enableWorldMeshesTracking,asset:provider.enableWorldMeshesTracking,
                normals:provider.useNormals};
            const change=()=>{dirty=true};
            for(const kind of ['Added','Updated','Removed'])listen('WorldTrackingMeshes'+kind+'Event',change);
            listen('WorldTrackingResetEvent',()=>{reset=true});
            if(!prior.world)options.enableWorldMeshesTracking=true;
            if(!prior.normals)provider.useNormals=true;
            if(!prior.asset)provider.enableWorldMeshesTracking=true;
            active=true;dirty=true;after=-1;
            return true;
        }catch(e){stop();failed=true;report('could not start reconstruction: '+e);return false}
    }
    function empty(){
        const before=seen;
        seen=false;width=count=0;
        return before?null:undefined;
    }
    function scan(time){
        if(!active)return;
        if(reset){reset=false;dirty=true;after=-1;return empty()}
        if(time<after)return;
        after=time+.125;
        try{
            const n=provider.vertexCount,f=provider.faceCount;
            if(!dirty&&n===width&&f===count)return;
            if(!n||!f){dirty=false;return empty()}
            if(n>262144||f>524288){
                report('geometry exceeds the readable mesh budget');return empty();
            }
            if(typeof MeshTopology!=='undefined'&&mesh.topology!==MeshTopology.Triangles){
                report('unsupported render topology');return empty();
            }
            const p=mesh.getVertexDataForAttribute('position'),ix=mesh.getIndexBuffer();
            // The producer can roll over while the two buffers are copied.
            // Drop this snapshot rather than joining unrelated revisions.
            if(n!==provider.vertexCount||f!==provider.faceCount){dirty=true;return}
            if(!p||!ix||p.length!==n*3||ix.length!==f*3){
                report('world geometry is not readable on this device');
                dirty=true;return empty();
            }
            let normals=null;
            if(provider.useNormals)try{normals=mesh.getVertexDataForAttribute('normal')}catch{}
            const origin=coords.from(new vec3(0,0,0));
            const axis=(x,y,z)=>M.scale(M.sub(coords.from(new vec3(x,y,z)),origin),.01);
            const basis={origin,x:axis(100,0,0),y:axis(0,100,0),z:axis(0,0,100)};
            dirty=false;seen=true;width=n;count=f;
            return {positions:p,indices:ix,normals,basis};
        }catch(e){
            report('failed to read world geometry: '+e);
            dirty=true;return empty();
        }
    }
    return {get available(){return available()},configure,scan,reset(){reset=true},
        close(){closed=true;stop()}};
}
