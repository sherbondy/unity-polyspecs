// Canvas rebuild phases, managed Graphic overrides and renderer uploads.
// The mesh belongs to its author. CanvasRenderer receives a snapshot, which
// can be changed by SetMesh again without touching a MeshFilter on the node.
function polyCanvasUpdates(M,S){
    const {color,copy,ar}=M;
    // A disabled item retains its index until the end of the phase. The
    // enabled prefix is dense, with a swap on removal just like IndexedSet.
    function queue(){
        const rows=[],index=new Map();
        let size=0;
        function swap(i,j){
            if(i===j)return;
            const x=rows[i];rows[i]=rows[j];rows[j]=x;
            index.set(rows[i],i);index.set(x,j);
        }
        function disable(x){
            const i=index.get(x);
            if(i<size)swap(i,--size);
        }
        function add(x){
            const fresh=!index.has(x);
            if(fresh){index.set(x,rows.length);rows.push(x)}
            const i=index.get(x);
            if(i>=size)swap(i,size++);
            return +fresh;
        }
        function remove(x){
            if(!index.has(x))return;
            disable(x);
            swap(index.get(x),rows.length-1);
            rows.pop();index.delete(x);
        }
        function sort(compare){
            rows.sort(compare);
            for(let i=0;i<rows.length;i++)index.set(rows[i],i);
        }
        return {rows,add,disable,delete:remove,sort,get size(){return size},has:x=>index.has(x),
            clear(){rows.length=size=0;index.clear()}};
    }
    const queues=[queue(),queue()],signals={},disabled=new Set(),noRay=new Set();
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
    function imageMaterial(n,m){
        if(n.kind!=='UI.Image'&&n.kind!=='UI.RawImage')return false;
        if(!n.paint){
            const shader=m?.shader?.name??m?.panelName;
            if(!S.doc.spriteShaders?.[shader]?.sprite)return false;
            n.paint={layout:'sprite'};n.paintParts=[n.paint];
        }
        S.visual.setMaterial(n.paint,m||defaultMaterial(),false);
        return true;
    }
    function texture(n,p){
        for(const entry of n.ui.secondary||[])if(entry?.key)S.visual.property(p,entry.key,entry.value?.id??null);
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
    function submitted(n){
        const u=n.ui,p=n.parts[0];
        if(!u.submitted)u.submitted={};
        const snap=u.submitted;
        if(snap.picture===p.picture&&snap.uv===p.uv&&snap.mesh===p.mesh&&snap.draw&&
            u.draw?.every((x,i)=>i>3||x===snap.draw[i])&&snap.color&&
            p.color.r===snap.color.r&&p.color.g===snap.color.g&&p.color.b===snap.color.b&&p.color.a===snap.color.a)return;
        snap.picture=p.picture;snap.uv=p.uv;snap.mesh=p.mesh;
        snap.draw=u.draw?.slice();snap.color=copy(p.color);
    }
    function readback(n){
        const u=n.ui;
        if(u.canvasGeometry)return u.renderMesh;
        // A culled Graphic does not submit its first mesh. Existing uploads
        // remain observable until the Graphic rebuilds or the renderer clears.
        if(u.cull&&!u.submitted)return u.graphicCopy?.mesh||null;
        const part=u.cull?u.submitted:n.parts?.[0];
        if(!part||n.visible===false||!S.meshes||u.customGraphic&&!part.picture)return null;
        const source=part.picture||part.mesh;
        if(!source)return null;
        const [sx,sy,x,y]=(u.cull?part.draw:u.draw)||[1,1,0,0];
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
    // CanvasRenderer's static helpers own the complete attribute lists.
    // Unity 6 replaces existing entries even in AddUIVertexStream.
    function vertexStream(name,args){
        const vertices=args[0],add=name==='AddUIVertexStream';
        const full=args.length===(add?9:10);
        const fields=full?['position','color','uv0','uv1','uv2','uv3','normal','tangent']:
            ['position','color','uv0','uv1','normal','tangent'];
        const indices=add?null:args[fields.length+1];
        const replace=a=>{a.length=0;a.$version=(a.$version||0)+1};
        if(!vertices||!add&&!indices||fields.some((_,i)=>!args[i+1]))throw S.exception('A stream is null','System.ArgumentNullException');
        if(name==='CreateUIVertexStream'){
            replace(vertices);
            for(const j of indices){
                const p={$type:'UIVertex',$struct:true,uv2:M.q(0,0,0,0),uv3:M.q(0,0,0,0)};
                for(let i=0;i<fields.length;i++){
                    const stream=args[i+1];
                    if(j<0||j>=stream.length||!Number.isInteger(j))invalid('Index is outside vertex stream');
                    p[fields[i]]=copy(stream[j]);
                }
                vertices.push(p);
            }
            return;
        }
        for(let i=0;i<fields.length;i++){
            const stream=args[i+1];
            replace(stream);
            for(const item of vertices)stream.push(copy(item[fields[i]]));
        }
        if(indices){replace(indices);for(let j=0;j<vertices.length;j++)indices.push(j)}
    }
    function depth(n,relative){
        if(!S.active(n)||!n.visible)return -1;
        const owner=S.canvasSpace.nearest(n,!relative);
        if(!owner)return -1;
        let count=0;
        for(const g of S.nodes){
            if(g.ui?.ray===undefined||g.ui.order>=n.ui.order||!g.visible||!S.active(g))continue;
            if(S.canvasSpace.nearest(g,!relative)===owner)count++;
        }
        return count;
    }
    function secondary(n,name,i,key,value){
        const u=n.ui,list=u.secondary||(u.secondary=[]);
        if(name==='GetSecondaryTextureCount')return list.length;
        if(name==='SetSecondaryTextureCount'){
            if(i>=0&&Number.isInteger(i)&&i<list.length)
                for(const field of list.slice(i))if(field?.key)for(const p of n.parts||[])S.visual.property(p,field.key,null);
            resize(list,i);return;
        }
        if(!Number.isInteger(i)||i<0||i>=list.length)invalid('Invalid secondary texture slot');
        if(name==='SetSecondaryTexture'){
            const old=list[i];
            list[i]={key,value};
            // Secondary textures belong to one renderer. Material assets can
            // be shared across every canvas in a scene.
            for(const p of n.parts||[]){
                if(old?.key&&old.key!==key)S.visual.property(p,old.key,null);
                if(key)S.visual.property(p,key,value?.id??null);
            }
            return;
        }
        return name==='GetSecondaryTextureName'?list[i]?.key||'':list[i]?.value||null;
    }
    function renderer(name,x,args){
        if(name.endsWith('UIVertexStream')||name==='SplitUIVertexStreams')return vertexStream(name,args);
        const n=x.$node,u=n.ui,[a,b]=args;
        if(name.startsWith('GetSecondaryTexture')||name.startsWith('SetSecondaryTexture'))return secondary(n,name,...args);
        if(name==='get_absoluteDepth'||name==='get_relativeDepth')return depth(n,name==='get_relativeDepth');
        const pop=name.includes('Pop')||name.includes('pop');
        const values=pop?(u.popMaterials||(u.popMaterials=[])):(u.materials||(u.materials=[]));
        switch(name){
            case 'Clear':
                releaseMesh(u);u.submitted=null;u.texture=null;u.alphaTexture=null;
                u.popMaterials=[];u.materials=[];u.hasPopInstruction=false;
                if(n.paint)imageMaterial(n,null);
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
                if(!pop&&i===0&&imageMaterial(n,a)){
                    if(args.length>1&&typeof b!=='number'){
                        u.texture=b;
                        for(const p of n.parts||[])p.texture=b?.id||null;
                    }
                    return;
                }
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
    let etc;
    function etcMaterial(){
        return etc||(etc=S.visual.asset({name:'ETC1 Supported UI Material',color:[1,1,1,1],transparent:true}));
    }
    function defaultMaterial(){
        return white||(white=S.visual.asset({name:'Default UI Material',shader:'UI/Default',color:[1,1,1,1],transparent:true}));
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
            case 'get_material':case 'get_materialForRendering':
                return ('graphicMaterial' in u?u.graphicMaterial:material(n))||defaultMaterial();
            case 'get_defaultMaterial':return defaultMaterial();
            case 'set_material':
                if(u.graphicMaterial!==a){
                    u.graphicMaterial=a;
                    dirty(x,'SetMaterialDirty');notify(x,'SetMaterialDirty');
                }
                return;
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
                if(r&&'graphicMaterial' in u)renderer('SetMaterial',r,[u.graphicMaterial||defaultMaterial(),0]);
                if(r&&u.customGraphic&&hook(x,'get_mainTexture')!=null)
                    renderer('SetTexture',r,[invoke(x,'get_mainTexture')]);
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
    // The registry is itself a willRenderCanvases listener. A subscriber
    // added later must see the meshes it just uploaded. An earlier subscriber
    // can still enqueue work for the same render.
    let installed=false;
    function install(){
        if(installed)return;
        installed=true;
        signals.willRenderCanvases=S.combine(signals.willRenderCanvases,
            {id:{},receiver:null,args:0,$nativeDelegate:performUpdate});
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
        const image=(x.$node.kind==='UI.Image'||x.$node.kind==='UI.RawImage')&&'graphicMaterial' in (u||{});
        if(phase!==1&&(image&&(flags&2)||hook(x,'Rebuild')!=null||u?.customGraphic&&
            (hook(x,'UpdateGeometry')!=null||hook(x,'UpdateMaterial')!=null||flags&2&&hook(x,'get_mainTexture')!=null))){
            install();queues[1].add(x);
        }
    }
    // Interface calls can target non-Unity objects and explicit managed
    // implementations. A base Graphic call must still bypass the override.
    function element(name,x,args){
        const id=S.doc.types?.$canvasElements?.[x?.$type]?.[name]??hook(x,name);
        if(Number.isInteger(id))return S.run(id,[x,...args]);
        const n=x?.$node;
        if(name==='IsDestroyed')return +!!(!x||x.$dead||n?.dead);
        if(name==='get_transform')return n?S.component(n,'Transform'):null;
        if(!n||name!=='Rebuild')return;
        if(n.scroll===x||n.control===x&&x.$type==='UI.InputField')
            return S.ui.call(x.$type,name,x,args);
        // Toggle, Slider and Scrollbar have no player-side Rebuild work.
        if(n.control===x)return;
        if(n.ui?.customGraphic||x.$type==='UI.Image'||x.$type==='UI.RawImage'||x.$type==='UI.Text')
            return graphic(name,x,args);
    }
    function complete(x,i){
        if(x)element(i?'GraphicUpdateComplete':'LayoutComplete',x,[]);
    }
    function registry(name,args){
        install();
        const [x]=args;
        if(name==='IsRebuildingLayout')return +(phase===0);
        if(name==='IsRebuildingGraphics')return +(phase===1);
        if(name==='UnRegisterCanvasElementForRebuild'||name==='DisableCanvasElementForRebuild'){
            for(let i=0;i<2;i++)if(phase!==i){
                complete(x,i);
                if(name==='DisableCanvasElementForRebuild')queues[i].disable(x);
                else queues[i].delete(x);
            }
            return;
        }
        const i=name.includes('Layout')?0:1;
        if(!x||i&&phase===1||!i&&queues[0].has(x))return 0;
        return queues[i].add(x);
    }
    function flush(){
        if(flushing)return;
        if(S.ui?.clipping)install();
        flushing=true;
        try{
            S.broadcast(signals.preWillRenderCanvases,[]);
            S.broadcast(signals.willRenderCanvases,[]);
        }finally{flushing=false}
    }
    function performUpdate(){
        function depth(x){
            let height=0;
            const node=element('get_transform',x,[])?.$node;
            for(let p=node&&S.map[node.parent];p;p=S.map[p.parent])height++;
            return height;
        }
        // Check both queues before either phase. Destroyed managed
        // entries still get completion so they can release their state.
        for(let i=0;i<2;i++){
            const q=queues[i];
            for(let j=q.size-1;j>=0;j--){
                const x=q.rows[j];
                if(element('IsDestroyed',x,[])){q.delete(x);complete(x,i)}
            }
        }
        try{
            for(let i=0;i<2;i++){
                phase=i;
                const q=queues[i];
                if(!i)q.sort((a,b)=>depth(a)-depth(b));
                for(let step=i?3:0;step<(i?5:3);step++){
                    if(step===1)S.layout?.flush();
                    // Layout callbacks can enqueue another element in the
                    // same pass. Graphic re-entry is rejected by registry.
                    for(let j=0;j<q.size;j++){
                        const x=q.rows[j];
                        if(x.$dead||x.$node?.dead)continue;
                        try{element('Rebuild',x,[step])}
                        catch(error){S.reportCallback(error,'Rebuild')}
                    }
                }
                for(let j=0;j<q.size;j++)complete(q.rows[j],i);
                q.clear();
                if(!i){phase=-1;S.ui?.clipping?.refresh()}
            }
        }finally{phase=-1}
    }
    function event(name,x,args){
        if(name.endsWith('_additionalShaderChannels')){
            if(name.startsWith('get_'))return x.$node.ui.channels||0;
            x.$node.ui.channels=args[0]|0;return;
        }
        const key=name.slice(name.indexOf('_')+1);
        signals[key]=S.combine(signals[key],args[0],name.startsWith('remove_'));
    }
    // A derived Graphic can inspect the registry on either side of a
    // move. Keep the old live lists accurate during its before callback,
    // then query the new canvas *after* the Transform has been relinked.
    const moving=new Set();
    function invalidate(x,method){
        if(hook(x,method)!=null)return invoke(x,method);
        if(method==='SetAllDirty')return dirtyAll(x);
        dirty(x,method);
        notify(x,method);
        if(method==='SetLayoutDirty')S.layout?.mark(x.$node);
    }
    function dirtyAll(x){
        if(!alive(x))return;
        for(const channel of channels)invalidate(x,'Set'+channel+'Dirty');
        if(x.$node.ui?.sprite!==undefined)x.$node.ui.rebuild=true;
    }
    function parentChanged(x,before,maskable){
        if(!alive(x))return;
        const n=x.$node,owner=canvas(n);
        if(before){
            moving.add(x);
            refreshList(owner);
            S.layout?.mark(n);
            return;
        }
        moving.delete(x);
        if(!enabled(x))return;
        graphics('RegisterGraphicForCanvas',[owner,x]);
        invalidate(x,'SetAllDirty');
        if(maskable&&enabled(x)){
            S.ui?.masks?.mark();
            S.ui?.clipping?.connect(n,true);
            invalidate(x,'SetMaterialDirty');
        }
    }
    function inheritedParent(n,event){
        if(!n.ui||n.ui.ray===undefined||event==='OnTransformChildrenChanged')return;
        const x=drawable(n);
        if(!x||S.doc.types?.[x.$type]?.[event]!=null)return;
        parentChanged(x,event==='OnBeforeTransformParentChanged',
            S.component(n,'UI.MaskableGraphic')===x);
    }
    function refreshList(owner){
        const both=lists.get(owner);
        if(!both)return;
        both[0].length=both[1].length=0;
        for(const n of S.nodes)if(n.ui&&n.ui.ray!==undefined&&!n.dead&&!n.prefab&&S.active(n)&&canvas(n)===owner){
            const c=drawable(n);
            if(!enabled(c)||disabled.has(c)||moving.has(c))continue;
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
            lists.delete(c);disabled.delete(c);noRay.delete(c);moving.delete(c);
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
        if(S.layout?.supports(type))return S.layout.create(n,type);
        if(n.components[type])return n.components[type];
        const u=n.ui;
        if(S.ui.controlType(type))return S.ui.createControl(n,type);
        if((type==='UI.Image'||type==='UI.RawImage'||type==='UI.Text')&&S.component(n,'UI.Graphic'))return null;
        const c=S.attach(n,type);
        if(type==='UI.RectMask2D'||type==='UI.Mask'){
            const stencil=type==='UI.Mask';
            u.mask={enabled:true,rectOnly:stencil,show:true,stencil};
            S.ui.clipping.attach(n,u,c);
            S.ui.masks?.attach(n);
        }
        if(type==='Canvas'){
            u.canvas=true;
            S.ui.masks?.attach(n);
        }
        if(type==='CanvasGroup')u.group={alpha:1,blocks:true,interact:true,ignore:false};
        if(type==='UI.Text'){
            if(!n.components.CanvasRenderer)S.attach(n,'CanvasRenderer');
            n.kind=type;n.visible=true;
            u.ray=true;u.maskable=true;
            S.typography.create(n);
            S.ui.visibility(n,S.active(n));
            S.layout?.mark(n);
        }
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
        n.raw={...n.raw,kind:n.kind,ui:{...n.raw.ui,canvas:u.canvas,ray:u.ray,group:u.group,control:u.control,mask:u.mask?n.raw.ui.mask||{enabled:true,rectOnly:u.mask.rectOnly,show:true,stencil:u.mask.stencil}:undefined}};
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
    return {install,renderer,graphic,element,registry,dirty,notify,parentChanged,inheritedParent,dirtyAll,submitted,defaultMaterial,etcMaterial,flush,cull,event,graphics,dispose,add,prepare,dimensions};
}
