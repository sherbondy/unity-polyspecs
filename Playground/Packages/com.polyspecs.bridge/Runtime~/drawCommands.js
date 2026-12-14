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
    function paramCall(name,target,args){
        const k=name.slice(4),x=S.get(target),a=args[0];
        if(name==='.ctor')return store(target,{$type:'RenderParams',$struct:true,material:a,layer:0,
            renderingLayerMask:1,camera:null,rendererPriority:0,matProps:null,worldBounds:S.zero('Bounds'),
            shadowCastingMode:0,receiveShadows:0,lightProbeUsage:0,reflectionProbeUsage:0,motionVectorMode:0});
        if(name.startsWith('get_'))return copy(x[k]);
        x[k]=copy(a);
    }
    function idCall(name,target,args,param){
        const x=S.get(target),[a,b,c,d]=args;
        if(name==='.ctor'||name==='op_Implicit'){
            if(b||c!==undefined&&c!==-1||d!==undefined&&d!==0&&d!==-1)fail('Only the first 2D mip and slice are supported');
            const id={$type:identifier,$struct:true};
            if(a?.$type===identifier)Object.assign(id,a);
            else if(param.endsWith('BuiltinRenderTextureType'))id.builtin=a;
            else if(typeof a==='number'||typeof a==='string')id.key=S.visual.propertyName(a);
            else id.texture=a;
            return store(target,id);
        }
        const left=x||a,right=x?a:b;
        const equal=right?.$type===identifier&&left.texture===right.texture&&left.key===right.key&&left.builtin===right.builtin;
        return +(name==='op_Inequality'?!equal:equal);
    }
    function texture(id,camera){
        if(id?.$type!==identifier)return id||null;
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
    function temporary(args,camera){
        const [a,b,c,d=0,e=0,f=7,g=0,h=1]=args;
        const key=S.visual.propertyName(a),data=b?.$type==='RenderTextureDescriptor';
        releaseTemp(key);
        const frame=camera&&S.visual.texture(camera.projection.target);
        const width=frame?.width||S.screen.width,height=frame?.height||Math.round(width/(S.doc.aspect||1.5));
        const dim=(x,y)=>x===-1?y:x;
        const t=data?rt('GetTemporary',null,{...b,width:dim(b.width,width),height:dim(b.height,height)}):
            rt('GetTemporary',null,dim(b,width),dim(c,height),d,f,g,h);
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
        for(const draw of draws)S.visual.release(draw);
        draws.length=0;passes.clear();
        for(const n of attached.keys())if(n.dead)attached.delete(n);
    }
    function customView(context){
        const t=S.targets.active,cam=context.camera;
        if(!t||t.id===cam?.projection?.target&&!context.matrix&&!context.project)return cam;
        if(t.temp)fail('A transient mesh draw needs a persistent color destination');
        // Explicit command destinations have no implicit scene geometry.
        let pass=passes.get(t.id);
        if(!pass){
            const reference=cam||S.map[S.doc.camera];
            if(!reference)fail('A camera is required for mesh draws');
            const pose=S.cameras.motion(reference);
            const n={active:true,components:{Camera:{$enabled:true}},p:pose.p,q:pose.q,s:v(1,1,1)};
            const l=n.projection={...reference.projection,mask:-1,onlyDraws:true,aspect:t.width/t.height,target:t.id};
            if(context.matrix)l.customView=context.matrix;
            if(context.project)l.customProjection=context.project;
            if(t.background){l.clear=t.background;l.color=true;l.clearFlags=2}
            pass={n,info:l,pose:S.cameras.motion(n)};
            passes.set(t.id,pass);
        }
        return pass.n;
    }
    function submit(mesh,m,material,layer,camera,submesh,block,instance=-1,renderer=null){
        if(!material||material.$dead)fail('A material is required');
        if(!renderer&&(!mesh||mesh.$dead||!mesh.parts))fail('A readable triangle mesh is required');
        if(!Number.isInteger(layer)||layer<0||layer>31)fail('Invalid layer');
        if(!Number.isInteger(submesh)||submesh<0||submesh>=(renderer?renderer.parts.length:mesh.parts.length))
            fail('Invalid submesh');
        if(draws.length>=1023)fail('Limit 1023 draw instances per frame exceeded');
        const index=draws.length;
        let n=pool[index];
        if(!n){
            n=pool[index]={id:-1000000-index,parent:0,active:true,visible:true,raw:{},order:0,sortLayer:0,
                tag:'Untagged',name:'Transient draw '+index,kind:'MeshRenderer',parts:[{}],components:Object.create(null),scripts:[]};
            S.attach(n,'MeshRenderer');
        }
        n.p=matrix('GetPosition',m);n.q=matrix('get_rotation',m);n.s=matrix('get_lossyScale',m);
        n.onlyCamera=camera;n.layer=layer;n.selectedSubmesh=submesh;
        if(renderer){
            n.drawMesh=null;n.parts[0]={...renderer.parts[submesh],material:null,overrides:null};
            n.bounds=renderer.bounds;
        }else{
            n.parts[0]={};n.drawMesh={mesh};n.bounds={center:ar(mesh.bounds.center),size:ar(mesh.bounds.size)};
        }
        n.block=null;
        const r=n.components.MeshRenderer;
        S.visual.call('Renderer','set_sharedMaterial',r,[material]);
        if(block){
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
        draws.push(n);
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
        if(name==='RenderMeshInstanced'){
            const params=S.get(a),start=f??0;
            if(!Array.isArray(d)||!Number.isInteger(start)||start<0||start>d.length)
                fail('Invalid instance data or start index');
            const count=e===-1||e===undefined?d.length-start:e;
            return instances(b,c,params.material,start?d.slice(start):d,count,params.matProps,params.layer,params.camera?.$node);
        }
        if(name==='RenderMesh'){
            const params=S.get(a);
            return submit(b,S.get(d),params.material,params.layer,params.camera?.$node,c,params.matProps);
        }
        const transform=b.$type==='Matrix4x4'?b:null;
        if(name==='DrawMeshInstanced'){
            // Compiled List<T> and T[] both use arrays. The overload with an
            // explicit instance count has an integer in the fifth slot.
            const count=typeof e==='number';
            return instances(a,b,c,d,count?e:d.length,count?f:e,count?i??0:h??0,(count?j:i)?.$node);
        }
        if(name==='DrawMeshNow')return submit(a,transform||trs(b,c),currentMaterial,0,
            S.cameras.call('get_current',null,[])?.$node,Math.max(0,(transform?c:d)??0),null);
        if(name==='DrawMesh'){
            const cam=transform?e:f;
            return submit(a,transform||trs(b,c),transform?c:d,transform?d:e,cam?.$node,(transform?f:g)??0,transform?g:h);
        }
        fail(name);
    }
    function run(rec,context){
        const [op,args,param]=rec,[a,b,c,d,e,f]=args,{camera}=context;
        const image=key=>texture(key,camera);
        switch(op){
            case 'BeginSample':case 'EndSample':return;
            case 'DrawRendererList':return S.features.drawList(a);
            case 'FeatureBlit':return S.features.blit(...args);
            case 'GetTemporaryRT':return temporary(args,camera);
            case 'ReleaseTemporaryRT':return releaseTemp(S.visual.propertyName(a));
            case 'SetRenderTarget':return rt('set_active',null,image(a));
            case 'ClearRenderTarget':{
                if(S.features?.clearCommand(args,param))return;
                const flags=param.endsWith('RTClearFlags');
                return S.targets.call('GL','Clear',null,flags?[!!(a&2),!!(a&1),b,c]:args);
            }
            case 'SetProjectionMatrix':context.project=a;return;
            case 'SetViewMatrix':context.matrix=a;return;
            case 'SetViewProjectionMatrices':context.matrix=a;context.project=b;return;
            case 'SetGlobalTexture':return S.visual.shaderValue(op,a,image(b));
            case 'Blit':case 'CopyTexture':
                if(S.features?.copyCommand(op,args,camera))return;
                return S.targets.call('Graphics',op,null,[image(a),image(b),c,d]);
            case 'DrawMesh':{
                if(e>0)fail('Use the first material pass');
                return submit(a,b,c,0,customView(context),d??0,f);
            }
            case 'DrawRenderer':{
                if(d>0)fail('Use the first material pass');
                const n=a?.$node;
                if(!n||n.dead)return;
                const m=S.call('Transform','get_localToWorldMatrix',n.components.Transform,[]);
                if(n.drawMesh)return submit(n.drawMesh.mesh,m,b,n.layer,customView(context),c??0,null);
                if(n.kind!=='MeshRenderer'||!n.parts?.length)fail('DrawRenderer requires a static or runtime MeshRenderer');
                return submit(null,m,b,n.layer,customView(context),c??0,null,-1,n);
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
            rt('set_active',null,previous?.$dead?null:previous);
            if(!camera&&!level)clearTemps();
        }
    }
    function record(arg){
        if(Array.isArray(arg))return arg.map(copy);
        if(arg?.$type==='MaterialPropertyBlock')return {...arg,values:Object.assign(Object.create(null),arg.values)};
        return copy(arg);
    }
    function call(type,name,target,args,param=''){
        if(type==='Rendering.CommandBufferPool')return bufferPool(name,args[0]);
        if(type==='Rendering.RenderPipelineManager')return eventCall(name,args[0]);
        if(type==='Rendering.ScriptableRenderContext')return contextCall(name,S.get(target),args);
        if(type===identifier)return idCall(name,target,args,param);
        if(type==='RenderParams')return paramCall(name,target,args);
        if(type==='Graphics')return graphics(name,args);
        const x=S.get(target);
        if(type==='Camera')return cameraCall(name,x.$node,args);
        if(type==='Material'){
            if(args[0]!==0||!x||x.$dead)return 0;
            currentMaterial=x;return 1;
        }
        if(name==='.ctor')return {$type:bufferType,name:'Unnamed command buffer',records:[]};
        if(name==='Dispose'||name==='Release')return dispose(x);
        if(x.$dead||x.pooled)fail('The command buffer has been released');
        if(name==='Clear'){x.records.length=0;return}
        if(name==='get_name')return x.name;
        if(name==='set_name'){x.name=args[0];return}
        if(x.records.length>=4096)fail('A buffer can contain up to 4096 commands');
        x.records.push([name,args.map(record),param]);
    }
    return {begin,runEvent,dispose,clearTemps,call,draws,passes,frame,cameraEvent,execute,texture,bufferPool,get context(){return context}};
}
