// UI Toolkit world-space picking and tracked InputForUI devices.
function polyPanelWorld(M,S){
    const {v,v2,q,add,sub,scale,len,unit,rotate}=M;
    const configs=new Set(),managers=new Set(),states=new Map(),pointers=new Map();
    const prefix='UIElements.',type=prefix+'PanelInputConfiguration';
    const live=c=>c&&c.$enabled&&!c.$dead&&S.active(c.$node);
    function current(){
        let active=null;
        for(const c of configs)if(live(c)){
            if(!active)active=c;else c.$enabled=false;
        }
        return active;
    }
    function attach(n,o){
        const c=n.components[type]||S.attach(n,type);
        c.$enabled=o.active!==false;
        c.processWorldSpaceInput=+(o.enabled!==false);
        c.interactionLayers=o.layers??-1;c.maxInteractionDistance=o.range??Infinity;
        c.panelInputRedirection=o.redirection??0;
        c.autoCreatePanelComponents=+(o.create!==false);
        c.defaultEventCameraIsMainCamera=+(o.main!==false);
        c.filter={enabled:!!c.processWorldSpaceInput,range:c.maxInteractionDistance,layers:c.interactionLayers};
        configs.add(c);n.panelConfiguration=c;
    }
    function hydrate(n,remap){
        const c=n.panelConfiguration;
        c.eventCameras=(n.raw.panelConfiguration.cameras||[]).map(cam=>S.decode(cam,remap));
    }
    function filter(){
        const c=current();
        return c?c.filter:S.doc.panelInput?.enabled!=null?S.doc.panelInput:null;
    }
    function managed(){
        for(const n of managers)if(!n.dead&&S.active(n)&&n.scripts.some(
            c=>c.$type==='XR.Interaction.Toolkit.UI.XRUIToolkitManager'&&live(c)))return true;
        return false;
    }
    function configuration(name,c,value){
        if(name==='get_current')return current();
        const key=name.slice(4);
        if(name.startsWith('get_'))return c[key];
        c[key]=value;
        const f=c.filter;
        f.enabled=!!c.processWorldSpaceInput;f.layers=c.interactionLayers;f.range=c.maxInteractionDistance;
    }
    const empty=()=>({$type:prefix+'WorldSpaceInput+PickResult',$struct:true,
        collider:null,panelComponent:null,pickedElement:null,distance:Infinity,point:v(),normal:v(),localPoint:v()});
    // Intersect in each element's own space. This handles nested rotations,
    // reflected or non-uniform transforms and animated depth without assuming
    // the element still lies in the document's z=0 plane.
    function intersect(e,ray,outside=false){
        const hit=S.toolkit?.curves?.pick(e.node,ray.origin,ray.direction,false);
        if(hit)return {inside:true,x:hit.lx+e.bounds.width*.5,y:e.bounds.height*.5-hit.ly,t:hit.depth,flat:hit.flat};
        const curved=hit===null;
        if(curved&&!outside)return null;
        const o=S.project(e.node,ray.origin,true),d=S.project(e.node,ray.direction,true,true);
        if(!d.z)return null;
        const t=-o.z/d.z;
        if(!Number.isFinite(t)||t<0)return null;
        const x=o.x+t*d.x+e.bounds.width*.5,y=e.bounds.height*.5-o.y-t*d.y;
        return {x,y,t,inside:!curved&&x>=0&&y>=0&&x<e.bounds.width&&y<e.bounds.height};
    }
    function result(e,ray,p){
        const h=empty();
        h.panelComponent=e.panel.document;h.pickedElement=e;
        h.point=add(ray.origin,scale(ray.direction,p.t));h.distance=len(sub(h.point,ray.origin));
        if(p.flat){
            const q=S.project(e.node,h.point,true);
            h.localPoint=v(q.x+e.bounds.width*.5,e.bounds.height*.5-q.y,q.z/e.panel.document.space.pixels);
            h.$layoutPoint=p.flat;
        }else h.localPoint=v(p.x,p.y,0);
        h.normal=S.project(e.node,v(0,0,1),false,true);
        return h;
    }
    function pick(root,ray,all=null){
        if(all)all.length=0;
        if(!root?.panel?.shown||!root.node)return empty();
        let best=null,impact;
        function visit(e){
            const n=e.node;
            if(!n||!S.active(n)||!n.s.x||!n.s.y)return;
            const p=intersect(e,ray);
            if(p?.inside&&!S.toolkit.accepts(e,p.x,p.y))p.inside=false;
            if(p?.inside&&n.visible&&!e.ignore){
                best=e;impact=p;
                if(all)all.push(e);
            }
            if(e.body&&!p?.inside)return;
            const mask=n.ui?.mask;
            if(mask?.component.$enabled){
                const [l,b,r,t]=mask.padding;
                if(!p?.inside||p.x<l||p.y<t||p.x>=e.bounds.width-r||p.y>=e.bounds.height-b)return;
            }
            for(const child of e.children)visit(child);
        }
        visit(root);
        if(all)all.reverse();
        return best?result(best,ray,impact):empty();
    }
    function documentHit(ray,range=Infinity,layers=-1){
        let best=empty();
        if(!(range>0)||!layers||!S.physics)return best;
        const seen=new Set();
        for(const h of S.physics.cast(ray,range,layers,2)){
            if(h.distance>=best.distance)continue;
            let n=h.collider.$node;
            while(n&&!n.document)n=S.map[n.parent];
            if(!n){
                best=Object.assign(empty(),{distance:h.distance,point:h.point,normal:h.normal,
                    localPoint:h.point,collider:h.collider});
                continue;
            }
            if(seen.has(n)||!n.document.space)continue;
            seen.add(n);
            const test=pick(n.document.root,ray);
            if(test.distance<best.distance&&test.distance<=range){
                best=test;best.collider=h.collider;
            }
        }
        return best;
    }
    function world(name,a,b,c,d,first,second){
        if(name==='PickDocument3D')return documentHit(a,b,c);
        if(name==='PickElement3D'){
            if(!a?.panel?.document)throw S.exception('Element must be part of a UI Document.','System.ArgumentException');
            const p=a.node&&intersect(a,b,d),ok=!!p&&(p.inside||d&&p.t>0);
            S.write(c,ok?result(a,b,p):empty());return +ok;
        }
        if(first===prefix+'IPanel'||first===prefix+'VisualElement'){
            const panel=first===prefix+'IPanel',e=panel?a.root:a;
            const n=panel?a.draw:e.node,w=panel?a.width:e.bounds.width,h=panel?a.height:e.bounds.height;
            if(!n)return null;
            const o=b.origin,r=b.direction;
            const ray={origin:S.project(n,v(o.x-w*.5,h*.5-o.y,o.z)),
                direction:unit(S.project(n,v(r.x,-r.y,r.z),false,true))};
            return pick(e,ray,c).pickedElement;
        }
        const all=name==='PickAll3D';
        const found=pick(a.root,b,all?c:null);
        if(all)return;
        if(second==='PickResult'){S.write(c,found);return +!!found.pickedElement}
        if(c)S.write(c,found.distance);
        return found.pickedElement;
    }
    function state(id,create){
        if(id<23||id>=31)return null;
        if(create&&!states.has(id))states.set(id,{worldPosition:v(),worldOrientation:q(),maxDistance:Infinity,hit:empty()});
        return states.get(id)||null;
    }
    // An interactor can relinquish its pointer index without sending a
    // release. Retire the capture before XRI reuses that index.
    // InputForUI queues events. XRI samples the previous raycast while it
    // preprocesses the pointer. The UI pass consumes the new position and
    // button edges before the scene's ordinary Update callbacks.
    let sender=null;
    const queue=[];
    function process(p,fn){
        const prev=sender;sender=p;
        try{return fn(p,'PreprocessInteractor',[1])}
        finally{sender=prev;if(!prev)flush()}
    }
    function cancelOwner(owner){
        let captured=false;
        for(const [id,p] of pointers)if(p.interactor===owner){
            captured=true;
            pointers.delete(id);states.delete(id);S.ui?.cancel(p);
        }
        // Tracking can stop without disabling an interactor. Clear XRI's
        // previous target and down edge as well as UI Toolkit's capture.
        const reset=S.doc.types?.$xrPanelReset;
        if(captured&&reset!=null&&live(owner)){
            const prev=sender;sender=owner;
            try{S.run(reset,[owner,v(),q(),v2(),0,1])}
            finally{sender=prev}
        }
        for(let i=queue.length-1;i>=0;i--)if(queue[i].owner===owner)queue.splice(i,1);
    }
    function submit(e){
        if(!e||e.eventSource!==6||e.type===5)return;
        const id=23+(e.pointerIndex||0);
        if(id<23||id>=31)return;
        const owner=sender||pointers.get(id)?.interactor;
        if(!owner)return dispatch(e,id,null);
        queue.push({event:e,id,owner});
    }
    function flush(){
        while(queue.length){
            const item=queue.shift();
            dispatch(item.event,item.id,item.owner);
        }
    }
    function begin(){
        if(!pointers.size&&!queue.length)return;
        flush();
        // Stationary rays are picked again as geometry and masks change.
        // The last pick's clipped distance is retained until a fresh input.
        for(const [id,s] of states)if(pointers.has(id)){
            const p=pointers.get(id);
            dispatch({type:1,worldPosition:s.worldPosition,worldOrientation:s.worldOrientation,
                maxDistance:s.maxDistance},id,p.interactor,true);
        }
    }
    function dispatch(e,id,owner,stationary=false){
        const s=state(id,true),previous=pointers.get(id),old=s.hit;
        if(previous?.interactor&&owner&&previous.interactor!==owner){
            S.ui?.cancel(previous);pointers.delete(id);
        }
        const cfg=filter(),limit=Math.min(cfg?.range??Infinity,e.maxDistance>0?e.maxDistance:Infinity);
        s.worldPosition=e.worldPosition||v();s.worldOrientation=e.worldOrientation||q();
        s.maxDistance=limit;
        const ray={origin:s.worldPosition,direction:rotate(s.worldOrientation,v(0,0,1)),length:limit};
        const layers=cfg?.layers??-1,capture=S.toolkit?.input.capture(id)?.panel?.document;
        // processWorldSpaceInput configures the screen-to-ray converter.
        // A tracked device provides its own world ray, even without a camera.
        let h;
        if(e.type===6)h=empty();
        else if(capture&&live(capture)&&(layers&(1<<capture.$node.layer))){
            h=pick(capture.root,ray);h.panelComponent=capture;
        }else h=documentHit(ray,limit,layers);
        s.hit=h;h.element=h.pickedElement;
        if(!S.ui)return;
        if(!pointers.has(id))pointers.set(id,{interactor:owner});
        const pointer=pointers.get(id);
        if(e.type===6){S.ui.cancel(pointer);pointers.delete(id);return}
        if(stationary&&old?.element===h.element)return;
        S.ui.trackedPanel(pointer,id,h,ray,e);
    }
    function reset(){
        for(const p of pointers.values())S.ui?.cancel(p);
        pointers.clear();states.clear();queue.length=0;
    }
    function release(n){
        if(n.panelConfiguration)configs.delete(n.panelConfiguration);
        if(managers.delete(n)&&!managed())reset();
        if(n.document)for(const [id,s] of states)if(s.hit.panelComponent===n.document){
            s.hit=empty();const p=pointers.get(id);
            if(p)S.ui.cancel(p);pointers.delete(id);
        }
    }
    function call(key,name,target,args,first,second){
        const x=S.get(target),a=S.get(args[0]),b=args[1];
        switch(key){
            case type:return configuration(name,x,a);
            case prefix+'WorldSpaceInput':return world(name,a,b,args[2],args[3],first,second);
            case prefix+'PointerDeviceState':return state(a,b);
            case 'InputForUI.PointerEvent':
                if(name==='get_eventSource')return x.eventSource||0;
                x.eventSource=a;return;
            case 'InputForUI.Event':return {$type:key,$struct:true,pointer:S.val(a)};
            case 'InputForUI.EventProvider':return submit(a.pointer);
        }
        throw Error('Unsupported tracked pointer binding '+key+'.'+name);
    }
    return {attach,hydrate,release,process,begin,cancelOwner,watch:n=>managers.add(n),managed,filter,states,pointers,call,reset};
}
