// Each native tracking component belongs to a single running Lens. Saving
// is explicit. Dropping a component releases tracking without erasing data.
function polyLensAnchors(coords,child,open){
    let session=null,opening=null,closed=false;
    const trackers=new Set();
    function ensure(){
        if(closed)throw Error('Anchor session closed');
    }
    async function connect(){
        ensure();
        if(!session){
            if(!opening){
                const module=open();
                opening=Promise.resolve(module.openSession()).then(async s=>{
                    if(closed){await s.close();ensure()}
                    return session=s;
                }).finally(()=>{opening=null});
            }
            await opening;
        }
        ensure();
        return session;
    }
    function release(handle){
        if(!trackers.delete(handle))return;
        if(!isNull(handle.node))handle.node.destroy();
    }
    function attach(anchor){
        ensure();
        if(!anchor||typeof anchor.id!=='string'||!anchor.id)throw Error('Invalid anchor');
        const node=child(null,'PolySpecs anchor');
        try{
            // The Simulator exposes the component registry even when there
            // is no global JavaScript constructor named AnchorComponent.
            const tracker=node.createComponent('Component.AnchorComponent');
            tracker.anchor=anchor;
            const handle={node,tracker,anchor,id:anchor.id};
            trackers.add(handle);
            return handle;
        }catch(error){node.destroy();throw error}
    }
    async function create(pose){
        const matrix=coords.transform(pose);
        const current=await connect();
        ensure();
        return attach(await current.createWorldAnchor(matrix));
    }
    async function resolve(id){
        const current=await connect();
        ensure();
        return attach(await current.resolveAnchor(id));
    }
    async function save(handle){
        const current=await connect();
        if(!trackers.has(handle))throw Error('Anchor removed');
        await current.saveAnchor(handle.anchor);
        return handle.id;
    }
    async function erase(id){
        const current=await connect();
        const handle=Array.from(trackers).find(x=>x.id===id);
        const anchor=handle?.anchor||await current.resolveAnchor(id);
        ensure();
        await current.deleteAnchor(anchor);
    }
    function read(handle){
        if(!trackers.has(handle)||isNull(handle.node))return {state:'error'};
        const state=handle.tracker.state,states=AnchorModule.AnchorTrackingState;
        if(state===states.Tracking)return {state:'tracking',pose:coords.pose(handle.node.getTransform().getWorldTransform())};
        if(state===states.Lost)return {state:'lost'};
        if(state===states.Error)return {state:'error'};
        return {state:'pending'};
    }
    function close(){
        if(closed)return;
        closed=true;
        for(const handle of trackers)release(handle);
        if(session){
            try{Promise.resolve(session.close()).catch(()=>{})}catch{}
            session=null;
        }
    }
    return {create,resolve,save,erase,read,release,close};
}
function polyOpenLensAnchors(coords,child){
    let module;
    try{module=require('LensStudio:AnchorModule')}catch{return null}
    return module&&typeof module.openSession==='function'?polyLensAnchors(coords,child,()=>module):null;
}
