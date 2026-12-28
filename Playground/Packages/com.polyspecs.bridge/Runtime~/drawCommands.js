// Commands are recorded by value, except for references to Unity resources.
// Transient draws never enter the GameObject hierarchy or physics world.
function polyDrawCommands(M,S){
    const {v,copy,ar,q}=M;
    const identifier='Rendering.RenderTargetIdentifier',bufferType='Rendering.CommandBuffer';
    const temps=new Map(),passes=new Map(),draws=[],pool=[];
    const attached=new Map();
    let currentMaterial=null,level=0;
    const fail=message=>{throw S.exception('Render command: '+message)};
    const rt=(op,x,...args)=>S.targets.call('RenderTexture',op,x,args);
    const matrix=(method,x,...args)=>S.values.call('Matrix4x4',method,x,args);
    const identity=()=>matrix('get_identity',null);
    const store=(target,value)=>{
        if(target?.$ref)S.write(target,value);
        else if(target)Object.assign(target,value);
        return value;
    };
    const events=Object.create(null),buffers=[];
    let context=null,contextNumber=0;
    function eventCall(name,fn){
        const key=name.slice(name.indexOf('_')+1);
        events[key]=S.combine(events[key],fn,name.startsWith('remove_'));
    }
    function frame(cameras,draw,manual=false){
        S.host?.beginPipeline();
        S.features?.beginPipeline();
        const previous=context;
        context={$type:'Rendering.ScriptableRenderContext',$struct:true,id:++contextNumber};
        const list=cameras.map(n=>n.components.Camera);
        try{
            S.broadcast(events.beginContextRendering,[context,list]);
            S.broadcast(events.beginFrameRendering,[context,list.slice()]);
            for(const camera of list.slice()){
                const n=camera?.$node;
                if(n&&!n.dead&&(manual||camera.$enabled)&&S.active(n))draw(n);
            }
            S.broadcast(events.endFrameRendering,[context,list.slice()]);
            S.broadcast(events.endContextRendering,[context,list]);
        }finally{
            context=previous;
        }
    }
    function cameraEvent(cam,end){
        if(context)S.broadcast(end?events.endCameraRendering:events.beginCameraRendering,[context,cam]);
    }
    function contextCall(name,x,args){
        const [a]=args;
        if(name==='Equals')return +(x.id===a?.id);
        if(!context||x.id!==context.id)fail('This rendering context is no longer active');
        if(name==='ExecuteCommandBuffer'){
            const cam=S.cameras.call('get_current',null,[])?.$node;
            return execute(a,cam);
        }
        if(name==='Submit')return;
        if(name==='Cull'||name==='CreateRendererList'||name==='DrawRenderers')return S.features.contextCall(name,args);
        fail(name);
    }
    function bufferPool(name,value){
        if(name==='Get'){
            const b=buffers.pop()||{$type:bufferType,records:[]};
            b.name=value||'';b.pooled=false;
            return b;
        }
        if(!value||value.pooled||value.$dead)fail('Buffer is missing or already released');
        for(const list of attached.values())if(list.some(slot=>slot.buffer===value))
            fail('Remove the buffer from its camera before returning it');
        value.records.length=0;
        value.pooled=true;
        if(buffers.length<128)buffers.push(value);
    }
    function spriteParamCall(name,target,args){
        if(name==='.ctor')return store(target,{$type:'SpriteParams',$struct:true,
            sprite:args[0],color:copy(args[1]??M.color(1,1,1,1)),maskInteraction:args[2]||0});
        return copy(S.get(target)[name.slice(4)]);
    }
    function orderFor(params){
        const id=params.sortingLayerID||0;
        if(!id)return 0;
        if(!S.sorting?.lookup('IsValid',null,id))fail('Invalid sorting layer');
        return S.sorting.lookup('GetLayerValueFromID',null,id);
    }
    function decorate(n,params,instance,layer){
        n.sortLayer=layer;n.order=params.sortingOrder||0;
        n.shaderUser=instance?.rendererShaderUserValue??params.rendererShaderUserValue??0;
        n.renderingLayerMask=instance?.renderingLayerMask??params.renderingLayerMask??1;
        n.prevObjectToWorld=instance?.prevObjectToWorld?copy(instance.prevObjectToWorld):null;
    }
    function spriteDraw(params,sp,submesh,m,instance,index,layer,run=null){
        const sprite=sp?.sprite;
        if(!sprite||sprite.$dead)fail('Invalid Sprite');
        if(submesh!==0)fail('Only submesh 0 of an exported sprite is available');
        if(!Number.isInteger(params.layer)||params.layer<0||params.layer>31)fail('Invalid layer');
        if(!params.material||params.material.$dead)fail('A material is required');
        if(!m||m.$type!=='Matrix4x4')fail('Missing sprite instance transform');
        S.step();
        const id=draws.length;
        let n=pool[id];
        if(!n||n.kind!=='SpriteRenderer'){
            n=pool[id]={id:-1000000-id,parent:0,active:true,visible:true,raw:{},
                tag:'Untagged',name:'Transient sprite '+id,kind:'SpriteRenderer',components:Object.create(null),scripts:[]};
            S.attach(n,'SpriteRenderer');
        }
        n.p=matrix('GetPosition',m);n.q=matrix('get_rotation',m);n.s=matrix('get_lossyScale',m);
        n.layer=params.layer;n.onlyCamera=params.camera?.$node;
        decorate(n,params,instance,layer);
        n.sprite=sprite;n.bounds={center:sprite.center,size:sprite.size};
        n.spriteRun=run;n.spriteMatrix=run?copy(m):null;
        if(run&&!index)run.first=n;
        const a=sp.color,b=instance?.spriteColor;
        const tint=b?M.color(a.r*b.r,a.g*b.g,a.b*b.b,a.a*b.a):copy(a);
        n.parts=[{mesh:sprite.mesh,texture:sprite.texture,transparent:true,color:tint}];
        n.paint={layout:'sprite'};n.paintParts=[n.paint];
        S.visual.setMaterial(n.paint,params.material,false);
        n.block=null;
        if(params.matProps)applyBlock(n.components.SpriteRenderer,params.matProps,index);
        n.maskInteraction=sp.maskInteraction;n.stencilRead=0;
        if(n.maskInteraction)S.spriteMasks.attach(n,n);
        draws.push(n);
    }
    function instanceSource(data){
        if(Array.isArray(data))return {values:data,first:0,length:data.length};
        if(data?.$buffer)return instanceSource(S.buffers.toArray(data));
        if(data&&Number.isInteger(data.first)&&Number.isInteger(data.length)&&
            data.first>=0&&data.length>=0&&(!data.length||data.values&&data.first+data.length<=data.values.length))
            return data;
        fail('Invalid instance data');
    }
    function renderInstances(params,asset,submesh,data,count,start=0,sprite=false){
        const {values,first,length}=instanceSource(data);
        if(start<0||!Number.isInteger(start)||start>length)fail('Invalid start instance');
        if(count===-1||count===undefined)count=length-start;
        if(!Number.isInteger(count)||count<0||count>length-start||count>1023)fail('Invalid instance count');
        const layer=orderFor(params);
        const run=sprite&&count?{count}:null;
        for(let i=0;i<count;i++){
            const record=values[first+start+i];
            const m=record?.objectToWorld??record;
            if(m?.$type!=='Matrix4x4')fail('Missing objectToWorld transform');
            if(sprite)spriteDraw(params,asset,submesh,m,record,i,layer,run);
            else{
                submit(asset,m,params.material,params.layer,params.camera?.$node,submesh,params.matProps,i);
                decorate(draws[draws.length-1],params,record,layer);
            }
        }
    }
    function paramCall(name,target,args){
        const k=name.slice(4),x=S.get(target),a=args[0];
        if(name==='.ctor')return store(target,{$type:'RenderParams',$struct:true,material:a,layer:0,
            renderingLayerMask:1,camera:null,rendererPriority:0,matProps:null,worldBounds:S.zero('Bounds'),
            sortingLayerID:0,sortingOrder:0,rendererShaderUserValue:0,forceMeshLod:-1,meshLodSelectionBias:0,
            shadowCastingMode:0,receiveShadows:0,lightProbeUsage:0,reflectionProbeUsage:0,motionVectorMode:0});
        if(name.startsWith('get_'))return copy(x[k]);
        x[k]=copy(a);
    }
    function idCall(name,target,args,param){
        const x=S.get(target),[a,b,c,d]=args;
        if(name==='.ctor'||name==='op_Implicit'){
            const id={$type:identifier,$struct:true};
            if(a?.$type===identifier)Object.assign(id,a);
            else if(a?.$type==='RenderBuffer')Object.assign(id,S.targets.attachments.handle(a));
            else if(param.endsWith('BuiltinRenderTextureType'))id.builtin=a;
            else if(typeof a==='number'||typeof a==='string')id.key=S.visual.propertyName(a);
            else id.texture=a;
            id.mip=b??0;id.face=c??-1;id.slice=d??0;
            return store(target,id);
        }
        const left=x||a,right=x?a:b;
        if(name==='GetHashCode'){
            // The concrete native pointer and instance ID are not portable.
            const key=String(left.key??left.builtin??left.texture?.id??'');
            let h=left.buffer||0;
            for(let i=0;i<key.length;i++)h=(Math.imul(h,31)+key.charCodeAt(i))|0;
            return (h^left.mip^(left.face<<8)^(left.slice<<16))|0;
        }
        const equal=right?.$type===identifier&&left.texture===right.texture&&left.key===right.key&&left.builtin===right.builtin&&
            left.buffer===right.buffer&&left.display===right.display&&(left.mip??0)===(right.mip??0)&&
            (left.face??-1)===(right.face??-1)&&(left.slice??0)===(right.slice??0);
        return +(name==='op_Inequality'?!equal:equal);
    }
    function texture(id,camera){
        if(id?.$type!==identifier)return id||null;
        S.targets.attachments.slice(id.mip,id.face,id.slice);
        if(id.key!==undefined){
            const t=temps.get(id.key)||S.visual.shaderValue('GetGlobalTexture',id.key);
            if(!t)fail('Unknown texture '+id.key);
            return t;
        }
        if(id.builtin===1)return S.targets.active;
        if(id.builtin===2){
            const t=S.visual.texture(camera?.projection?.target);
            if(!t)fail('CameraTarget requires a game RenderTexture');
            return t;
        }
        if(id.builtin)fail('G-buffer, shadow and depth attachments are not exported');
        return id.texture||null;
    }
    function releaseTemp(key){
        const t=temps.get(key);
        if(!t)return;
        if(S.visual.shaderValue('GetGlobalTexture',key)===t)S.visual.shaderValue('SetGlobalTexture',key,null);
        rt('ReleaseTemporary',null,t);temps.delete(key);
    }
    function temporary(args,camera,sig){
        const [a,b,c,d=0,e=0,f=7,g=0,h=1]=args;
        const key=S.visual.propertyName(a),data=b?.$type==='RenderTextureDescriptor';
        releaseTemp(key);
        const frame=camera&&S.visual.texture(camera.projection.target);
        const width=frame?.width||S.screen.width,height=frame?.height||Math.round(width/(S.doc.aspect||1.5));
        const dim=(x,y)=>x===-1?y:x;
        let t;
        if(data)t=rt('GetTemporary',null,{...b,width:dim(b.width,width),height:dim(b.height,height)});
        else if(S.formats&&sig){
            const graphics=sig.includes('/GraphicsFormat'),offset=graphics?6:7;
            const def=S.targets.descriptor([dim(b,width),dim(c,height),d,f,g,h],true,true,graphics?
                'Int32/Int32/Int32/GraphicsFormat/Int32':'Int32/Int32/Int32/RenderTextureFormat/RenderTextureReadWrite/Int32');
            def.enableRandomWrite=!!args[offset+1];
            def.memoryless=args[offset+2]||0;
            def.useDynamicScale=!!args[offset+3];
            t=rt('GetTemporary',null,def);
        }else t=rt('GetTemporary',null,dim(b,width),dim(c,height),d,f,g,h);
        t.filter=data?c??0:e;
        temps.set(key,t);
        S.visual.shaderValue('SetGlobalTexture',key,t);
    }
    function clearTemps(){
        for(const key of Array.from(temps.keys()))releaseTemp(key);
    }
    function cameraCall(name,n,args){
        const [event,buffer]=args;
        let slots=attached.get(n);
        if(!slots)attached.set(n,slots=[]);
        if(name==='get_commandBufferCount')return slots.length;
        if(name==='GetCommandBuffers')return slots.filter(t=>t.event===event).map(t=>t.buffer);
        if(name==='AddCommandBuffer'){
            if(!buffer||buffer.$dead||buffer.pooled)fail('Missing command buffer');
            if(slots.length>=128)fail('Too many camera command buffers');
            slots.push({event,buffer});return;
        }
        if(name==='RemoveAllCommandBuffers'){attached.delete(n);return}
        attached.set(n,slots.filter(t=>t.event!==event||name==='RemoveCommandBuffer'&&t.buffer!==buffer));
    }
    function runEvent(camera,after){
        const list=attached.get(camera);
        if(!list?.length)return;
        const order=after?[11,12,13,14,15,16,17,18,19,20]:[0,1,2,3,4,5,21,22,6,7,8,9,23,24,10];
        for(const event of order)for(const slot of list.slice())
            if(slot.event===event&&!slot.buffer.$dead)execute(slot.buffer,camera);
    }
    function dispose(buffer){
        if(!buffer||buffer.$dead)return;
        if(buffer.pooled)fail('This command buffer has already been returned');
        for(const [n,slots] of attached)if(slots.some(s=>s.buffer===buffer))
            attached.set(n,slots.filter(s=>s.buffer!==buffer));
        buffer.records.length=0;buffer.$dead=true;
    }
    function begin(){
        for(const draw of draws){
            if(draw.kind==='SpriteRenderer'&&draw.maskInteraction)S.spriteMasks.dispose(draw);
            draw.submitted=false;
            S.visual.release(draw);
        }
        // Keep the latest working set. A one-frame reflection or cutscene
        // must not pin borrowed meshes and cameras after it disappears.
        if(pool.length>draws.length)pool.length=draws.length;
        draws.length=0;passes.clear();
        for(const n of attached.keys())if(n.dead)attached.delete(n);
    }
    function customView(context){
        const t=S.targets.active,cam=context.camera;
        const rect=context.viewport;
        if(context.graph&&(context.inlineView||!rect&&!context.matrix&&!context.project))return cam;
        if(!t){
            if(rect&&(rect.x||rect.y||rect.width!==S.screen.width||rect.height!==S.screen.height))
                fail('Use a game RenderTexture for a partial command viewport');
            return cam;
        }
        if(!rect&&t.id===cam?.projection?.target&&!context.matrix&&!context.project)return cam;
        if(t.temp)fail('A transient mesh draw needs a persistent color destination');
        // Explicit command destinations have no implicit scene geometry.
        let pass=context.pass;
        if(!pass||pass.info.target!==t.id){
            const reference=cam||S.map[S.doc.camera];
            if(!reference)fail('A camera is required for mesh draws');
            const pose=S.cameras.motion(reference);
            const n={active:true,raw:{},components:{Camera:{$enabled:true}},p:pose.p,q:pose.q,s:v(1,1,1)};
            const l=n.projection={...reference.projection,mask:-1,onlyDraws:true,aspect:t.width/t.height,target:t.id};
            if(rect)l.drawViewport=[rect.x/t.width,rect.y/t.height,rect.width/t.width,rect.height/t.height];
            if(context.matrix)l.customView=context.matrix;
            if(context.project)l.customProjection=context.project;
            if(!context.clear&&Array.from(passes.values()).some(p=>p.info.target===t.id))l.clearFlags=4;
            else if(t.background){l.clear=t.background;l.color=true;l.clearFlags=2}
            else l.clearFlags=4;
            if(passes.size>=16)fail('Use at most 16 command views per frame');
            context.clear=false;
            context.pass=pass={n,info:l,pose:S.cameras.motion(n)};
            passes.set(passes.size,pass);
        }
        return pass.n;
    }
    // DrawRenderer can submit the same object through several queue
    // ranges and cameras. Its world matrix already contains the exact
    // float columns used by Transform.localToWorldMatrix. Decompose each
    // immutable snapshot once. Never cache a mutable DrawMesh argument.
    const poses=new WeakMap();
    function rendererPose(node){
        const columns=S.unityMatrix(node);
        let result=poses.get(columns);
        if(!result){
            const [a,b,c,p]=columns;
            result={p,q:M.matrixRotation(a,b,c),s:M.matrixScale(a,b,c)};
            poses.set(columns,result);
        }
        return result;
    }
    function submit(mesh,m,material,layer,camera,submesh,block,instance=-1,renderer=null,pose=null){
        if(!material||material.$dead)fail('A material is required');
        if(!renderer&&(!mesh||mesh.$dead||!mesh.parts))fail('A readable triangle mesh is required');
        if(!Number.isInteger(layer)||layer<0||layer>31)fail('Invalid layer');
        if(!Number.isInteger(submesh)||submesh<0||submesh>=(renderer?renderer.parts.length:mesh.parts.length))
            fail('Invalid submesh');
        // 1,023 is the maximum for one instanced command. Renderer lists,
        // other cameras and later batches may each submit more geometry.
        S.step();
        const index=draws.length;
        let n=pool[index];
        if(!n||n.kind!=='MeshRenderer'){
            n=pool[index]={id:-1000000-index,parent:0,active:true,visible:true,raw:{},order:0,sortLayer:0,
                tag:'Untagged',name:'Transient draw '+index,kind:'MeshRenderer',parts:[{}],components:Object.create(null),scripts:[]};
            S.attach(n,'MeshRenderer');
        }
        if(pose){
            n.p=copy(pose.p);n.q=copy(pose.q);n.s=copy(pose.s);
        }else{
            n.p=matrix('GetPosition',m);n.q=matrix('get_rotation',m);n.s=matrix('get_lossyScale',m);
        }
        n.order=n.sortLayer=n.shaderUser=0;n.renderingLayerMask=1;n.prevObjectToWorld=null;
        const projection=camera?.projection;
        const view=projection?.customView?S.cameras.motion(camera):null;
        n.reverseFaces=S.targets.reverseFaces(projection,view);
        n.graphDraw=false;n.stateBlock=null;n.drawOrder=undefined;n.onlyCamera=camera;n.layer=layer;n.selectedSubmesh=submesh;
        // DrawRenderer shares the current rig and deformation buffers.
        // Clear every borrowed reference when a pooled slot draws a static
        // mesh or a different submesh on the next frame.
        n.skin=renderer?.skin||null;
        n.morph=renderer?.morph||null;
        n.cloth=renderer?.cloth||null;
        if(renderer){
            n.drawMesh=null;n.parts[0]={...renderer.parts[submesh],material:null,overrides:null};
            n.bounds=renderer.bounds;
        }else{
            n.parts[0]={};n.drawMesh={mesh};n.bounds={center:ar(mesh.bounds.center),size:ar(mesh.bounds.size)};
        }
        n.block=null;
        const r=n.components.MeshRenderer;
        S.visual.call('Renderer','set_sharedMaterial',r,[material]);
        if(block)applyBlock(r,block,instance);
        draws.push(n);
    }
    function applyBlock(r,block,instance){
        const values=Object.assign(Object.create(null),block.values);
        if(instance>=0)for(const key in values)if(key.startsWith('$array:')){
            const a=values[key];
            if(instance<a.length){
                const prop=key.slice(7),value=a[instance];
                values[prop]=prop==='color'&&value?.w!==undefined?M.color(...ar(value)):copy(value);
            }
        }
        S.visual.call('Renderer','SetPropertyBlock',r,[{values}]);
    }
    const trs=(p,r)=>matrix('TRS',null,p,r,v(1,1,1));
    function instances(mesh,ix,mat,matrices,count,block,layer=0,cam=null){
        const list=Array.isArray(matrices)?matrices:matrices?.values;
        if(!list||!Number.isInteger(count)||count<0||count>list.length||count>1023)fail('Invalid instance count');
        for(let i=0;i<count;i++)submit(mesh,list[i],mat,layer,cam,ix,block,i);
    }
    function graphics(name,args){
        const [a,b,c,d,e,f,g,h,i,j]=args;
        if(name==='ExecuteCommandBuffer')return execute(a);
        if(name==='RenderSpriteInstanced')return renderInstances(S.get(a),S.get(b),c,d,-1,0,true);
        if(name==='RenderMeshInstanced')return renderInstances(S.get(a),b,c,d,e,f);
        if(name==='RenderSprite'){
            const params=S.get(a);
            return spriteDraw(params,S.get(b),c,d,null,-1,orderFor(params));
        }
        if(name==='RenderMesh'){
            const params=S.get(a),layer=orderFor(params);
            submit(b,S.get(d),params.material,params.layer,params.camera?.$node,c,params.matProps);
            decorate(draws[draws.length-1],params,null,layer);
            return;
        }
        const transform=b.$type==='Matrix4x4'?b:null;
        if(name==='DrawMeshInstanced'){
            // Compiled List<T> and T[] both use arrays. The overload with an
            // explicit instance count has an integer in the fifth slot.
            const count=typeof e==='number';
            return instances(a,b,c,d,count?e:d.length,count?f:e,count?i??0:h??0,(count?j:i)?.$node);
        }
        if(name==='DrawMeshNow')return submit(a,transform||trs(b,c),currentMaterial,0,
            customView({camera:S.cameras.call('get_current',null,[])?.$node}),Math.max(0,(transform?c:d)??0),null);
        if(name==='DrawMesh'){
            const cam=transform?e:f;
            return submit(a,transform||trs(b,c),transform?c:d,transform?d:e,cam?.$node,(transform?f:g)??0,transform?g:h);
        }
        fail(name);
    }
    // Execution temporarily owns the Unity camera constants. Other
    // shader globals, including URP's inverse projection and inverse
    // view-projection, are ordinary writes and survive execution.
    function rememberView(ctx){
        if(ctx.viewBefore)return;
        ctx.viewBefore=S.visual.shaderValue('GetGlobalMatrix','unity_MatrixV');
    }
    function restoreView(ctx){
        const view=ctx.viewBefore;
        if(!view)return;
        const proj=S.targets.call('GL','GetGPUProjectionMatrix',null,[identity(),false]);
        const put=(key,m)=>S.visual.shaderValue('SetGlobalMatrix',key,m);
        put('unity_MatrixV',view);
        put('unity_MatrixInvV',matrix('get_inverse',view));
        put('glstate_matrix_projection',proj);
        put('unity_MatrixVP',matrix('op_Multiply',null,proj,view));
    }
    function run(rec,context){
        // The command stream owns its raster override. Do not change a
        // script's GL state, or let a later command mutate earlier draws.
        if(rec[0]==='SetInvertCulling'){context.invertFaces=!!rec[1][0];return}
        const first=draws.length;
        const value=apply(rec,context);
        if(context.invertFaces!==undefined&&context.invertFaces!==S.targets.invert)
            for(let j=first;j<draws.length;j++)draws[j].reverseFaces=!draws[j].reverseFaces;
        return value;
    }
    function apply(rec,context){
        const [op,args,param]=rec,[a,b,c,d,e,f]=args,{camera}=context;
        const image=key=>texture(key,camera);
        if(op==='RequestReadback')return S.readbacks.call(param,null,args,rec[3]);
        if(S.compute&&(op==='SetBufferBytes'||S.compute.command(op)))return S.compute.execute(op,args,image);
        switch(op){
            case 'BeginSample':case 'EndSample':return;
            case 'DrawRendererList':return S.features.drawList(a,null,null,context.invertFaces!==undefined);
            case 'FeatureBlit':return S.features.blit(...args);
            case 'DrawProcedural':return S.features.drawTriangle(args,context);
            case 'GetTemporaryRT':return temporary(args,camera,rec[3]);
            case 'ReleaseTemporaryRT':return releaseTemp(S.visual.propertyName(a));
            case 'SetRenderTarget':
                context.viewport=null;context.pass=null;context.clear=false;
                return S.targets.attachments.bind(args,rec[3],image);
            case 'SetViewport':
                if(!a||!(a.width>0&&a.height>0)||!Number.isFinite(a.x+a.y+a.width+a.height))fail('Invalid viewport');
                context.viewport=a;context.pass=null;return;
            case 'SetSinglePassStereo':
                if(a<0||a>3)fail('Invalid single-pass stereo mode');
                // This state affects only an XR display. The exported game
                // camera is mono. Physical viewer eyes belong to Snap OS.
                if(camera?.projection?.stereoEnabled&&a)fail('XR display required for single-pass stereo');
                context.stereo=a;return;
            case 'EnableKeyword':case 'DisableKeyword':case 'SetKeyword':
                return a?.$type==='Rendering.GlobalKeyword'?S.call('Shader',op,null,args):S.call(a.$type,op,a,args.slice(1));
            case 'EnableShaderKeyword':case 'DisableShaderKeyword':
                return S.visual.call('Shader',op==='EnableShaderKeyword'?'EnableKeyword':'DisableKeyword',null,args);
            case 'ClearRenderTarget':{
                if(Array.isArray(b)&&b.length!==1)fail('Expected one clear color');
                const value=Array.isArray(b)?b[0]:b;
                if(S.features?.clearCommand(Array.isArray(b)?[a,value,c,d]:args,param))return;
                const flags=param.endsWith('RTClearFlags');
                context.clear=flags?!!(a&1):!!b;context.pass=null;
                return S.targets.call('GL','Clear',null,flags?[!!(a&2),!!(a&1),value,c]:args);
            }
            case 'SetGlobalMatrix':{
                const key=S.visual.propertyName(a);
                if(key==='unity_MatrixV'||key==='unity_MatrixInvV'||key==='glstate_matrix_projection'||key==='unity_MatrixVP')
                    rememberView(context);
                return S.visual.shaderValue(op,a,b);
            }
            case 'SetProjectionMatrix':rememberView(context);context.project=a;context.pass=null;return;
            case 'SetViewMatrix':rememberView(context);context.matrix=a;context.pass=null;return;
            case 'SetViewProjectionMatrices':rememberView(context);context.matrix=a;context.project=b;context.pass=null;return;
            case 'SetGlobalTexture':
                if(c!==undefined&&c!==0&&c!==3)fail('Only a color attachment can be sampled as a global texture');
                return S.visual.shaderValue(op,a,image(b));
            case 'CopyTexture':
                if(args.length===2&&S.features?.copyCommand(op,args,camera))return;
                return S.targets.transfer(args,image);
            case 'Blit':{
                context.viewport=null;context.pass=null;
                const slices=rec[3]?.endsWith('/Int32/Int32');
                if(slices&&args.slice(-2).some(x=>x!==0&&x!==-1))fail('Only the first 2D texture slice is supported');
                const pass=slices?args.slice(0,-2):args;
                if(S.features?.copyCommand(op,pass,camera))return;
                return S.targets.call('Graphics',op,null,[image(a),image(b),pass[2],pass[3]]);
            }
            case 'DrawMesh':{
                if(e>0)fail('Use the first material pass');
                return submit(a,b,c,0,customView(context),d??0,f);
            }
            case 'DrawRenderer':{
                if(d>0)fail('Use the first material pass');
                const n=a?.$node;
                if(!n||n.dead)return;
                const pose=rendererPose(n);
                if(n.drawMesh)return submit(S.meshes.renderMesh(n),null,b,n.layer,customView(context),c??0,null,-1,null,pose);
                if((n.kind!=='MeshRenderer'&&n.kind!=='SkinnedMeshRenderer')||!n.parts?.length)
                    fail('DrawRenderer requires a mesh or skinned mesh renderer');
                return submit(null,null,b,n.layer,customView(context),c??0,null,-1,n,pose);
            }
            case 'DrawMeshInstanced':
                if(d>0)fail('Use the first material pass');
                return instances(a,b,c,e,f??e.length,args[6],0,customView(context));
        }
        if(op.startsWith('SetGlobal'))return S.visual.shaderValue(op,a,b);
        fail(op);
    }
    function execute(buffer,camera=null){
        if(!buffer||buffer.$dead||buffer.pooled)fail('Cannot execute a released buffer');
        if(level>=8)fail('Command execution is nested too deeply');
        const previous=S.targets.active,ctx={camera};
        level++;
        try{
            for(const rec of buffer.records)run(rec,ctx);
        }finally{
            level--;
            restoreView(ctx);
            rt('set_active',null,previous?.$dead?null:previous);
            if(!camera&&!level)clearTemps();
        }
    }
    function record(arg){
        if(Array.isArray(arg))return arg.map(copy);
        if(arg?.$type==='Rendering.RenderTargetBinding'){
            const b=copy(arg);
            for(const k of ['colorRenderTargets','colorLoadActions','colorStoreActions'])
                if(b[k])b[k]=b[k].map(copy);
            return b;
        }
        if(arg?.$type==='MaterialPropertyBlock')return {...arg,values:Object.assign(Object.create(null),arg.values)};
        return copy(arg);
    }
    function immediate(context,name,args,param){
        run([name,args.map(record),param,''],context);
    }
    function call(type,name,target,args,param='',signature='',mode){
        if(type==='Rendering.CommandBufferPool')return bufferPool(name,args[0]);
        if(type==='Rendering.RenderPipelineManager')return eventCall(name,args[0]);
        if(type==='Rendering.ScriptableRenderContext')return contextCall(name,S.get(target),args);
        if(type===identifier)return idCall(name,target,args,param);
        if(type==='RenderParams')return paramCall(name,target,args);
        if(type==='SpriteParams')return spriteParamCall(name,target,args);
        if(type==='Graphics'){
            // Graphics queues geometry for every matching camera. Command
            // buffer records and DrawMeshNow already name a specific pass.
            if(name==='ExecuteCommandBuffer'||name==='DrawMeshNow')return graphics(name,args);
            const first=draws.length;
            const result=graphics(name,args);
            for(let i=first;i<draws.length;i++)draws[i].submitted=true;
            return result;
        }
        const x=S.get(target);
        if(type==='Camera')return cameraCall(name,x.$node,args);
        if(type==='Material'){
            if(args[0]!==0||!x||x.$dead)return 0;
            currentMaterial=x;return 1;
        }
        // The shader key is an in parameter. A command captures its value
        // now and applies it to the original material at execution time.
        if(name==='EnableKeyword'||name==='DisableKeyword'||name==='SetKeyword')args=args.map(S.get);
        if(x?.$graphCommand)return S.features.graphCommand(x,name,args,param);
        if(name==='.ctor')return {$type:bufferType,name:'Unnamed command buffer',records:[]};
        if(name==='Dispose'||name==='Release')return dispose(x);
        if(x.$dead||x.pooled)fail('The command buffer has been released');
        if(name==='Clear'){x.records.length=0;return}
        if(name==='get_name')return x.name;
        if(name==='set_name'){x.name=args[0];return}
        if(x.records.length>=4096)fail('A buffer can contain up to 4096 commands');
        if(name.startsWith('RequestAsyncReadback')||name==='WaitAllAsyncReadbackRequests'){
            // Record handles, not the data. Earlier commands can update
            // the same texture or buffer before this command is executed.
            x.records.push(['RequestReadback',args.map(v=>v?.$buffer?copy(v):v),name,mode]);
            return;
        }
        const captured=S.compute?.capture(name,args,mode);
        x.records.push(captured||[name,args.map(record),param,signature]);
    }
    return {begin,immediate,runEvent,dispose,clearTemps,call,draws,passes,frame,cameraEvent,execute,texture,bufferPool,get context(){return context}};
}
