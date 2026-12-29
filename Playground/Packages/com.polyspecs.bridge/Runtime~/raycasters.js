// Screen-pointer queries are explicit. XR hit testing still follows the
// tracked path, without projecting a fingertip back through the main camera.
function polyRaycasters(M,S,targets,opaque){
    const {v,v2,sub,dot,scale,rotate,copy}=M,space=S.canvasSpace;
    const registry=new Set(),graphic='UI.GraphicRaycaster',planar='EventSystems.Physics2DRaycaster';
    const parent=n=>S.map[n.parent];
    function attach(n,raw){
        if(!raw.casters)return;
        n.casters=raw.casters.map(data=>{
            // The component is created by addBehaviour. Keep its exact place
            // in the native list without registering a second hit producer.
            if(data.derived)return {$pending:data};
            const previous=n.components[data.type],c=S.attach(n,data.type);
            if(previous)n.components[data.type]=previous;
            Object.assign(c,data,{$caster:true,$enabled:data.enabled!==false});
            registry.add(c);
            return c;
        });
    }
    function defaults(n,type){
        return type===graphic?{type,ignoreReversedGraphics:true,blockingObjects:0,blockingMask:-1,
            layer:n.ui?.layerID||0,priority:n.ui?.layerValue||0}:{type,eventMask:-1,maxRayIntersections:0};
    }
    function create(n,type){
        if(type===graphic&&!n.ui?.canvas)S.canvasUpdates.add(n,'Canvas');
        if(type!==graphic&&!n.components.Camera)S.call('GameObject','AddComponent',n.components.GameObject,[],'Camera');
        const existing=n.casters||[];
        attach(n,{casters:[defaults(n,type)]});
        const caster=n.casters[0];
        n.casters=existing.concat(caster);
        return caster;
    }
    function snapshot(n){
        return n.casters.filter(c=>!c.$dead).map(c=>{
            if(c.$pending)return c.$pending;
            const {type,eventMask,maxRayIntersections,blockingObjects,blockingMask,ignoreReversedGraphics,layer,priority}=c;
            return {type:c.$casterType||type,derived:c.$record?.type,eventMask,maxRayIntersections,blockingObjects,blockingMask,ignoreReversedGraphics,layer,priority,enabled:c.$enabled};
        });
    }
    function register(c,table){
        c.$caster=true;
        if(table.$trackedCaster||c.$tracked){
            c.$tracked=true;
            c.$node.raycaster=c;
            return;
        }
        const n=c.$node,type=table.$casterType;
        if(type&&type!=='EventSystems.BaseRaycaster'){
            if(!n.casters)n.casters=[];
            const index=n.casters.findIndex(item=>item.$pending?.derived===c.$type);
            const data=index<0?defaults(n,type):n.casters[index].$pending;
            c.$casterType=type;
            for(const k of Object.keys(data))
                if(k!=='type'&&k!=='enabled'&&k!=='derived')c[k]=data[k];
            if(index<0)n.casters.push(c);else n.casters[index]=c;
            if(!n.components[type])n.components[type]=c;
        }
        registry.add(c);
    }
    function unregister(c){
        registry.delete(c);
        const n=c.$node;
        if(n.raycaster===c)n.raycaster=null;
        const index=n.casters?.indexOf(c)??-1;
        if(index>=0)n.casters.splice(index,1);
    }
    function dispose(n){
        if(n.casters)for(const c of n.casters)registry.delete(c);
        for(const c of n.scripts||[])if(c.$caster)registry.delete(c);
    }
    function camera(c,base=false){
        const id=!base&&c.$record?S.doc.types?.[c.$type]?.$get_eventCamera:null;
        if(id!=null)return S.run(id,[c]);
        const n=c.$node;
        if(!n)return c.eventCamera||null;
        if(c.$tracked)return space.eventCamera(n)||S.map[S.doc.camera]?.components.Camera||null;
        if((c.$casterType||c.$type)===graphic)return space.eventCamera(n);
        return n.components.Camera||S.map[S.doc.camera]?.components.Camera||null;
    }
    function root(c){
        if(!c.$node)return c;
        for(let n=c.$node;n;n=parent(n)){
            if(n!==c.$node&&!S.active(n))continue;
            if(n.casters?.length)c=n.casters[n.casters.length-1];
            if(n.raycaster)c=n.raycaster;
            for(const item of n.scripts||[])if(item.$caster&&!item.$dead)c=item;
        }
        return c;
    }
    function sortPriority(c,render,base=false){
        const id=!base&&c.$record?S.doc.types?.[c.$type]?.[render?'$get_renderOrderPriority':'$get_sortOrderPriority']:null;
        if(id!=null)return S.run(id,[c]);
        const n=c.$node;
        if((c.$casterType||c.$type)!==graphic||!n.ui?.screen||n.ui.screenCamera)return -2147483648;
        return (render?space.canvasOrder(space.nearest(n,true)||n):n.ui.sorting)||0;
    }
    // Graphic.Raycast tests ICanvasRaycastFilter components. The caller
    // (GraphicRaycaster) tests padding and containment before invoking it.
    function filters(n,point,cam,ignoreMasks=false){
        if(!n.visible||!S.active(n))return false;
        let ignoreGroups=false;
        for(let t=n;t;t=parent(t)){
            const u=t.ui;if(!u)continue;
            if(u.menuClosed)return false;
            if(!ignoreGroups&&u.group&&t.components.CanvasGroup.$enabled){
                if(!u.group.blocks)return false;
                ignoreGroups=!!u.group.ignore;
            }
            const mask=!ignoreMasks&&u.mask?.component.$enabled;
            if(mask||u.alphaThreshold>0){
                const p=space.intersect(t,point,cam)?.local;
                if(!p)return false;
                if(mask&&!inside(t.rect,p,u.mask.rectOnly?null:u.mask.padding))return false;
                if(!opaque(t,p.x,p.y))return false;
            }
            if(u.overrideSorting)break;
        }
        return true;
    }
    function inside(r,p,pad){
        return p.x>=r[0]+(pad?.[0]||0)&&p.y>=r[1]+(pad?.[1]||0)&&
            p.x<=r[0]+r[2]-(pad?.[2]||0)&&p.y<=r[1]+r[3]-(pad?.[3]||0);
    }
    function depth(n){
        const top=space.nearest(n,true);
        if(!top||!n.visible||!S.active(n))return -1;
        let d=0;
        for(const child of S.nodes){
            if(child.ui?.ray===undefined||child.ui.order>=n.ui.order||!child.visible||!S.active(child))continue;
            if(space.nearest(child,true)===top)d++;
        }
        return d;
    }
    function query2D(ray,limit,mask){
        return S.queries2D.call('Physics2D','GetRayIntersectionAll',null,[ray,limit,mask],0);
    }
    function append(c,data,out){
        const n=c.$node,cam=camera(c),view=cam?.$node?.projection;
        const p=data.position||v2(),display=view?.targetDisplay||n.ui?.targetDisplay||0;
        if(display!==(data.displayIndex||0))return;
        const dimensions=cam?S.call('Camera','get_pixelRect',cam,[]):{
            width:S.screen.width,height:Math.round(S.screen.width/(S.doc.aspect||1.5))};
        const left=dimensions.x||0,bottom=dimensions.y||0;
        if(p.x<left||p.y<bottom||p.x>left+dimensions.width||p.y>bottom+dimensions.height)return;
        const ray=space.ray(cam,p);
        const distance=view?(view.far-view.near)/Math.abs(ray.direction.z||1e-30):100;
        const push=(t,d,point,normal,dep=0,layer=0,sorting=0)=>{
            out.push({...S.zero('EventSystems.RaycastResult'),module:c,gameObject:t.components.GameObject,
                distance:d,index:out.length,depth:dep,screenPosition:copy(p),displayIndex:display,
                worldPosition:point,worldNormal:normal,sortingLayer:layer,sortingOrder:sorting});
        };
        const start=out.length;
        if((c.$casterType||c.$type)===graphic){
            if(!n.components.Canvas.$enabled)return;
            let block=Infinity;
            if(cam&&c.blockingObjects){
                if(c.blockingObjects&2)block=S.physics.raycast(ray,distance,c.blockingMask)?.distance??Infinity;
                if(c.blockingObjects&1)block=Math.min(block,query2D(ray,distance,c.blockingMask)[0]?.distance??Infinity);
            }
            const hits=[];
            for(const t of targets){
                if(!t.visible||t.ui.cull||!t.ui.ray||space.nearest(t)!==n)continue;
                const result=space.intersect(t,p,cam);
                if(!result||!inside(t.rect,result.local,t.ui.hitPadding))continue;
                const d=cam?result.distance:0;
                if(d>=block||c.ignoreReversedGraphics&&result.forward<=0)continue;
                if(cam&&S.call('Camera','WorldToScreenPoint',cam,[S.world(t).p]).z>view.far)continue;
                if(!filters(t,p,cam))continue;
                hits.push({t,d,world:cam?result.world:v()});
            }
            hits.sort((a,b)=>b.t.ui.order-a.t.ui.order);
            for(const {t,d,world} of hits)
                push(t,d,world,rotate(S.world(t).q,v(0,0,-1)),depth(t),c.layer||0,n.ui.sorting||0);
        }else if(cam){
            const mask=view.mask&c.eventMask,two=(c.$casterType||c.$type)===planar;
            const hits=two?query2D(ray,distance,mask):S.physics.cast(ray,distance,mask);
            const limit=c.maxRayIntersections>0?Math.min(hits.length,c.maxRayIntersections):hits.length;
            for(let i=0;i<limit;i++){
                const h=hits[i],t=h.collider.$node;
                push(t,h.distance,two?v(h.point.x,h.point.y):h.point,two?v(h.normal.x,h.normal.y):h.normal,
                    0,two?t.sortLayerID||0:0,two?t.order||0:0);
            }
        }
        if(out.length!==start)out.$version=(out.$version||0)+1;
    }
    function compare(a,b){
        const x=a.module,y=b.module;
        if(x!==y){
            const ca=camera(x),cb=camera(y);
            const priority=(ca&&cb&&(cb.$node.projection.depth||0)-(ca.$node.projection.depth||0))||
                sortPriority(y,false)-sortPriority(x,false)||sortPriority(y,true)-sortPriority(x,true);
            if(priority)return priority;
        }
        return (y.priority||0)-(x.priority||0)||b.sortingOrder-a.sortingOrder||
            (root(x)===root(y)?b.depth-a.depth:0)||a.distance-b.distance||a.index-b.index;
    }
    function all(data,out){
        if(!out||!data)throw S.exception('RaycastAll needs pointer data and a result list');
        out.length=0;out.$version=(out.$version||0)+1;
        S.readSpace(()=>{
            for(const c of registry)if(!c.$dead&&c.$enabled&&S.active(c.$node)){
                const id=c.$record?S.doc.types?.[c.$type]?.$Raycast:null;
                if(id!=null)S.run(id,[c,data,out]);else append(c,data,out);
            }
            if(data.rayPoints||data['<rayPoints>k__BackingField'])
                for(const node of S.nodes)if(node.raycaster)S.ui.trackedResults(node.raycaster,data,out);
            out.sort(compare);
        });
    }
    function call(c,name,args){
        const [a,b]=args;
        switch(name){
            // The component registry lives on the scene. The active hierarchy
            // and enabled flags are tested at each EventSystem pass.
            case '.ctor':case 'OnEnable':case 'OnDisable':return;
            case 'get_eventCamera':return camera(c,true);
            case 'get_rootRaycaster':return root(c);
            case 'get_sortOrderPriority':return sortPriority(c,false,true);
            case 'get_renderOrderPriority':return sortPriority(c,true,true);
            case 'get_depth':return Math.trunc(camera(c)?.$node.projection.depth??-16777215);
            case 'get_finalEventMask':return camera(c)?camera(c).$node.projection.mask&c.eventMask:-1;
            case 'Raycast':
                if(c.$tracked)return S.ui.trackedResults(c,a,b);
                return S.readSpace(()=>append(c,a,b));
        }
        if(c.$tracked&&['ignoreReversedGraphics','checkFor2DOcclusion','checkFor3DOcclusion'].includes(name.slice(4))){
            if(name.startsWith('get_'))return +!!c[name.slice(4)];
            c[name.slice(4)]=!!a;return;
        }
        if(name.startsWith('get_'))return name==='get_ignoreReversedGraphics'?+!!c.ignoreReversedGraphics:c[name.slice(4)];
        if(name.startsWith('set_')){c[name.slice(4)]=a;return}
        throw S.exception('Unsupported raycaster operation '+name);
    }
    return {attach,create,snapshot,register,unregister,dispose,camera,call,all,filters,depth};
}
