// Canvas rebuild phases, managed Graphic overrides and renderer uploads.
// The mesh belongs to its author. CanvasRenderer receives a snapshot, which
// can be changed by SetMesh again without touching a MeshFilter on the node.
function polyCanvasUpdates(M,S){
    const {color,copy,ar}=M;
    const queues=[new Set(),new Set()],signals={},disabled=new Set(),noRay=new Set();
    const lists=new Map();
    let flushing=false,phase=-1,white;
    const alive=x=>x&&!x.$dead&&x.$node&&!x.$node.dead;
    const enabled=x=>alive(x)&&x.$enabled!==false&&S.active(x.$node);
    const hook=(x,name)=>S.doc.types?.[x?.$type]?.['$'+name];
    const invoke=(x,name,...args)=>{
        const id=hook(x,name);
        if(Number.isInteger(id))return S.run(id,[x,...args]);
    };
    const invalid=why=>{throw S.exception(why,'System.ArgumentException')};
    function drawable(n){
        return S.component(n,'UI.Graphic');
    }
    function canvas(n){
        for(let p=n;p;p=S.map[p.parent])if(p.ui?.canvas&&p.components.Canvas?.$enabled)return p.components.Canvas;
        return null;
    }
    function layer(n,i=0){
        if(!Number.isInteger(i)||i<0||i>=1024)invalid('Invalid CanvasRenderer slot');
        const parts=n.parts||(n.parts=[]);
        while(parts.length<=i)parts.push({color:color(1,1,1,1),transparent:true});
        return parts[i];
    }
    function material(n,i=0){
        return n.ui?.materials?.[i]||n.parts?.[i]?.material||null;
    }
    function texture(n,p){
        p.transparent=true;
        if(n.ui.texture)p.texture=n.ui.texture.id;
        else if(p.material)p.texture=p.material.texture;
    }
    function update(n){
        const u=n.ui,m=u.renderMesh;
        u.canvasGeometry=true;
        if(u.ray===undefined){
            u.ray=false;
            if(S.active(n))S.ui.visibility(n,true);
        }
        const count=m?.parts?.length||0;
        for(let i=0;i<Math.max(1,n.parts?.length||0,count);i++){
            const p=layer(n,i);
            if(i<count&&m.vertexCount){
                const h=S.graphicMeshes.fromMesh(m,i);
                p.picture=S.graphicMeshes.pack(h,true);
            }else p.picture={stride:12,vertices:[],indices:[]};
            texture(n,p);
        }
    }
    function resize(array,size){
        if(!Number.isInteger(size)||size<0||size>1024)invalid('Invalid material count');
        array.length=size;
    }
    function releaseMesh(u){
        if(u.renderMesh)S.meshes.destroy(u.renderMesh);
        if(u.graphicCopy)S.meshes.destroy(u.graphicCopy.mesh);
        u.renderMesh=null;u.graphicCopy=null;
    }
    // A CanvasRenderer owns the submitted mesh. GetMesh keeps the same
    // identity up to the next upload, even if the worker Mesh is cleared.
    // Static quads and cached Image geometry use the actual draw streams.
    function readback(n){
        const u=n.ui;
        if(u.canvasGeometry)return u.renderMesh;
        const part=n.parts?.[0];
        if(!part||n.visible===false||!S.meshes||u.customGraphic&&!part.picture)return null;
        const source=part.picture||part.mesh;
        if(!source)return null;
        const [sx,sy,x,y]=u.draw||[1,1,0,0];
        const stamp=[source,sx,sy,x,y,part.uv,...M.ar(part.color)];
        if(u.graphicCopy&&stamp.every((v,i)=>v===u.graphicCopy.stamp[i]))return u.graphicCopy.mesh;
        releaseMesh(u);
        const raw=part.picture||S.adapter.shadowMesh?.(part.mesh);
        if(!raw||!raw.vertices.length)return null;
        const stride=raw.stride||8,v=raw.vertices;
        if(stride<8||v.length%stride!==0)invalid('Invalid canvas vertex stream');
        const mesh=S.meshes.create(),uv=part.picture?null:part.uv;
        for(let i=0;i<v.length;i+=stride){
            mesh.vertices.push(M.v(x+sx*v[i],y+sy*v[i+1],-v[i+2]));
            mesh.normals.push(M.v(v[i+3],v[i+4],-v[i+5]));
            mesh.tangents.push(M.q(1,0,0,-1));
            const px=v[i+6],py=v[i+7];
            mesh.uv.push(uv?M.v2(px*uv[0]+uv[2],py*uv[1]+uv[3]):stride===14?M.q(px,py,v[i+12],v[i+13]):M.v2(px,py));
            mesh.colors.push(stride>=12?color(v[i+8],v[i+9],v[i+10],v[i+11]):copy(part.color));
        }
        mesh.vertexCount=mesh.vertices.length;
        mesh.parts[0].indices=raw.indices.slice();
        S.meshes.measure(mesh);
        u.graphicCopy={stamp,mesh};
        return mesh;
    }
    function renderer(name,x,args){
        const n=x.$node,u=n.ui,[a,b]=args;
        const pop=name.includes('Pop')||name.includes('pop');
        const values=pop?(u.popMaterials||(u.popMaterials=[])):(u.materials||(u.materials=[]));
        switch(name){
            case 'Clear':
                releaseMesh(u);u.texture=null;u.alphaTexture=null;
                u.popMaterials=[];u.materials=[];u.hasPopInstruction=false;
                update(n);return;
            case 'GetMesh':return readback(n)||null;
            case 'SetMesh':{
                const next=a?S.meshes.clone(a,''):null;
                releaseMesh(u);
                if(next)next.name='';
                u.renderMesh=next;update(n);return;
            }
            case 'get_cullTransparentMesh':return +(u.cullTransparentMesh!==false);
            case 'set_cullTransparentMesh':u.cullTransparentMesh=!!a;return;
            case 'get_materialCount':case 'get_popMaterialCount':return values.length;
            case 'set_materialCount':case 'set_popMaterialCount':resize(values,a);return;
            case 'get_hasPopInstruction':return +!!u.hasPopInstruction;
            case 'set_hasPopInstruction':u.hasPopInstruction=!!a;return;
            case 'SetMaterial':case 'SetPopMaterial':{
                const i=typeof b==='number'?b:0;
                if(!Number.isInteger(i)||i<0||i>1023)invalid('Invalid material slot');
                values[i]=a;
                if(!pop){
                    const p=layer(n,i);
                    if(a)S.visual.setMaterial(p,a,false);
                    else if(p.material){p.material.users.delete(p);p.material=null;p.texture=null}
                    if(args.length>1&&typeof b!=='number')u.texture=b;
                    texture(n,p);
                }
                return;
            }
            case 'GetMaterial':case 'GetPopMaterial':return values[a||0]||null;
            case 'SetAlphaTexture':u.alphaTexture=a;return;
            case 'SetTexture':
                u.texture=a;
                for(const p of n.parts||[])texture(n,p);
                return;
        }
        throw Error('Unexpected CanvasRenderer method '+name);
    }
    function defaultMaterial(){
        return white||(white=S.visual.asset({name:'Default UI Material',color:[1,1,1,1],transparent:true}));
    }
    function cull(n,value){
        const x=drawable(n);
        if(!x)return;
        if(n.ui.cullEvent)S.listen(n.ui.cullEvent,'Invoke',[+value]);
        if(hook(x,'OnCullingChanged')!=null)invoke(x,'OnCullingChanged');
        else if(!value)dirty(x);
    }
    // Unity's Graphic dirty callbacks are synchronous multicast delegates.
    // A listener removed inside the callback is absent on the next change.
    const channels=['Layout','Vertices','Material'];
    function notify(x,method){
        if(!x?.$dirtyCallbacks||!enabled(x))return;
        for(const channel of channels){
            if(method==='SetAllDirty'||method==='OnEnable'||method==='Set'+channel+'Dirty'||
                method==='OnRectTransformDimensionsChange'&&channel!=='Material')
                S.broadcast(x.$dirtyCallbacks[channel],[]);
        }
    }
    function graphic(name,x,args){
        if(name==='get_defaultGraphicMaterial')return defaultMaterial();
        const n=x.$node,u=n.ui,[a]=args;
        const match=/^(Unregister|Register)Dirty(Layout|Vertices|Material)Callback$/.exec(name);
        if(match){
            const callbacks=x.$dirtyCallbacks||(x.$dirtyCallbacks=Object.create(null));
            callbacks[match[2]]=S.combine(callbacks[match[2]],a,match[1]==='Unregister');
            return;
        }
        switch(name){
            case 'GetModifiedMaterial':
                // Stencil and clipping masks are resolved by the canvas pass.
                if(S.ui?.masks)S.ui.masks.mark();
                return a;
            case 'get_onCullStateChanged':return u.cullEvent||(u.cullEvent={signals:{},key:'onCullStateChanged'});
            case 'set_onCullStateChanged':u.cullEvent=a;return;
            case 'OnCullingChanged':if(!u.cull)dirty(x);return;
            case 'get_material':case 'get_materialForRendering':return u.graphicMaterial||material(n)||defaultMaterial();
            case 'get_defaultMaterial':return defaultMaterial();
            case 'set_material':if(u.graphicMaterial!==a){u.graphicMaterial=a;dirty(x,'SetMaterialDirty');notify(x,'SetMaterialDirty')}return;
            case 'Rebuild':
                if(a===3&&!u.cull){
                    const flags=u.redraw??3;
                    u.redraw=0;
                    if(flags&1){
                        if(hook(x,'UpdateGeometry')!=null)invoke(x,'UpdateGeometry');
                        else graphic('UpdateGeometry',x,[]);
                    }
                    if(flags&2){
                        if(hook(x,'UpdateMaterial')!=null)invoke(x,'UpdateMaterial');
                        else graphic('UpdateMaterial',x,[]);
                    }
                }
                return;
            case 'UpdateMaterial':{
                const r=n.components.CanvasRenderer;
                if(r&&u.graphicMaterial)renderer('SetMaterial',r,[u.graphicMaterial,0]);
                return;
            }
            case 'UpdateGeometry':
                if(u.customGraphic&&!u.canvasGeometry){u.dirty=true;S.graphicMeshes.render(n,true)}
                return;
            // Base Graphic has empty completion callbacks. Managed overrides
            // receive the real callbacks from flush and unregister below.
            case 'LayoutComplete':case 'GraphicUpdateComplete':return;
        }
        throw Error('Unexpected Graphic method '+name);
    }
    function dirty(x,reason){
        if(reason==='OnDisable'){queues[1].delete(x);return}
        if(!enabled(x)||reason==='SetLayoutDirty')return;
        const u=x.$node.ui;
        const flags=reason==='SetMaterialDirty'?2:reason==='SetVerticesDirty'||reason==='OnRectTransformDimensionsChange'?1:3;
        if(u){
            u.redraw=(u.redraw||0)|flags;
            if(flags&1)u.dirty=true;
        }
        if(phase!==1&&(hook(x,'Rebuild')!=null||u?.customGraphic&&
            (hook(x,'UpdateGeometry')!=null||hook(x,'UpdateMaterial')!=null)))queues[1].add(x);
    }
    function complete(x,i){
        if(alive(x))invoke(x,i?'GraphicUpdateComplete':'LayoutComplete');
    }
    function registry(name,args){
        const [x]=args;
        if(name==='IsRebuildingLayout')return +(phase===0);
        if(name==='IsRebuildingGraphics')return +(phase===1);
        if(name==='UnRegisterCanvasElementForRebuild'||name==='DisableCanvasElementForRebuild'){
            for(let i=0;i<2;i++)if(queues[i].delete(x))complete(x,i);
            return;
        }
        const i=name.includes('Layout')?0:1;
        if(!x||phase===i||queues[i].has(x))return 0;
        queues[i].add(x);return 1;
    }
    function flush(){
        if(flushing)return;
        flushing=true;
        try{
            S.broadcast(signals.preWillRenderCanvases,[]);
            S.broadcast(signals.willRenderCanvases,[]);
            for(let i=0;i<2;i++){
                phase=i;
                const list=Array.from(queues[i]).filter(enabled);
                queues[i].clear();
                if(!i){
                    const depth=x=>{let v=0;for(let p=x.$node;p;p=S.map[p.parent])v++;return v};
                    list.sort((a,b)=>depth(a)-depth(b));
                }
                for(let step=i?3:0;step<(i?5:3);step++){
                    if(step===1)S.layout?.flush();
                    for(const x of list)if(enabled(x)){
                        // A derived Graphic may inherit Rebuild but override
                        // only one of its virtual pre-render operations.
                        if(i&&hook(x,'Rebuild')==null&&x.$node.ui?.customGraphic)
                            graphic('Rebuild',x,[step]);
                        else invoke(x,'Rebuild',step);
                    }
                }
                for(const x of list)complete(x,i);
            }
        }finally{phase=-1;flushing=false}
    }
    function event(name,x,args){
        if(name.endsWith('_additionalShaderChannels')){
            if(name.startsWith('get_'))return x.$node.ui.channels||0;
            x.$node.ui.channels=args[0]|0;return;
        }
        const key=name.slice(name.indexOf('_')+1);
        signals[key]=S.combine(signals[key],args[0],name.startsWith('remove_'));
    }
    function refreshList(owner){
        const both=lists.get(owner);
        if(!both)return;
        both[0].length=both[1].length=0;
        for(const n of S.nodes)if(n.ui&&n.ui.ray!==undefined&&!n.dead&&!n.prefab&&S.active(n)&&canvas(n)===owner){
            const c=drawable(n);
            if(!enabled(c)||disabled.has(c))continue;
            both[0].push(c);
            if(n.ui.ray&&!noRay.has(c))both[1].push(c);
        }
    }
    function graphics(name,args){
        const [owner,graphic]=args;
        const ray=name.includes('Raycast');
        if(name.startsWith('Get')){
            if(!owner)return [];
            if(!lists.has(owner))lists.set(owner,[[],[]]);
            refreshList(owner);
            return lists.get(owner)[+ray];
        }
        if(!owner||!graphic)return;
        const remove=!name.startsWith('Register');
        if(!ray)remove?disabled.add(graphic):disabled.delete(graphic);
        if(remove||ray||graphic.$node?.ui?.ray)remove?noRay.add(graphic):noRay.delete(graphic);
        refreshList(owner);
    }
    function dispose(n){
        if(n.ui)releaseMesh(n.ui);
        for(const c of Object.values(n.components)){
            queues[0].delete(c);queues[1].delete(c);
            lists.delete(c);disabled.delete(c);noRay.delete(c);
        }
        for(const owner of lists.keys())refreshList(owner);
    }
    function add(n,type){
        if(!n.ui){
            // Unity promotes the old local position to anchoredPosition3D.
            // The default anchors coincide at the center of the parent rect,
            // which need not be its pivot. Avoid mutating a shared vector.
            const anchor=[n.p.x,n.p.y],parent=S.map[n.parent];
            if(parent?.ui&&parent.rect){
                const r=parent.rect;
                n.p=M.v(anchor[0]+r[0]+r[2]*.5,anchor[1]+r[1]+r[3]*.5,n.p.z);
            }
            const raw={...n.raw,ui:{anchor},rect:n.rect||[-50,-50,100,100]};
            n.raw=raw;
            S.ui.attach(n,raw);
        }
        if(type==='RectTransform')return n.components.Transform;
        if(n.components[type])return n.components[type];
        const u=n.ui;
        if(type==='UI.Button'){
            if(n.control)return null;
            const c=S.ui.attachControl(n,{type,target:S.component(n,'UI.Graphic')?n.id:0,transition:1,fade:.1});
            u.control=c.config;
            S.ui.hydrate(n);
            S.ui.transition(c,true,true);
            return c;
        }
        if((type==='UI.Image'||type==='UI.RawImage')&&S.component(n,'UI.Graphic'))return null;
        const c=S.attach(n,type);
        if(type==='Canvas'){
            u.canvas=true;
            S.ui.masks?.attach(n);
        }
        if(type==='CanvasGroup')u.group={alpha:1,blocks:true,interact:true,ignore:false};
        if(type==='UI.Image'||type==='UI.RawImage'){
            if(!n.components.CanvasRenderer)S.attach(n,'CanvasRenderer');
            n.kind=type;n.visible=true;
            n.parts=[{...S.doc.imagePart,color:color(1,1,1,1),transparent:true}];
            u.ray=true;u.maskable=true;u.base=[-.5,-.5,1,1];
            if(type==='UI.Image')Object.assign(u,{sprite:-1,shape:0,fill:1,rebuild:true});
            S.ui.visibility(n,S.active(n));
            S.layout?.mark(n);
        }
        // The clone path reads the descriptor before hydrating references.
        n.raw={...n.raw,kind:n.kind,ui:{...n.raw.ui,canvas:u.canvas,ray:u.ray,group:u.group,control:u.control}};
        if(type==='UI.LayoutElement'){
            if(!n.layout)n.layout={};
            n.layout.element=Object.assign(c,{minWidth:-1,minHeight:-1,preferredWidth:-1,preferredHeight:-1,
                flexibleWidth:-1,flexibleHeight:-1,layoutPriority:1,ignoreLayout:false});
            S.layout.mark(n);
        }
        return c;
    }
    function prepare(x){
        const n=x.$node;
        if(!n.ui)add(n,'RectTransform');
        const u=n.ui;
        u.dirty=true;
        u.ink=color(1,1,1,1);
        u.lastRect=n.rect.slice();
        if(n.components.MeshRenderer&&!n.components.CanvasRenderer){
            u.meshGraphic=true;
        }else{
            add(n,'CanvasRenderer');
            n.kind=x.$type;
            n.visible=true;
            u.customGraphic=true;
            u.ray=true;
            layer(n);
            S.ui.visibility(n,S.active(n));
        }
    }
    function dimensions(n){
        const u=n.ui;
        if(!u?.customGraphic&&!u?.meshGraphic)return;
        const x=drawable(n);
        if(!enabled(x)||!x.$awake||u.measuring)return;
        u.measuring=true;
        try{
            u.dirty=true;
            u.lastRect=n.rect.slice();
            if(hook(x,'OnRectTransformDimensionsChange')!=null)invoke(x,'OnRectTransformDimensionsChange');
            else dirty(x,'OnRectTransformDimensionsChange');
        }finally{u.measuring=false}
    }
    return {renderer,graphic,registry,dirty,notify,flush,cull,event,graphics,dispose,add,prepare,dimensions};
}
