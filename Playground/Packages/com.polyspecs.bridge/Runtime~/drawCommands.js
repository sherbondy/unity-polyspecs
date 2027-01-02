// Commands are recorded by value, except for references to Unity resources.
// Transient draws never enter the GameObject hierarchy or physics world.
function polyDrawCommands(M,S){
    const {v,copy,ar,q}=M;
    const identifier='Rendering.RenderTargetIdentifier',bufferType='Rendering.CommandBuffer';
    const temps=new Map(),passes=new Map(),draws=[],pool=[];
    const attached=new Map();
    let currentMaterial=null,currentPass=0,level=0;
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
    let context=null,stream=null,contextNumber=0;
    function eventCall(name,fn){
        const key=name.slice(name.indexOf('_')+1);
        events[key]=S.combine(events[key],fn,name.startsWith('remove_'));
    }
    // A render context owns a command stream. Its managed handle is a
    // value type, so copies must still submit to the same queue. Keep
    // that queue private and restore it around a nested Camera.Render.
    function submitContext(){
        if(!stream?.jobs.length)return;
        if(stream.busy)fail('Cannot recursively submit a rendering context');
        const owner=stream,work=owner.jobs;
        owner.jobs=[];owner.busy=true;
        const previous=S.targets.active;
        try{
            for(const job of work){
                if(job.setup){
                    const n=job.setup;
                    if(n.dead)fail('The camera was destroyed before submission');
                    // Game cameras use a single view. An eye argument cannot
                    // change the physical display provider owned by Snap OS.
                    owner.state={camera:n,pipeline:true};
                    const {vectors,matrices}=S.cameras.cameraConstants(n,!!n.projection.target);
                    for(const k in vectors)S.visual.shaderValue('SetGlobalVector',k,vectors[k]);
                    for(const k in matrices)S.visual.shaderValue('SetGlobalMatrix',k,matrices[k]);
                }else if(job.callback)S.targets.invokeRenderObjects();
                else {
                    const state=owner.state??={camera:job.camera,pipeline:true};
                    if(job.list)S.features.drawList(job.list,null,null,false,state);
                    else for(const cmd of job.records)run(cmd,state);
                }
            }
        }finally{
            owner.busy=false;
            rt('set_active',null,previous?.$dead?null:previous);
        }
    }
    function frame(cameras,draw,manual=false){
        S.host?.beginPipeline();
        S.features?.beginPipeline();
        const previous=context,outer=stream;
        context={$type:'Rendering.ScriptableRenderContext',$struct:true,id:++contextNumber};
        stream={jobs:[]};
        const list=cameras.map(n=>n.components.Camera);
        try{
            S.broadcast(events.beginContextRendering,[context,list]);
            S.broadcast(events.beginFrameRendering,[context,list.slice()]);
            submitContext();
            S.host?.pipelineLights();
            for(const camera of list.slice()){
                const n=camera?.$node;
                if(n&&!n.dead&&(manual||camera.$enabled)&&S.active(n)){
                    stream.state=null;
                    draw(n);
                    submitContext();
                }
            }
            S.broadcast(events.endFrameRendering,[context,list.slice()]);
            S.broadcast(events.endContextRendering,[context,list]);
            submitContext();
        }finally{
            context=previous;
            stream=outer;
        }
    }
    function cameraEvent(cam,end){
        if(!context)return;
        S.broadcast(end?events.endCameraRendering:events.beginCameraRendering,[context,cam]);
        // The Lens host owns the pipeline around user event listeners.
        // Submit before closing the camera and disposing transient lists.
        submitContext();
    }
    function contextCall(name,x,args){
        const [a]=args;
        if(name==='Equals')return +((x.id||0)===(a?.id||0)&&a?.$type===x.$type);
        if(name==='GetHashCode')return x.id||0;
        if(!context||x.id!==context.id)fail('This rendering context is no longer active');
        if(name==='Validate')return;
        if(name==='Submit')return submitContext();
        if(name==='HasInvokeOnRenderObjectCallbacks')return +S.targets.hasRenderObjects();
        if(name==='InvokeOnRenderObjectCallback'){
            stream.jobs.push({callback:true});return;
        }
        if(name==='SetupCameraProperties'){
            if(!a?.$node?.projection||a.$node.dead||a.$dead)fail('Missing camera');
            stream.jobs.push({setup:a.$node});return;
        }
        if(name.startsWith('ExecuteCommandBuffer')){
            const async=name.endsWith('Async');
            checkBuffer(a,async,async?args[1]:0);
            // Command arguments were copied at record time. Clear, Release
            // and pool reuse may replace the buffer before Submit runs it.
            stream.jobs.push({records:a.records.slice(),camera:S.cameras.call('get_current',null,[])?.$node});
            return;
        }
        if(name==='DrawRenderers'){
            const camera=S.cameras.call('get_current',null,[])?.$node;
            S.features.contextCall(name,args,list=>{stream.jobs.push({list,camera})});
            return;
        }
        if(name==='Cull'||name==='CreateRendererList'||name==='PrepareRendererListsAsync'||
            name==='QueryRendererListStatus')return S.features.contextCall(name,args);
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
            fail('Remove the buffer from all cameras and lights before returning it');
        clearBuffer(value);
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
        n.renderFlags=[params.shadowCastingMode??0,!!params.receiveShadows,true,
            params.lightProbeUsage??0,params.reflectionProbeUsage??0];
        n.forceMeshLod=params.forceMeshLod??-1;
        n.meshLodSelectionBias=params.meshLodSelectionBias||0;
        n.rendererPriority=params.rendererPriority||0;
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
    // SPECS has one submission path. Serial execution preserves dependencies
    // when an async-capable buffer follows a producer on the graphics queue.
    function asyncAllowed(name){
        return /^(BeginSample|EndSample|CopyCounterValue|CopyTexture|ReleaseTemporaryRT|GetTemporaryRT(Array)?|DispatchCompute|(Enable|Disable)ShaderKeyword|SetCompute(Buffer|Texture|ConstantBuffer|MatrixArray|Matrix|VectorArray|Vector|Float|Int)Params?|SetGlobal(Buffer|ConstantBuffer|Texture|Color|Float(Array)?|Integer|Int|Matrix(Array)?|Vector(Array)?))$/.test(name);
    }
    function checkQueue(buffer,queue){
        if(!buffer||buffer.$dead||buffer.pooled)fail('Cannot execute a released buffer');
        if(!Number.isInteger(queue)||queue<0||queue>2)fail('Invalid compute queue');
    }
    function checkBuffer(buffer,async,queue=0){
        checkQueue(buffer,queue);
        if(async&&buffer.incompatible)fail('Async compute cannot execute '+buffer.incompatible);
    }
    function submitBuffer(buffer,camera,async=false,queue=0){
        checkBuffer(buffer,async,queue);
        return execute(buffer,camera);
    }
    function clearBuffer(b){
        b.records.length=0;b.incompatible=null;b.executionFlags=0;
    }
    // A light and a camera on the same transform own independent
    // registrations. A buffer can occur more than once in either list.
    // Unity returns a new managed wrapper from each component query.
    // The underlying command list is shared. Releasing a borrowed wrapper
    // must not dispose the recording or remove other registrations.
    const recordings=new WeakMap();
    const recorded=x=>recordings.get(x)||x;
    function alias(buffer){
        const owner=recorded(buffer);
        const b={$type:bufferType};
        for(const field of ['records','name','incompatible','executionFlags'])
            Object.defineProperty(b,field,{get:()=>owner[field],set:v=>{owner[field]=v}});
        recordings.set(b,owner);
        return b;
    }
    function componentCall(name,owner,args,light){
        const [event,buffer,pass]=args;
        const slots=attached.get(owner)||[];
        if(name==='get_commandBufferCount')return slots.length;
        if(name==='RemoveAllCommandBuffers'){attached.delete(owner);return}
        if(!Number.isInteger(event)||event<0||event>(light?5:24))fail('Invalid command buffer event');
        if(name==='GetCommandBuffers')return slots.filter(t=>t.event===event).map(t=>alias(t.buffer));
        if(name==='AddCommandBuffer'||name==='AddCommandBufferAsync'){
            const async=name.endsWith('Async');
            if(!buffer||buffer.$dead||buffer.pooled)fail('Missing command buffer');
            if(async)checkQueue(buffer,args[args.length-1]);
            if(slots.length>=128)fail('Too many command buffers on this component');
            slots.push({event,buffer:recorded(buffer),mask:light&&args.length>(async?3:2)?pass:2047,async});
            attached.set(owner,slots);return;
        }
        if(name!=='RemoveCommandBuffer'&&name!=='RemoveCommandBuffers')fail(name);
        const remaining=slots.filter(t=>t.event!==event||name==='RemoveCommandBuffer'&&t.buffer!==recorded(buffer));
        if(remaining.length)attached.set(owner,remaining);else attached.delete(owner);
    }
    function renderLights(camera,planes){
        // Light events belong to the built-in pipeline. Replay the
        // buffer side effects in shadow pass order. Lens does not make
        // its native shadow texture available as a render target.
        if(!attached.size||!S.lamps?.size||S.lightProfile().urp)return;
        for(const n of S.lamps){
            const list=attached.get(n.components.Light),l=n.light;
            if(!list?.length||n.dead||n.prefab||!l?.enabled||l.intensity<=0||!l.shadows||!l.shadowStrength||
                !(l.mask&camera.projection.mask)||!S.active(n)||S.ar?.located?.(n)===false)continue;
            const sun=l.type==='Directional',point=l.type==='Point';
            if(!sun&&!point&&l.type!=='Spot'||S.shadowRange(sun)===0)continue;
            if(!sun){
                if(!(l.range>0))continue;
                planes=planes||S.cameras.geometry('CalculateFrustumPlanes',[S.cameras.call('get_cullingMatrix',camera,[])]);
                const c=S.world(n).p;
                if(planes.some(p=>M.dot(p.normal,c)+p.distance < -l.range))continue;
            }
            const calls=list.slice();
            function send(event,mask){
                for(const slot of calls)if(slot.event===event&&!slot.buffer.$dead&&(!mask||(slot.mask&mask)))
                    submitBuffer(slot.buffer,camera,slot.async);
            }
            send(0);
            const count=point?6:sun?Math.min(4,Math.max(1,S.host?.level?.shadowCascades??S.doc.shadowCascades??1)):1;
            for(let i=0;i<count;i++){
                const mask=(point?1:sun?64:1024)<<i;
                send(4,mask);send(5,mask);
            }
            send(1);
            if(sun){send(2);send(3)}
        }
    }
    function runEvent(camera,after,planes){
        const list=attached.get(camera);
        const run=event=>{
            if(list?.length)for(const slot of list.slice())if(slot.event===event&&!slot.buffer.$dead)
                submitBuffer(slot.buffer,camera,slot.async);
        };
        if(after){
            if(list?.length)for(let event=11;event<=20;event++)run(event);
        }else{
            if(list?.length)for(const event of [0,1,2,3,4,5,21,22])run(event);
            renderLights(camera,planes);
            if(list?.length)for(const event of [6,7,8,9,23,24,10])run(event);
        }
    }
    function dispose(buffer){
        if(!buffer||buffer.$dead)return;
        if(buffer.pooled)fail('This command buffer has already been returned');
        if(recordings.has(buffer)){buffer.$dead=true;return}
        for(const [n,slots] of attached)if(slots.some(s=>s.buffer===buffer))
            attached.set(n,slots.filter(s=>s.buffer!==buffer));
        buffer.records.length=0;buffer.$dead=true;
    }
    function begin(){
        S.gl?.startFrame();
        for(const draw of draws){
            if(draw.kind==='SpriteRenderer'&&draw.maskInteraction)S.spriteMasks.dispose(draw);
            draw.submitted=false;
            S.visual.release(draw);
        }
        // Keep the latest working set. A one-frame reflection or cutscene
        // must not pin borrowed meshes and cameras after it disappears.
        if(pool.length>draws.length)pool.length=draws.length;
        draws.length=0;passes.clear();
        for(const n of attached.keys())if(n.dead||n.$dead||n.$node?.dead)attached.delete(n);
    }
    // A viewport changes the mapping, a scissor only removes samples.
    // Preserve the projection and crop the matching fraction of the
    // resolved color image, including an off-axis or mirrored source.
    function region(t,rect,scissor){
        const {width:w,height:h}=t;
        if(!scissor)return {drawViewport:rect?[rect.x/w,rect.y/h,rect.width/w,rect.height/h]:null};
        const {x=0,y=0,width=w,height=h}=rect||{};
        const l=Math.max(0,x,scissor.x),b=Math.max(0,y,scissor.y);
        const r=Math.min(w,x+width,scissor.x+scissor.width);
        const a=Math.min(h,y+height,scissor.y+scissor.height);
        const sx=Math.max(0,r-l),sy=Math.max(0,a-b);
        return {drawViewport:[l/w,b/h,sx/w,sy/h],drawCrop:[(l-x)/width,(b-y)/height,sx/width,sy/height]};
    }
    function customView(context){
        const t=S.targets.active,cam=context.camera;
        const rect=context.viewport;
        if(context.graph&&(context.inlineView||!context.scissor&&!rect&&!context.matrix&&!context.project))return cam;
        if(!t){
            if(context.scissor||rect&&(rect.x||rect.y||rect.width!==S.screen.width||rect.height!==S.screen.height))
                fail('Use a game RenderTexture for a partial command viewport');
            return cam;
        }
        if(!context.scissor&&!rect&&t.id===cam?.projection?.target&&!context.matrix&&!context.project)return cam;
        if(t.temp)fail('A transient mesh draw needs a persistent color destination');
        // Explicit command destinations have no implicit scene geometry.
        let pass=context.pass;
        if(!pass||pass.info.target!==t.id){
            // Explicit texture draws do not require a main camera. A disabled
            // camera may still render into this texture via Camera.Render.
            // Keep the command view separate so the draw cannot activate it.
            const main=S.map[S.doc.camera];
            const reference=cam||(main?.projection&&!main.dead?main:
                S.cameras.all().find(n=>n.projection.target===t.id));
            const pose=reference?S.cameras.motion(reference):{p:v(),q:q(0,0,0,1)};
            const n={active:true,raw:{},components:{Camera:{$enabled:true}},p:pose.p,q:pose.q,s:v(1,1,1)};
            const projection=reference?.projection||{ortho:true,size:1,fov:60,near:.01,far:1000,clear:[0,0,0,0]};
            const l=n.projection={...projection,mask:-1,onlyDraws:true,aspect:t.width/t.height,target:t.id};
            if(rect||context.scissor)Object.assign(l,region(t,rect,context.scissor));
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
        n.renderFlags=renderer?.renderFlags||renderer?.raw?.renderFlags||null;
        n.probeAnchor=renderer?.probeAnchor??undefined;
        const projection=camera?.projection;
        const view=projection?.customView?S.cameras.motion(camera):null;
        n.reverseFaces=S.targets.reverseFaces(projection,view);
        n.captured=null;n.graphDraw=false;n.stateBlock=null;n.commandBias=null;n.drawOrder=undefined;n.onlyCamera=camera;n.layer=layer;n.selectedSubmesh=submesh;
        // DrawRenderer shares the current rig and deformation buffers.
        // Clear every borrowed reference when a pooled slot draws a static
        // mesh or a different submesh on the next frame.
        n.forceMeshLod=renderer?.forceMeshLod??-1;
        n.meshLodSelectionBias=renderer?.meshLodSelectionBias||0;
        n.rendererPriority=renderer?.rendererPriority||0;
        n.skin=renderer?.skin||null;
        n.morph=renderer?.morph||null;
        n.cloth=renderer?.cloth||null;
        if(renderer){
            n.drawMesh=renderer.drawMesh?{mesh:renderer.drawMesh.mesh}:null;
            n.parts[0]={...renderer.parts[submesh],material:null,overrides:null};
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
    // GL and DrawMeshNow are submitted to a particular pass. Later script
    // writes to the shared material must not retroactively recolor the draw.
    function immediateMesh(mesh,view,line,src=currentMaterial){
        if(!src||src.$dead)fail('Call Material.SetPass before GL.Begin');
        const material={...src,values:{...src.values},users:new Set()};
        const mask=view?.projection?.mask??-1;
        submit(mesh,identity(),material,mask?31-Math.clz32(mask&-mask):0,view,0,null);
        const n=draws[draws.length-1],values=material.values;
        n.drawOrder=900000+draws.length;
        const colored=material.shader?.name==='Hidden/Internal-Colored';
        const read=(key,d)=>values['@_'+key]??d;
        const block=n.stateBlock={mask:0};
        if(colored||line||values['@_Cull']!=null){
            block.mask|=2;
            block.rasterState={cullingMode:line?0:read('Cull',colored?0:2),offsetFactor:0,offsetUnits:read('ZBias',0)};
        }
        if(colored||values['@_ZWrite']!=null||values['@_ZTest']!=null){
            block.mask|=4;
            block.depthState={compareFunction:read('ZTest',4),writeEnabled:read('ZWrite',colored?0:1)};
        }
        if(colored||values['@_SrcBlend']!=null&&values['@_DstBlend']!=null){
            block.mask|=1;
            block.blendState={blendState0:{writeMask:15,sourceColorBlendMode:read('SrcBlend',5),
                destinationColorBlendMode:read('DstBlend',10),colorBlendOperation:0}};
        }
        return n;
    }
    function applyBlock(r,block,instance){
        const values=Object.assign(Object.create(null),block.values);
        if(instance>=0)for(const key in values)if(key.startsWith('$array:')){
            const a=values[key];
            if(instance<a.length){
                const prop=key.slice(7),value=a[instance];
                const at=prop.indexOf('@');
                if(at<0)values[prop]=prop==='color'&&value?.w!==undefined?M.color(...ar(value)):copy(value);
                else{
                    // Resolve the per-instance value using the same typed
                    // slot and shader aliases as an ordinary block write.
                    const kind=prop[0]==='m'?'Matrix':prop[0]==='f'?'Float':value?.r!==undefined?'Color':'Vector';
                    S.visual.call('MaterialPropertyBlock','Set'+kind,{values},[prop.slice(at+1),value],true);
                }
            }
        }
        S.visual.call('Renderer','SetPropertyBlock',r,[{values}]);
    }
    const trs=(p,r)=>matrix('TRS',null,p,r,v(1,1,1));
    function instances(mesh,ix,mat,matrices,count,block,layer=0,cam=null,flags=null){
        const list=Array.isArray(matrices)?matrices:matrices?.values;
        if(!list||!Number.isInteger(count)||count<0||count>list.length||count>1023)fail('Invalid instance count');
        for(let i=0;i<count;i++){
            submit(mesh,list[i],mat,layer,cam,ix,block,i);
            draws[draws.length-1].renderFlags=flags;
        }
    }
    function graphics(name,args){
        const [a,b,c,d,e,f,g,h,i,j]=args;
        if(name.startsWith('ExecuteCommandBuffer'))return submitBuffer(a,null,name.endsWith('Async'),b);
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
            const base=count?6:5;
            return instances(a,b,c,d,count?e:d.length,count?f:e,count?i??0:h??0,(count?j:i)?.$node,
                [args[base]??1,!!(args[base+1]??true),true,args[base+4]??1,1]);
        }
        if(name==='DrawMeshNow')return submit(a,transform||trs(b,c),currentMaterial,0,
            customView({camera:S.cameras.call('get_current',null,[])?.$node}),Math.max(0,(transform?c:d)??0),null);
        if(name==='DrawMesh'){
            const cam=transform?e:f;
            submit(a,transform||trs(b,c),transform?c:d,transform?d:e,cam?.$node,(transform?f:g)??0,transform?g:h);
            const n=draws[draws.length-1],base=transform?7:8;
            n.renderFlags=[args[base]??1,!!(args[base+1]??true),true,args[base+3]??1,1];
            n.probeAnchor=args[base+2]?.$node;
            return;
        }
        fail(name);
    }
    // Execution temporarily owns the Unity camera constants. Other
    // shader globals, including URP's inverse projection and inverse
    // view-projection, are ordinary writes and survive execution.
    function rememberView(ctx){
        if(ctx.pipeline||ctx.viewBefore)return;
        ctx.viewBefore=S.visual.shaderValue('GetGlobalMatrix','unity_MatrixV');
    }
    function setView(ctx,view,projection){
        if(!ctx.pipeline)rememberView(ctx);
        ctx.pass=null;
        if(view)ctx.matrix=view;
        if(projection)ctx.project=projection;
        const get=k=>S.visual.shaderValue('GetGlobalMatrix',k);
        const put=(k,m)=>S.visual.shaderValue('SetGlobalMatrix',k,m);
        const basis=view||get('unity_MatrixV');
        const project=projection?S.targets.gpu(projection,!!(S.targets.active||ctx.camera?.projection?.target)):
            get('glstate_matrix_projection');
        if(view){
            put('unity_MatrixV',basis);
            put('unity_MatrixInvV',matrix('get_inverse',basis));
        }
        if(projection)put('glstate_matrix_projection',project);
        put('unity_MatrixVP',matrix('op_Multiply',null,project,basis));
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
    // Unity copies the arrays into the command but retains resources.
    // Validate the entire draw range before submitting any submesh.
    function validateBatch(args,draw){
        const [matrices,meshes,subsets,count,material,pass]=args;
        const invalid=message=>{throw S.exception(message,'System.InvalidOperationException')};
        if(!matrices||!meshes||!subsets)throw S.exception('Missing mesh array','System.NullReferenceException');
        if(matrices.length!==meshes.length||matrices.length!==subsets.length)
            invalid('matrices, meshes, subsetIndices must be of same length and must be valid');
        if(!Number.isInteger(count)||count<1||count>matrices.length)invalid('Invalid draw count');
        if(!material||material.$dead)invalid('Missing batch material');
        if(pass>0||pass< -1)fail('Use the first material pass');
        if(draw)for(let i=0;i<count;i++){
            const mesh=meshes[i],sub=subsets[i];
            if(!mesh||mesh.$dead||!mesh.parts||!matrices[i])invalid('Missing mesh or transform');
            if(!Number.isInteger(sub)||sub<0||sub>=mesh.parts.length)invalid('Submesh outside the draw range');
        }
    }
    function batch(args,context){
        validateBatch(args,true);
        const [matrices,meshes,subsets,count,material,,block]=args;
        const view=customView(context),copies=context.multiplier??1;
        if(copies*count>262144)fail('Too many draws in a mesh batch');
        for(let i=0;i<count;i++)for(let j=0;j<copies;j++)
            submit(meshes[i],matrices[i],material,0,view,subsets[i],block);
    }
    function run(rec,context){
        // The command stream owns its raster override. Do not change a
        // script's GL state, or let a later command mutate earlier draws.
        const [op,args]=rec;
        if(op==='SetInvertCulling'){context.invertFaces=!!args[0];return}
        if(op==='SetGlobalDepthBias'){
            if(!Number.isFinite(args[0])||!Number.isFinite(args[1]))fail('Invalid depth bias');
            context.depthBias=args[0]||args[1]?{units:args[0],slope:args[1]}:null;
            return;
        }
        if(op==='SetInstanceMultiplier'){
            if(!Number.isInteger(args[0])||args[0]<0||args[0]>0xffffffff)fail('Invalid instance multiplier');
            context.multiplier=args[0];return;
        }
        // Lists call back into this same method once per renderer. Apply
        // overrides at each leaf to avoid inverting faces a second time.
        if(op==='DrawRendererList')return apply(rec,context);
        const first=draws.length;
        const repeat=op==='DrawMesh'||op==='DrawRenderer'||op==='DrawMeshInstanced';
        const times=repeat?context.multiplier??1:1;
        if(times>262144||op==='DrawMeshInstanced'&&times*(args[5]??args[4]?.length??0)>262144)
            fail('Too many instances in one command');
        let value;
        for(let i=0;i<times;i++)value=apply(rec,context);
        for(let j=first;j<draws.length;j++){
            const n=draws[j];
            if(context.invertFaces!==undefined&&context.invertFaces!==S.targets.invert)n.reverseFaces=!n.reverseFaces;
            if(context.depthBias)n.commandBias=context.depthBias;
        }
        return value;
    }
    function apply(rec,context){
        const [op,args,param]=rec,[a,b,c,d,e,f]=args,{camera}=context;
        const image=key=>texture(key,camera);
        if(op==='RequestReadback')return S.readbacks.call(param,null,args,rec[3]);
        if(S.compute&&(op==='SetBufferBytes'||S.compute.command(op)))return S.compute.execute(op,args,image);
        switch(op){
            case 'BeginSample':case 'EndSample':return S.host?.commandSample(op==='BeginSample',a);
            case 'DrawRendererList':return S.features.drawList(a,null,null,context.invertFaces!==undefined,context);
            case 'FeatureBlit':return S.features.commandBlit(args,context);
            case 'DrawMultipleMeshes':case 'Internal_DrawMultipleMeshes':return batch(args,context);
            case 'InvokeOnRenderObjectCallbacks':return S.targets.invokeRenderObjects();
            case 'IncrementUpdateCount':{
                const target=image(a);
                if(!target||target.$dead)fail('Missing update-count target');
                return S.visual.call('Texture','IncrementUpdateCount',target,[]);
            }
            case 'DrawMeshInstancedIndirect':case 'DrawMeshInstancedProcedural':
                if(!S.primitives)fail('Missing vertex program for '+op);
                return S.primitives.execute(op,args,context);
        case 'DrawProcedural':case 'DrawProceduralIndirect':{
            const paint=args[0]?.$type==='GraphicsBuffer'?args[2]:args[1];
            if(S.primitives?.listed(paint))return S.primitives.execute(op,args,context);
            if(op!=='DrawProcedural'||args[0]?.$type==='GraphicsBuffer'||!S.features)
                fail('Missing vertex program for '+op);
            return S.features.drawTriangle(args,context);
        }
            case 'GetTemporaryRT':return temporary(args,camera,rec[3]);
            case 'ReleaseTemporaryRT':return releaseTemp(S.visual.propertyName(a));
            case 'SetRenderTarget':{
                const old=S.targets.active;
                S.targets.attachments.bind(args,rec[3],image);
                // Rebinding the same color attachment resets its viewport,
                // but an enabled scissor survives until the surface changes.
                context.viewport=null;context.pass=null;context.clear=false;
                if(old!==S.targets.active)context.scissor=null;
                return;
            }
            case 'EnableScissorRect':
                if(!a||a.width<0||a.height<0||!Number.isFinite(a.x+a.y+a.width+a.height))fail('Invalid scissor');
                context.scissor=a;context.pass=null;return;
            case 'DisableScissorRect':
                context.scissor=null;context.pass=null;return;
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
                return S.targets.clear(flags?!!(a&2):a,context.clear,flags?value:c,context.viewport,context.scissor);
            }
            case 'SetGlobalMatrix':{
                const key=S.visual.propertyName(a);
                if(key==='unity_MatrixV'||key==='unity_MatrixInvV'||key==='glstate_matrix_projection'||key==='unity_MatrixVP')
                    rememberView(context);
                return S.visual.shaderValue(op,a,b);
            }
            case 'SetProjectionMatrix':return setView(context,null,a);
            case 'SetViewMatrix':return setView(context,a,null);
            case 'SetViewProjectionMatrices':return setView(context,a,b);
            case 'SetGlobalTexture':
                if(c!==undefined&&c!==0&&c!==3)fail('Only a color attachment can be sampled as a global texture');
                return S.visual.shaderValue(op,a,image(b));
            case 'GenerateMips':return S.transfers.generate(image(a));
            case 'ConvertTexture':S.transfers.convert(args,image);return;
            case 'CopyTexture':
                if(args.length===2&&S.features?.copyCommand(op,args,camera))return;
                return S.targets.transfer(args,image);
            case 'Blit':{
                context.viewport=null;context.pass=null;
                const slices=rec[3]?.endsWith('/Int32/Int32');
                if(slices&&args.slice(-2).some(x=>x!==0&&x!==-1))fail('Only the first 2D texture slice is supported');
                const pass=slices?args.slice(0,-2):args;
                if(S.features?.copyCommand(op,pass,camera,context))return;
                const src=image(a),dst=image(b);
                if(dst!==S.targets.active)context.scissor=null;
                if(context.scissor&&dst){
                    if(pass[2]?.$type==='Material'){
                        S.features.blit(src,dst,pass[2],pass[3]??-1,false,{scissor:context.scissor});
                        return S.targets.select(dst);
                    }
                    return S.targets.blit(src,dst,pass[2]??undefined,pass[3],false,context.scissor);
                }
                return S.targets.call('Graphics',op,null,[src,dst,pass[2],pass[3]]);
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
            if(name==='DrawTexture')return S.gl.texture(args);
            if(name.startsWith('DrawProcedural')||name.startsWith('RenderPrimitives')||S.primitives?.usesMesh(name)){
                if(!S.primitives)fail('A vertex program is required for '+name);
                const list=S.primitives.execute(name,args,null,currentMaterial,currentPass);
                if(!name.endsWith('Now'))for(const n of list){
                    n.submitted=true;
                    if(name.startsWith('Render')){
                        const params=S.get(args[0]);
                        decorate(n,params,null,orderFor(params));
                    }
                }
                return;
            }
            if(name.startsWith('ExecuteCommandBuffer')||name==='DrawMeshNow')return graphics(name,args);
            const first=draws.length;
            const result=graphics(name,args);
            for(let i=first;i<draws.length;i++)draws[i].submitted=true;
            return result;
        }
        const x=S.get(target);
        if(type==='Camera')return componentCall(name,x.$node,args,false);
        if(type==='Light')return componentCall(name,x,args,true);
        if(type==='Material'){
            if(!x||x.$dead)return 0;
            const key=S.doc.primitives?.[x.shader?.name];
            if(key?!S.doc.compute.shaders[key].kernels[args[0]]:args[0]!==0)return 0;
            currentMaterial=x;currentPass=args[0];return 1;
        }
        // The shader key is an in parameter. A command captures its value
        // now and applies it to the original material at execution time.
        if(name==='EnableKeyword'||name==='DisableKeyword'||name==='SetKeyword')args=args.map(S.get);
        if(x?.$graphCommand)return S.features.graphCommand(x,name,args,param,mode);
        if(name==='.ctor')return {$type:bufferType,name:'Unnamed command buffer',records:[]};
        if(name==='Dispose'||name==='Release')return dispose(x);
        if(x.$dead||x.pooled)fail('The command buffer has been released');
        if(name==='Clear')return clearBuffer(x);
        if(name==='CreateGPUFence_Internal')return 0;
        if(name==='WaitOnGPUFence_Internal')throw S.exception('No native graphics queue fence','System.NotSupportedException');
        if(name==='DrawMultipleMeshes'||name==='Internal_DrawMultipleMeshes')validateBatch(args,false);
        if(name==='GenerateMips'&&!args[0])throw S.exception('Missing render target','System.ArgumentNullException');
        if(name==='SetExecutionFlags'){
            if(x.records.length)fail('Execution flags must be set on an empty buffer');
            if(args[0]!==0&&args[0]!==2)fail('Unsupported command execution flags');
            x.executionFlags=args[0];return;
        }
        if(name==='get_name')return x.name;
        if(name==='set_name'){x.name=args[0];return}
        if(x.records.length>=4096)fail('A buffer can contain up to 4096 commands');
        if(!asyncAllowed(name)){
            if(x.executionFlags&2)fail('Async compute cannot record '+name);
            x.incompatible=x.incompatible||name;
        }
        if(name.startsWith('RequestAsyncReadback')||name==='WaitAllAsyncReadbackRequests'){
            // Record handles, not the data. Earlier commands can update
            // the same texture or buffer before this command is executed.
            x.records.push(['RequestReadback',args.map(v=>v?.$buffer?copy(v):v),name,mode]);
            return;
        }
        const captured=S.compute?.capture(name,args,mode);
        x.records.push(captured||[name,args.map(record),param,signature]);
    }
    return {begin,region,immediate,immediateMesh,immediateView:customView,runEvent,dispose,clearTemps,call,draws,passes,frame,cameraEvent,submitContext,execute,texture,bufferPool,get context(){return context}};
}
