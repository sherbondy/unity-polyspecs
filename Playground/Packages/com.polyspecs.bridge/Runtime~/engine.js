// The scene document is data only. The method table comes from the local
// export, never from a preview socket. A tick budget catches runaway scripts.
function polyScene(doc,program,adapter={},native=null) {
    if(doc.locomotion)doc={...doc,xr:{...doc.xr}};
    else if(doc.scenes)doc={...doc};
    if(doc.v!==1)throw Error('PolySpecs protocol version mismatch');
    const M=polyMath(native,doc.mathVersion);
    const {vec,ar,v,v2,q,color,add,sub,mul,div,scale,rotate,product,inv,copy,qnorm,axes,euler,angles}=M;
    const map=Object.create(null),nodes=[],hooks=doc.types||{},input={point:v2(.5,.5),held:false,down:false,up:false};
    const time={deltaTime:0,fixedDeltaTime:doc.dt||.02,maximumDeltaTime:doc.maxDt||.1,
        maximumParticleDeltaTime:doc.particleStep||.1,unscaledDeltaTime:0,time:0,unscaledTime:0,frameCount:0,timeScale:1,realtimeSinceStartup:0,fixedTime:0,fixedUnscaledTime:0,fixedUnscaledDeltaTime:doc.dt||.02,captureDeltaTime:0,smoothDeltaTime:0};
    // A recorded scene can load partway through a running game. Capture
    // the render clock before its callbacks and the previous fixed boundary.
    // Awake, OnEnable, Start and Update then share one activation frame.
    let opening=adapter.initialFrame!=null;
    if(opening){
        const t=adapter.initialFrame;
        const required=['time','unscaledTime','fixedTime','fixedUnscaledTime','deltaTime','unscaledDeltaTime','frameCount'];
        for(const k of required)if(!Number.isFinite(t[k])||t[k]<0)throw Error('Invalid initial frame '+k);
        if(!Number.isSafeInteger(t.frameCount)||t.frameCount>2147483647||
            t.fixedTime>t.time||t.fixedUnscaledTime>t.unscaledTime||
            t.deltaTime>t.time+1e-6||t.unscaledDeltaTime>t.unscaledTime+1e-6)
            throw Error('Invalid initial frame clocks');
        for(const k of required)time[k]=t[k];
        time.smoothDeltaTime=t.deltaTime;
        time.realtimeSinceStartup=t.unscaledTime;
        for(const k of ['smoothDeltaTime','realtimeSinceStartup','fixedUnscaledDeltaTime','loadedAt','timeScale']){
            if(t[k]==null)continue;
            if(!Number.isFinite(t[k])||t[k]<0||k==='loadedAt'&&t[k]>t.time||k==='timeScale'&&t[k]>100)
                throw Error('Invalid initial frame '+k);
            time[k]=t[k];
        }
    }
    // A frame's unscaled time is sampled once, whereas real time can
    // advance during game callbacks, loading and suspended rendering.
    // Never derive gameplay deltas from a profiling timer during replay.
    const clock=adapter.liveClock&&adapter.nanos;
    let clockStart=null,clockOffset=0,lastClock=time.realtimeSinceStartup;
    function realtime(){
        if(!clock)return time.realtimeSinceStartup;
        const stamp=clock();
        if(Number.isFinite(stamp)){
            if(clockStart==null||stamp<clockStart){clockStart=stamp;clockOffset=lastClock}
            lastClock=Math.max(lastClock,clockOffset+(stamp-clockStart)*1e-9);
        }else lastClock=Math.max(lastClock,time.realtimeSinceStartup);
        return lastClock;
    }
    if(clock)realtime();
    const maxNodes=32768;
    if(doc.nodes.length>65536)throw Error('Scene catalog exceeds 65,536 serialized objects');
    // Check a group before publishing any part of it to hierarchy callbacks.
    function requireCapacity(incoming,resident=nodes.length) {
        if(resident+incoming>maxNodes)
            throw Error('Scene instance exceeds the loaded object limit ('+(resident+incoming)+' > '+maxNodes+')');
    }
    const toSingle=Math.fround;
    // The logical display can be calibrated independently of the
    // headset optics. Keep the provider live when no override is set.
    function displayDpi(){
        const n=doc.viewportDpi||adapter.dpi;
        return Number.isFinite(n)&&n>0?n:0;
    }
    const S={displayDpi,nodes,map,requireCapacity,world,move,turn,active,hook,invoke,component,input,time,realtime,native,doc,adapter,
        settingsValue:(profile,source)=>{
            if(!profile||!source)return null;
            const record=S.run(profile.read,[source]);
            if(!record)return null;
            const result={};
            for(const key of Object.keys(profile.fields))result[key]=S.run(profile.fields[key],[record]);
            return result;
        },
        serviceMethod:(service,receiver,name)=>hooks.$services?.[service]?.[receiver?.$type]?.[name],
        v,v2,q,color,vectorValue,vectorField,setVector,setMember,
        rotationProduct:M.rotationProduct,rotationBetween:M.rotationBetween,
        rotation:M.rotation,vectorOps:M.vectorOps,writeAxes,writePosition,writeRotation,writePose,
        // The compiler inlines these managed constructors. Their fields
        // have Single storage even if an IL intermediate used a double.
        fv:(x=0,y=0,z=0)=>v(toSingle(x),toSingle(y),toSingle(z)),
        fv2:(x=0,y=0)=>v2(toSingle(x),toSingle(y)),
        fq:(x=0,y=0,z=0,w=1)=>q(toSingle(x),toSingle(y),toSingle(z),toSingle(w)),
        fcolor:(r=1,g=1,b=1,a=1)=>color(toSingle(r),toSingle(g),toSingle(b),toSingle(a)),
        clamp:M.clamp,setLocalScale,qnorm:M.localRotation,
        gravity:vec(doc.gravity||[0,-9.81,0]),gravity2:vec(doc.gravity2D||[0,-9.81]),
        statics:Object.assign(Object.create(null),doc.statics),inbox:Object.create(null),
        unityWorld,unityMatrix,physicsWorld,unityLocal:viewLocal,unityProject,unityMove,unityTurn:viewTurn,
        localWrite:n=>{if(n.watchTransform)world(n);return physics.smooth.has(n)?n:S.unityLocal(n)},
        decode,makeNode,loadNodes,prune,duplicate,captureClone,dispose,enable,detach,childNodes,reorder,find,delay,coroutine,stopTasks,reset,receive};
    if(doc.apiUsage){
        S.apiUsage=polyApiUsage(doc.apiUsage,program);
        program=S.apiUsage.methods;
    }
    // Keep infrequent hierarchy changes off the fixed/render update path.
    // Sets retain creation order and tolerate additions during callbacks.
    const phases={OnGUI:new Set(),FixedUpdate:new Set(),Update:new Set(),LateUpdate:new Set()};
    const awaitingStart=new Set(),clips=new Set(),animated=new Set(),physical=new Set();
    let orderSerial=0,ordered=doc.players||doc.playerManager?1:0,activation=0;
    const byOrder=(a,b)=>a.$order-b.$order||a.$sequence-b.$sequence||a.$serial-b.$serial;
    if(doc.gizmos){phases.OnDrawGizmos=new Set();phases.OnDrawGizmosSelected=new Set()}
    function addScript(set,s){set.add(s);set.sorted=null}
    function sequence(set){
        if(!ordered)return set;
        return set.sorted||(set.sorted=Array.from(set).sort(byOrder));
    }
    // Only script messages whose linked call tree reads pixels retain a
    // managed stack across display updates. Keep ordinary messages direct.
    function* renderMessage(script,name){
        const previous=S.inputReader;
        if(S.panel)S.inputReader=script;
        let value;
        try{value=yield* S.loadCall(hooks[script.$type][name],[script])}
        catch(error){if(S.spatialRead)physics.endRead();reportCallback(error,name);return}
        finally{if(S.panel)S.inputReader=previous}
        if(name==='Start'&&isRoutine(value))yield* beginRoutine(script,value,null);
    }
    function* startOne(s){
        if(!awaitingStart.delete(s)||!s.$running||!active(s.$node))return;
        s.$started=true;
        if(renderSteps?.has(hooks[s.$type]?.Start))yield* renderMessage(s,'Start');
        else if(renderSteps){
            const result=invoke(s,'Start',[],true);
            if(isRoutine(result))yield* beginRoutine(s,result,null);
        }else invoke(s,'Start');
    }
    // Unity drains one wave of newly enabled behaviours after a script
    // phase. Work added by those Start callbacks stays queued for the next
    // boundary, unless its first update requires Start sooner.
    function* startScripts(){
        if(!awaitingStart.size)return;
        const limit=activation;
        for(const s of awaitingStart){
            if(s.$activation>limit)break;
            yield* startOne(s);
        }
    }
    const spatialReads=doc.spatialReads?.length?new Set(doc.spatialReads):null;
    const spatialWork=()=>physics.world3D&&physical.size>=128||
        S.queries2D&&physical.size>=32;
    function* phase(name,eventOrder){
        const meters=S.host?.meters;
        if(meters)meters.start(name);
        // An enabled sibling must not enter the phase that enabled it.
        // This applies to existing scripts as well as AddComponent.
        const limit=activation;
        // XRI's UI module runs before the interaction manager. A ray's
        // cached UI result and the C# callbacks must see the same frame.
        let managerOrder=name==='Update'&&hooks.$xrUI&&hooks.$xrRegistry?
            doc.xr?.interactionOrder??-105:undefined;
        const batch=!!(spatialReads&&spatialWork());
        if(batch)S.spatialRead=true;
        try{
            for(const s of sequence(phases[name])){
                // Scripts with an earlier execution order can update a
                // virtual input device before the EventSystem reads it.
                if(eventOrder!==undefined&&s.$order>=eventOrder){
                    if(batch){S.spatialRead=false;physics.endRead()}
                    deliverInput(managerOrder!==undefined);
                    eventOrder=undefined;
                    if(batch)S.spatialRead=true;
                }
                if(managerOrder!==undefined&&s.$order>=managerOrder){
                    if(batch){S.spatialRead=false;physics.endRead()}
                    deliverInteractions();
                    managerOrder=undefined;
                    if(batch)S.spatialRead=true;
                }
                if(!s.$running||s.$activation>limit||!active(s.$node))continue;
                if(!s.$started&&awaitingStart.size){
                    if(batch){S.spatialRead=false;physics.endRead()}
                    yield* startOne(s);
                    if(batch)S.spatialRead=true;
                }
                if(s.$running&&s.$activation<=limit){
                    if(renderSteps?.has(hooks[s.$type]?.[name]))yield* renderMessage(s,name);
                    else invoke(s,name);
                }
            }
            if(eventOrder!==undefined){
                if(batch){S.spatialRead=false;physics.endRead()}
                deliverInput(managerOrder!==undefined);
            }
            if(managerOrder!==undefined){
                if(batch){S.spatialRead=false;physics.endRead()}
                deliverInteractions();
            }
        }finally{
            if(batch){S.spatialRead=false;physics.endRead()}
        }
        if(awaitingStart.size)yield* startScripts();
        if(meters)meters.end(name);
    }
    const visible=new Set(),hidden=new Set(),screens=new Set();
    let tree=0,removed=false,loading=true,stamp=0,reading=false;
    // URP Forward reserves a directional light. The other slots are
    // governed by the active asset and the primary camera's renderer.
    // Forward+ and deferred renderers have no per-object forward cap.
    const lighting={};
    S.lightProfile=()=>{
        const active=S.host?.pipeline;
        const row=active===undefined?doc.lighting:active;
        const mode=row?.mainLightRenderingMode;
        const universal=mode!==undefined;
        let path=0;
        if(row?.renderPaths){
            const camera=S.cameras?.main?.()?.$node||S.map?.[S.doc.camera];
            const index=camera?.universal?.rendererIndex??camera?.projection?.rendererIndex??-1;
            const candidate=row.renderPaths[index];
            path=candidate>=0?candidate:row.renderPaths[row.defaultRenderer]??0;
        }
        const clustered=path===2||path===3;
        const extra=clustered?1:row?.additionalLightsRenderingMode??1;
        lighting.urp=active===undefined?universal||doc.forward?.pipeline||doc.pipelineShadows:!!active;
        lighting.main=!universal||clustered||mode===1;
        lighting.additional=extra===0?0:universal&&path===0?row.maxAdditionalLightsCount??8:Infinity;
        lighting.vertex=extra===2;
        lighting.blendProbes=row?.reflectionProbeBlending!==false||!!row?.gpuResidentDrawerMode;
        lighting.boxProbes=row?.reflectionProbeBoxProjection!==false;
        lighting.cookies=row?.supportsLightCookies!==false;
        lighting.layers=active===null?false:row?.useRenderingLayers;
        lighting.pixels=S.host?.level?.pixelLightCount??row?.pixelLightCount??Infinity;
        lighting.soft=row?.supportsSoftShadows??(S.host?.level?.shadows!==1);
        return lighting;
    };
    // Lens has one native shadow map. URP's main slot is chosen
    // before shadow eligibility, even for an unshadowed sun. A spot
    // can still cast when per-pixel additional lights are enabled.
    S.shadowLight=profile=>{
        const explicit=S.harmonics?.explicitSun?.$node;
        let main=null,spot=null;
        const eligible=l=>l.mask!==0&&l.shadows&&l.shadowStrength;
        for(const n of S.lamps||[]){
            const l=n.light;
            if(n.dead||n.prefab||!l?.enabled||l.intensity<=0||!S.active(n)||S.ar?.located?.(n)===false)continue;
            if(l.type==='Directional'){
                if(!profile.main||(!profile.urp&&!eligible(l)))continue;
                if(n===explicit||!main||main!==explicit&&l.intensity>main.light.intensity)main=n;
            }else if(l.type==='Spot'&&l.range>0&&eligible(l)&&(!spot||l.intensity>spot.light.intensity))spot=n;
        }
        if(main&&eligible(main.light)&&S.shadowRange(true)!==0)return main;
        if(spot&&(!profile.urp||profile.additional>0&&!profile.vertex)&&S.shadowRange(false)!==0)return spot;
        return null;
    };
    S.shadowRange=directional=>S.host?.shadowRange?.(directional)??
        ((directional?doc.noMainShadows:doc.noExtraShadows)?0:doc.shadowRange);
    function rawActive(n,on){if(n.active!==!!on){n.active=!!on;tree++}}
    function indexVisibility(n,on){
        if(n.poseRig){
            const joints=n.poseRig.joints;
            for(let i=2;i<joints.length;i++){
                const bone=joints[i];
                if(on){visible.add(bone);hidden.delete(bone)}
                else if(visible.delete(bone)&&adapter.sync)hidden.add(bone);
            }
        }
        if(on){
            visible.add(n);hidden.delete(n);
        }else if(visible.delete(n)&&adapter.sync)hidden.add(n);
        if(S.ui&&n.ui){
            S.ui.visibility(n,on);
            if(S.layout&&n.layoutVisible!==on){
                n.layoutVisible=on;
                S.layout.mark(n);
            }
        }
    }
    // A hit-test or clipping pass reads a consistent hierarchy. Never carry
    // this shortcut past callbacks that can change a transform.
    function readSpace(fn){
        if(reading)return fn();
        reading=true;stamp++;
        try{return fn()}finally{reading=false}
    }
    Object.assign(S,{rawActive,readSpace,visible,hidden,animated,physical,activate,alignScreens,screens});
    const physics=polyPhysics(M,S);
    const materials3D=(doc.materials3D||[]).map(physics.surfaceMaterial);
    const materials2D=(doc.materials2D||[]).map(physics.material);
    S.physics=physics;
    if(doc.queries2D)S.queries2D=polyQueries2D(M,S);
    if(doc.keywordSpace)S.shaderKeys=polyShaderKeywords(M,S);
    S.visual=polyVisual(M,S);
    if(doc.spriteAPI)S.spriteAssets=polySpriteAssets(M,S);
    if(doc.spriteBlend)S.spriteBlend=polySpriteBlend(M,S);
    if(doc.spriteStreams)S.spriteStreams=polySpriteStreams(M,S);
    if(typeof polyInt64==='function')S.i64=polyInt64(exception);
    if(doc.decimal)S.decimal=polyDecimal(S);
    if(doc.civilTime)S.civil=polyCivilTime(S);
    if(doc.numbers)S.numbers=polyNumbers(S);
    if(doc.regex)S.regex=polyRegularExpressions(S);
    if(doc.fontEngine)S.fontEngine=polyFontEngine(S);
    if(doc.textCore)S.textCore=polyTextCore(M,S);
    if(doc.buffers)S.buffers=polyBuffers(M,S);
    if(doc.tables)S.tables=polyNativeTables(M,S);
    if(doc.graphicMeshes){S.graphicMeshes=polyGraphicMeshes(M,S);S.canvasUpdates=polyCanvasUpdates(M,S)}
    if(doc.guids)S.guids=polyGuids(S);
    const frames=doc.types?.$frames?(S.frames=polyManagedFrames(S)):null;
    if(doc.typography)S.typography=polyTypography(M,S);
    if(doc.fixedValues)S.fixedValues=polyFixedValues(M,S);
    if(doc.nativeSort)S.nativeSort=polyNativeSort(M,S);
    if(doc.jobs)S.jobs=polyJobs(M,S);
    if(doc.jobProducers)S.jobProducers=polyJobProducers(M,S);
    if(doc.transformJobs)S.transformJobs=polyTransformJobs(M,S);
    if(doc.particleJobs)S.particleJobs=polyParticleJobs(M,S);
    if(doc.numerics)S.numerics=polyNumerics(M,S);
    if(typeof polyCollections==='function')S.collections=polyCollections(M,S);
    if(doc.graphicsFormats)S.formats=polyGraphicsFormats(M,S);
    if(doc.fog)S.fog={...doc.fog,color:M.color(...doc.fog.color)};
    if(typeof polyHarmonics==='function'&&(doc.illumination||doc.harmonics))S.harmonics=polyHarmonics(M,S);
    if(doc.lightmapAccess||doc.forward?.baked)S.lightmaps=polyLightmaps(M,S);
    if(doc.volumeLighting)S.lightProbes=polyLightProbes(M,S);
    S.cameras=polyCameras(M,S);
    if(typeof polyValues==='function')S.values=polyValues(M,S);
    if(typeof polyCurves==='function')S.curves=polyCurves(M,S);
    if(typeof polyParticles==='function'&&doc.particles)S.particles=polyParticles(M,S);
    if(typeof polyLines==='function')S.lines=polyLines(M,S);
    if(doc.trails)S.trails=polyTrails(M,S);
    if(doc.ribbonMesh)S.bakeRibbon=polyRibbonMesh(M,S);
    S.primary=pointer;
    // Count emitted basic blocks, including calls. A large 2D board can
    // legitimately use 300k blocks during a single match scan. Cap work
    // across all callbacks, including nested calls and scene transitions.
    const preparedSamples=doc.voices?.prepared;
    const workLimit=1000000;
    let accumulator=0,initialFixed=true,depth=0,budget=workLimit,serial=1,paused=false,restarting=false;
    let tasks=[],pending=[],instance=0;
    const routines=new Set();
    function reset(){restarting=true}
    // Never swallow platform limitations or the recursion / work budgets.
    function exception(value,type='System.Exception',inner=null){
        if(value instanceof Error)return frames?frames.raised(value):value;
        const e=Error(value==null?'Null exception':String(value));
        e.managed=true;e.$type=type;e.inner=inner;
        return e;
    }
    S.nullCall=()=>{throw exception('Null reference in virtual call','System.NullReferenceException')};
    S.exceptionCount=0;
    // Only the engine's callback boundary can report and continue. A direct
    // method call, a constructor and a nested delegate still unwind into
    // their caller. Hosts with no exception sink fail fast (including tests).
    function reportCallback(error,phase){
        if(!adapter.unhandled||!error?.managed||typeof phase!=='string'||phase.startsWith('$'))throw error;
        S.exceptionCount++;
        adapter.unhandled({type:error.$type,method:error.polyMethod,phase,frame:time.frameCount,count:S.exceptionCount},error);
    }
    S.reportCallback=reportCallback;
    const parentError={
        'System.DllNotFoundException':'System.TypeLoadException','System.EntryPointNotFoundException':'System.TypeLoadException',
        'System.ArgumentNullException':'System.ArgumentException','System.ArgumentOutOfRangeException':'System.ArgumentException',
        'System.ObjectDisposedException':'System.InvalidOperationException',
        'System.Text.RegularExpressions.RegexMatchTimeoutException':'System.TimeoutException',
        'System.Threading.Tasks.TaskCanceledException':'System.OperationCanceledException',
        'System.DivideByZeroException':'System.ArithmeticException','System.OverflowException':'System.ArithmeticException',
        'System.IO.FileNotFoundException':'System.IO.IOException','System.IO.DirectoryNotFoundException':'System.IO.IOException',
        'System.IO.EndOfStreamException':'System.IO.IOException','System.IO.PathTooLongException':'System.IO.IOException',
        'System.PlatformNotSupportedException':'System.NotSupportedException','System.UriFormatException':'System.FormatException',
        'System.Text.EncoderFallbackException':'System.ArgumentException','System.Text.DecoderFallbackException':'System.ArgumentException'
    };
    function catches(e,type){
        if(!catchable(e))return false;
        if(type==='System.Object'||type==='System.Exception')return true;
        let key=e.$type;
        if(type==='System.SystemException'&&key!=='System.Exception'&&key.startsWith('System.'))return true;
        if(hooks.$bases?.[key]?.includes(type))return true;
        while(key){if(key===type)return true;key=parentError[key]}
        return false;
    }
    // A host error must escape an emitted catch(Exception) or async state
    // machine even if it happens to resemble a managed exception message.
    function catchable(e){if(frames)frames.record(e);return e?.managed===true}
    function step(cost=1){if((budget-=cost)<0)throw Error('C# instruction budget exceeded')}
    // Resolve static construction on first use. Running an initializer may
    // reach another type, or read its own still-default fields through a cycle.
    const initialized=new Map();
    function initialize(type){
        if(initialized.has(type)){
            const thrown=initialized.get(type);
            if(thrown)throw thrown;
            return;
        }
        const id=doc.init?.[type];
        if(!Number.isInteger(id))return;
        initialized.set(type,null);
        try{
            run(id,[]);
            // The pipeline sets these properties on its initial registry
            // only. Replacements belong to the script that installed them.
            if(type==='Rendering.SupportedRenderingFeatures'&&doc.urp){
                const features=S.statics[type+'.s_Active'];
                if(features){
                    features['<supportsHDR>k__BackingField']=+!!doc.urp.supportsHDR;
                    features['<rendersUIOverlay>k__BackingField']=1;
                }
            }
        }
        catch(error){initialized.set(type,error);throw error}
    }
    S.initialize=initialize;
    // Calling an interface implementation on a box mutates that box.
    // A normal unbox.any reads a separate copy.
    // A constrained interface call starts with a managed reference even
    // for T : class. A class implementation receives the object itself,
    // while a value implementation needs the original mutable storage.
    S.receiver=x=>{
        const value=get(x);
        if(value?.$box)return ref(value,'value');
        return x?.$ref&&value?.$type&&!value.$struct?value:x;
    };
    // Loading and render waits share the linked managed call stack. Host
    // callbacks still drain synchronous code, including exception filters.
    const renderSteps=doc.renderSteps?.length?new Set(doc.renderSteps):null;
    const loadSteps=renderSteps||doc.loadSteps?.length?new Set([...(doc.loadSteps||[]),...(renderSteps||[])]):null;
    let frameSteps=null;
    const loadNow=adapter.loadNow||Date.now;
    let pendingLoad=null,deadline=0,countdown=0;
    S.loadingScene=false;
    S.sliceDue=()=>{
        if(!pendingLoad||--countdown>0)return false;
        countdown=64;
        return loadNow()>=deadline;
    };
    function drain(iterator){
        let item=iterator.next();
        while(!item.done){
            // A deferred CPU read cannot be completed synchronously from
            // an indirect host callback. Propagate through managed finally.
            item=item.value?.draw?iterator.throw(S.exception('This callback cannot wait for a pending camera draw. Read the target on the next frame.')):iterator.next();
        }
        return item.value;
    }
    S.drain=drain;
    S.pixelCall=function* (type,name,x,args,...rest){
        if(S.capture)yield* S.capture.wait(type,name,args,rest[2]);
        if(adapter.deferDraw&&S.targets){
            // A cube capture can span several camera submissions. Wait
            // only for passes that the consumer actually needs.
            for(let count=0;;count++){
                const surface=S.targets.pending(type,name,args,x);
                if(!surface)break;
                if(count>=8)throw S.exception('Render pass could not complete within eight submissions');
                yield {draw:surface};
            }
        }
        return S.call(type,name,x,args,...rest);
    };
    function methodError(error,id){
        if(frames)frames.record(error);
        if(!error.polyMethod) {
            error.polyMethod=doc.symbols&&doc.symbols[id]||String(id);
            error.managedMessage=error.message;
            error.message=error.polyMethod+': '+error.message;
        }
        throw error;
    }
    S.loadCall=function* (id,args){
        if(!pendingLoad&&!frameSteps||!loadSteps?.has(id))return run(id,args);
        if(depth>=96)throw Error('Recursion limit');
        const barrier=S.spatialRead&&!spatialReads.has(id);
        if(barrier){S.spatialRead=false;physics.endRead()}
        depth++;if(frames)frames.enter(id);
        try{return yield* program[id](S,args)}
        catch(error){methodError(error,id)}
        finally{if(frames)frames.exit();depth--;if(barrier)S.spatialRead=true}
    };
    function run(id,args) {
        if(adapter.layoutOnly)return;
        if(id==null||!program[id])throw Error('Unknown C# method '+id);
        if(depth>=96)throw Error('Recursion limit');
        // Interrupt the batch even if a nested method exits by throwing.
        // No result can cross an unclassified call or an engine phase.
        const barrier=S.spatialRead&&!spatialReads.has(id);
        if(barrier){S.spatialRead=false;physics.endRead()}
        depth++;if(frames)frames.enter(id);
        try {
            if(preparedSamples&&preparedSamples[id]){
                if(preparedSamples[id].initialize)initialize(preparedSamples[id].initialize);
                const clip=S.sounds?.memory?.prepared(preparedSamples[id],args);
                if(clip)return clip;
            }
            const value=program[id](S,args);
            return loadSteps?.has(id)?drain(value):value;
        } catch(error){methodError(error,id)}
        finally{if(frames)frames.exit();depth--;if(barrier)S.spatialRead=true}
    }
    // Store method indices and receiver references, never source strings. Snapshot
    // each invocation list so that listeners can edit subscriptions during calls.
    function methods(fn){return fn?fn.chain||[fn]:[]}
    // The comparison is ordered and includes both target and method.
    // Native callback closures do not have a compiled method ID.
    function same(a,b){
        if(a===b)return true;
        if(!a||!b||a.receiver!==b.receiver||a.$type&&b.$type&&a.$type!==b.$type)return false;
        if(a.$nativeDelegate||b.$nativeDelegate)return a.$nativeDelegate===b.$nativeDelegate;
        if(a.$panelNotice||b.$panelNotice)return a.$panelNotice===b.$panelNotice;
        if(a.builtin||b.builtin)return a.builtin?.[0]===b.builtin?.[0]&&a.builtin?.[1]===b.builtin?.[1];
        return a.id!=null&&a.id===b.id;
    }
    const delegateTypes=new Set(hooks.$delegates||[]);
    // The closed delegate type distinguishes a callable from an arbitrary
    // object with similarly named fields. Repeated method-group conversions
    // create new wrappers but keep the same target and method.
    function isDelegate(d){
        return !!d?.$type&&delegateTypes.has(d.$type);
    }
    function equalDelegates(left,right){
        if(left===right)return true;
        if(!left||!right||!!left.chain!==!!right.chain)return false;
        const a=methods(left),b=methods(right);
        return a.length===b.length&&a.every((value,i)=>same(value,b[i]));
    }
    function combine(left,right,subtract=false,repeat=false){
        if(!right)return left??null;
        if(!left)return subtract?null:right;
        const a=methods(left).slice(),b=methods(right);
        const type=left.$type??a[0]?.$type,other=right.$type??b[0]?.$type;
        if(type&&other&&type!==other)throw S.exception('Mismatched delegate types','System.ArgumentException');
        if(subtract&&left===right)return null;
        if(subtract&&right.chain&&!left.chain)return b.some(item=>same(item,left))?null:left;
        if(!subtract)a.push(...b);
        else if(b.length){
            let found=false;
            for(let i=a.length-b.length;i>=0;i--){
                if(!b.every((item,j)=>same(item,a[i+j])))continue;
                if(left.chain&&a.length===1&&!right.chain)
                    throw S.exception('No further single delegate can be removed','System.InvalidOperationException');
                found=true;a.splice(i,b.length);
                if(!repeat)break;
                // Removing a sequence can bring an earlier prefix and a
                // later suffix together into another matching sequence.
                i=Math.min(i,a.length-b.length+1);
            }
            if(!found)return left;
        }
        // Removing a whole invocation list preserves the multicast
        // representation in Unity Mono, even for one remaining listener.
        return a.length>1||subtract&&right.chain?{chain:a,$type:type}:a[0]||null;
    }
    function delegateCall(name,fn,args){
        const [a,b]=args;
        switch(name){
            case 'Combine':
                if(args.length===1)return (a||[]).reduce((f,g)=>combine(f,g),null);
                return combine(a,b);
            case 'Remove':case 'RemoveAll':return combine(a,b,true,name==='RemoveAll');
            case 'op_Equality':case 'op_Inequality':return +(equalDelegates(a,b)===(name==='op_Equality'));
        }
        if(!fn)S.nullCall();
        if(name==='Equals')return +equalDelegates(fn,a);
        if(name==='GetInvocationList')return methods(fn).slice();
        // Unity's Mono player reads m_target on the delegate itself.
        // A multicast wrapper only has the invocation list.
        if(name==='get_Target')return fn.receiver??null;
        throw S.exception('Unsupported delegate method '+name,'System.NotSupportedException');
    }
    function broadcast(fn,args){
        let result;
        for(const entry of methods(fn)){
            if(entry.$nativeDelegate){result=entry.$nativeDelegate(...args);continue}
            if(entry.$panelNotice){entry.$panelNotice(args[1]);continue}
            const owner=entry.receiver;
            if(entry.missing||entry.persistent&&entry.state===0||owner?.$dead||owner?.$node?.dead)continue;
            if(entry.openInstance&&args[0]==null)S.nullCall();
            const list=owner!=null?[S.receiver(owner)]:entry.bound?[null]:[];
            const values=entry.constant!==undefined?[entry.constant]:entry.args!==0?args:[];
            if(entry.builtin)result=S.call(entry.builtin[0],entry.builtin[1],owner,values);
            else{
                const id=entry.openInstance&&entry.method?.dispatch?
                    S.resolveSlot(entry.method,args[0]).id:entry.id;
                result=run(id,list.concat(values));
            }
        }
        return result;
    }
    function signal(source,key,args=[]){
        if(source.immediate)S.imgui.signal(source,key,args);
        if(source.element&&S.toolkit)S.toolkit.control(source,key,args);
        // A replacement UnityEvent keeps its identity and listeners. Existing
        // references to the previous event must still invoke the old list.
        const event=source[key];
        const list=event?.signals?event.signals[event.key]:
            event===null&&own(source,key)?null:source.events&&source.events[key];
        if(list)for(const entry of list.slice())broadcast(entry,args);
    }
    function listen(event,name,args){
        const list=event.signals[event.key]||(event.signals[event.key]=[]);
        if(name.includes('Persistent')){
            const saved=list.filter(e=>e.persistent);
            if(name==='GetPersistentEventCount')return saved.length;
            const entry=saved[args[0]];
            if(!entry)throw exception('Persistent call index out of range','System.ArgumentOutOfRangeException');
            if(name==='GetPersistentTarget')return entry.receiver??null;
            if(name==='GetPersistentMethodName')return entry.name??'';
            if(name==='GetPersistentListenerState')return entry.state??2;
            if(name==='SetPersistentListenerState'){entry.state=args[1];return}
        }
        if(name==='AddListener')list.push(args[0]);
        else if(name==='Invoke')signal({events:event.signals},event.key,args);
        else if(name==='RemoveListener'||name==='RemoveAllListeners'){
            for(let i=list.length-1;i>=0;i--)
                if(!list[i].persistent&&(name==='RemoveAllListeners'||same(list[i],args[0])))list.splice(i,1);
        }else throw exception('Unsupported UnityEvent operation '+name,'System.NotSupportedException');
    }
    Object.assign(S,{isDelegate,equalDelegates,combine,delegateCall,broadcast,signal,listen});
    S.overridden=(slot,receiver)=>Number.isInteger(hooks.$dispatch?.[slot]?.[get(receiver)?.$type]);
    function method(slot,receiver){
        const obj=get(receiver);
        if(obj==null)S.nullCall();
        const id=hooks.$dispatch?.[slot]?.[obj.$type];
        if(!Number.isInteger(id))throw Error('Unresolved dispatch slot '+slot+' for '+obj.$type);
        return id;
    }
    function allocate(type){
        return type&&hooks.$bases?.[type]?.includes('System.Collections.Generic.List`1')?[]:Object.create(null);
    }
    function make(type,id,args,next,current,reset) {
        const obj=hooks.$bases?.[type]?.includes('System.Exception')?exception('',type):allocate(type);
        obj.$type=type;obj.$next=next;
        if(current>=0){obj.$current=current;obj.$reset=reset}
        if(hooks.$structs?.[type]){
            // Value-type constructors receive a managed address. The IL
            // may replace the complete value through initobj or stobj.
            obj.$struct=true;
            const local=[obj];
            run(id,[ref(local,0)].concat(args));
            return local[0];
        }
        run(id,[obj].concat(args));return obj;
    }
    function zero(type) {
        if(type==='ArticulationJacobian'||type==='ArticulationDrive'||type==='ArticulationReducedSpace')return polyArticulationValue(type);
        if(S.shaderKeys?.handles(type))return S.shaderKeys.zero(type);
        if(type==='System.RuntimeTypeHandle'||type==='System.RuntimeMethodHandle'||
            type==='System.RuntimeFieldHandle'||type==='System.ModuleHandle')return {$type:type,$struct:true,owner:null};
        if(type==='TransformHandle'||type==='Unity.Loading.LoadableSceneId')return {$type:type,$struct:true,key:0};
        if(type==='SceneManagement.Scene')return S.scenes?.invalid()||{$type:type,handle:0};
        if(type==='RenderingLayerMask'||type==='LayerMask'||type==='Unity.Collections.AllocatorManager+AllocatorHandle')return 0;
        if(S.xrDevices?.supports(type))return S.xrDevices.zero(type);
        if(S.contactEvents&&(type==='ContactPairHeader'||type==='ContactPair'||type==='ContactPairPoint'||
            type==='ModifiableContactPair'||type==='ModifiableMassProperties'))
            return S.contactEvents.zero(type);
        if(S.immediatePhysics&&type.startsWith('LowLevelPhysics.'))return S.immediatePhysics.zero(type);
        if(S.physicsCommands?.supports(type))return S.physicsCommands.zero(type);
        if(S.propertyBindings?.value(type))return S.propertyBindings.empty(type);
        if(type==='TagHandle')return {$type:type,$struct:true,m_TagIndex:0};
        if(S.terrain?.foliage&&(type==='TreeInstance'||type==='DetailInstanceTransform'))return S.terrain.foliage.initial(type);
        if(type==='CombineInstance')return {$type:type,$struct:true};
        if(type==='BoneWeight1')return {$type:type,$struct:true,weight:0,boneIndex:0};
        if(type==='BoneWeight'||type==='U2D.SpriteBone')return S.spriteStreams?.zero(type)||{$type:type,$struct:true};
        if(S.ar&&(type.startsWith('XR.ARSubsystems.')||type.startsWith('XR.ARFoundation.')))return S.ar.values.zero(type);
        if(type==='Hash128')return {$type:type,$struct:true,u64_0:0,u64_1:0};
        if(S.tasks&&S.tasks.value(type))return {$type:type,$struct:true};
        if(S.muscles&&(type.startsWith('Human')||type==='SkeletonBone')){
            const empty=S.muscles.zero(type);
            if(empty)return empty;
        }
        if(type==='BoundingSphere')return {$type:type,$struct:true,position:v(),radius:0};
        if(type==='CullingGroupEvent')return {$type:type,$struct:true,index:0,before:0,current:0};
        if(S.addresses&&S.addresses.handles(type))return S.addresses.empty(type);
        if(hooks.$structs?.[type]){
            const blank=doc.physicsCore2D?.$zero?.[type];
            return blank?copy(blank):{$type:type,$struct:true};
        }
        if(type.startsWith('System.ValueTuple`'))return {$type:type,$struct:true};
        if(type==='ClothSphereColliderPair'&&S.fabric)return S.fabric.pair();
        if(type==='ClothSkinningCoefficient'&&S.fabric)return S.fabric.limit();
        if(S.nav?.handles(type))return S.nav.zero(type);
        if(S.playables?.handles(type))return {$type:type};
        if(S.features?.handles(type))return S.features.zero(type);
        if(type==='InstantiateParameters'||type==='AsyncInstantiateOperation`1+Awaiter')return {$type:type,$struct:true};
        if(type==='Rendering.AsyncGPUReadbackRequest')return {$type:type,$struct:true,request:null};
        if(type==='RenderParams'||type==='Rendering.RenderTargetIdentifier')return {$type:type,$struct:true};
        if(S.spans){
            const value=S.spans.zero(type);
            if(value)return value;
        }
        if(type==='LOD'||type==='FrameTiming'||type==='Camera+GateFitParameters'||type==='FrustumPlanes'||type==='RenderTextureDescriptor')return {$type:type,$struct:true};
        if(type==='Rendering.SphericalHarmonicsL2'&&S.harmonics)return S.harmonics.empty();
        if(S.values?.has(type))return S.values.zero(type);
        if(S.particleApi&&type.startsWith('ParticleSystem+'))return S.particleApi.zero(type);
        if(type==='LowLevel.PlayerLoopSystem'&&S.scheduling)return S.scheduling.blank();
        if(type==='System.Decimal'&&S.decimal)return S.decimal.constant('Zero');
        if(type==='RangeInt')return {$type:'RangeInt',$struct:true,start:0,length:0};
        if(type==='System.TimeSpan'&&S.scheduling)return S.scheduling.span(0);
        if(S.civil&&(type==='System.DateTime'||type==='System.DateTimeOffset'))return S.civil.constant(type,'MinValue');
        if(type==='System.Threading.CancellationToken'||type==='System.Threading.CancellationTokenRegistration'||type==='System.Threading.SpinLock')
            return {$type:type,$struct:true,owner:null,held:0};
        if(type==='Networking.DownloadedTextureParams')return {$type:type,$struct:true,flags:0,mipmapCount:0};
        if(type==='RefreshRate')return {$type:type,$struct:true,numerator:0,denominator:0};
        if(type==='WebCamDevice'&&S.ar?.camera)return S.ar.camera.zero(type);
        if(type==='Resolution')return {$type:type,$struct:true,width:0,height:0,refreshRateRatio:zero('RefreshRate')};
        if(type==='Touch')return {$type:type,$struct:true,position:v2(),rawPosition:v2(),deltaPosition:v2()};
        if(type==='PenData')return {$type:type,$struct:true,position:v2(),tilt:v2(),deltaPos:v2(),
            pressure:0,twist:0,contactType:0,penStatus:0};
        if(type==='InputSystem.EnhancedTouch.Touch')return {$type:type,valid:false};
        if(type==='Random+State')return {$type:type,$struct:true,s0:0,s1:0,s2:0,s3:0};
        if(type==='RaycastHit')return {$type:type,$struct:true,normal:v(),point:v(),distance:0,collider:null,transform:null,
            rigidbody:null,triangleIndex:0,barycentricCoordinate:v(1),textureCoord:v2(),textureCoord2:v2()};
        if(type==='PhysicsShape2D')return {$type:type,$struct:true,shapeType:0,radius:0,vertexStartIndex:0,vertexCount:0,
            useAdjacentStart:0,useAdjacentEnd:0,adjacentStart:v2(),adjacentEnd:v2()};
        if(type==='ContactPoint2D')return {$type:type,$struct:true,normal:v2(),point:v2(),relativeVelocity:v2(),
            collider:null,otherCollider:null,rigidbody:null,otherRigidbody:null,enabled:0,separation:0,
            normalImpulse:0,tangentImpulse:0,friction:0,bounciness:0};
        if(type==='RaycastHit2D')return {$type:type,$struct:true,normal:v2(),point:v2(),centroid:v2(),distance:0,fraction:0,transform:null,rigidbody:null,collider:null};
        // default(T) zeroes fields even for types with a custom constructor.
        if(type==='Rigidbody2D+SlideResults')return {$type:type,$struct:true,remainingVelocity:v2(),position:v2(),
            iterationsUsed:0,slideHit:zero('RaycastHit2D'),surfaceHit:zero('RaycastHit2D')};
        if(type==='Rigidbody2D+SlideMovement')return {$type:type,$struct:true,surfaceUp:v2(),surfaceAnchor:v2(),
            gravity:v2(),startPosition:v2(),selectedCollider:null};
        if(type==='ColliderDistance2D')return {$type:type,$struct:true,pointA:v2(),pointB:v2(),normal:v2()};
        if(type==='PhysicsSceneLoadScope'||type==='PhysicsScene'||type==='SceneManagement.LoadSceneParameters'||type==='SceneManagement.CreateSceneParameters'||
            type==='PhysicsScene2D'||type==='ContactFilter2D'||type==='PhysicsJobOptions2D')return {$type:type,$struct:true};
        if(type==='JointMotor')return {$type:type,$struct:true,targetVelocity:0,force:0,freeSpin:0};
        if(type==='JointLimits')return {$type:type,$struct:true,min:0,max:0,bounciness:0,bounceMinVelocity:0,contactDistance:0};
        if(type==='WheelFrictionCurve')return {$type:type,$struct:true,extremumSlip:0,extremumValue:0,asymptoteSlip:0,asymptoteValue:0,stiffness:0};
        if(type==='WheelHit')return {$type:type,$struct:true,collider:null,point:v(),normal:v(),forwardDir:v(),sidewaysDir:v(),force:0,forwardSlip:0,sidewaysSlip:0};
        if(type==='JointSpring')return {$type:type,$struct:true,spring:0,damper:0,targetPosition:0};
        if(type==='SoftJointLimit')return {$type:type,$struct:true,limit:0,bounciness:0,contactDistance:0};
        if(type==='SoftJointLimitSpring')return {$type:type,$struct:true,spring:0,damper:0};
        if(type==='JointDrive')return {$type:type,$struct:true,positionSpring:0,positionDamper:0,maximumForce:0,useAcceleration:0};
        if(type==='JointMotor2D')return {$type:type,$struct:true,motorSpeed:0,maxMotorTorque:0};
        if(type==='JointAngleLimits2D'||type==='JointTranslationLimits2D')return {$type:type,$struct:true,min:0,max:0};
        if(type==='JointSuspension2D')return {$type:type,$struct:true,frequency:0,dampingRatio:0,angle:0};
        if(type==='Ray')return {origin:v(),direction:v()};
        if(type==='Ray2D')return {origin:v2(),direction:v2()};
        if(type==='XR.Interaction.Toolkit.Interactables.DistanceInfo')
            return {$type:type,$struct:true,point:v(),distanceSqr:0,collider:null};
        if(type==='Pose')return {position:v(),rotation:q(0,0,0,0)};
        if(S.numerics&&type.startsWith('Unity.Mathematics.'))return S.numerics.zero(type.slice(18));
        if(type==='Unity.Mathematics.float2')return v2();
        if(type==='Unity.Mathematics.float3')return v();
        if(type==='Unity.Mathematics.float4')return q(0,0,0,0);
        if(type==='Vector2')return v2();
        if(type==='Vector3')return v();
        if(type==='Quaternion')return q(0,0,0,0);
        if(type==='Color'||type==='Color32')return color(0,0,0,0);
        if(type==='Unity.Jobs.JobHandle'&&S.jobs)return S.jobs.done(0);
        if(type==='Jobs.TransformAccessArray'||type==='Jobs.TransformAccess')return {$type:type,$struct:true};
        if(S.dataStreams&&(type==='Unity.Collections.DataStreamWriter'||type==='Unity.Collections.DataStreamReader'))
            return {$type:type,$struct:true,p:0,n:0,bits:0,failures:0,m_SendHandleData:0};
        if(S.bitStorage?.owns(type))return {$type:type,$struct:true,Ptr:0,Length:0,Capacity:0,Allocator:0};
        if(S.nativeText?.owns(type))return S.nativeText.empty(type);
        if(S.unsafeContainers?.owns(type))return {$type:type,$struct:true,Ptr:0,m_length:0,m_capacity:0,Allocator:0,head:0};
        if(S.buffers&&(type.startsWith('Unity.Collections.Native')||type.startsWith('Unity.Collections.Unsafe')||
            type.startsWith('Unity.Collections.LowLevel.Unsafe.Unsafe')))return {$type:type,$struct:true,$buffer:true,block:null,start:0,size:0};
        if(type==='XR.Interaction.Toolkit.Locomotion.Teleportation.TeleportRequest')return {$struct:true,$type:type,destinationPosition:v(),destinationRotation:q(0,0,0,0),matchOrientation:0,requestTime:0};
        if(type==='Animations.ConstraintSource')return {$struct:true,$type:type,weight:0,sourceTransform:null};
        if(type.startsWith('UIElements.')&&S.toolkit?.grid?.types.has(type.slice(11)))
            return S.toolkit.grid.emptyValue(type.slice(11));
        if(type.startsWith('UIElements.')&&S.toolkit?.surfaces?.types.has(type.slice(11)))
            return S.toolkit.surfaces.emptyValue(type.slice(11));
        if(type==='UIElements.TextShadow')return {$type:type,$struct:true,offset:v2(),blurRadius:0,color:color(0,0,0,0)};
        if(type==='UIElements.StyleTextShadow')return {$type:type,$struct:true,$style:true,value:zero('UIElements.TextShadow'),keyword:0};
        if(type==='UIElements.AuthoringIdPath')return {$type:type,$struct:true,ids:[]};
        if(type==='UIElements.UniqueStyleString')return {$type:type,$struct:true,id:0,text:null};
        if(type==='Unity.Properties.PropertyPathPart')return {$type:type,kind:0,value:null,empty:true};
        if(type==='UIElements.BindingId'||type==='Unity.Properties.PropertyPath')return {$type:type,path:'',parts:[]};
        if(type==='UIElements.Vertex')return {$type:type,$struct:true,position:v(),tint:color(0,0,0,0),uv:v2()};
        if(type==='UIElements.Experimental.StyleValues')return {$type:type,$struct:true};
        if(type==='UIElements.StyleLength')return {$type:type,$struct:true,$style:true,value:zero('UIElements.Length'),keyword:0};
        if(type==='UIElements.ManipulatorActivationFilter')return {$type:type,$struct:true,button:0,modifiers:0,clickCount:0};
        if(type==='UIElements.Length')return {$type:type,$struct:true,value:0,unit:0};
        if(type==='UIElements.TransformOrigin')return {$type:type,$struct:true,x:zero('UIElements.Length'),y:zero('UIElements.Length'),z:0};
        if(type==='UIElements.StyleTransformOrigin')return {$type:type,$struct:true,$style:true,value:zero('UIElements.TransformOrigin'),keyword:0};
        if(type==='UIElements.Rotate')return {$type:type,$struct:true,angle:zero('UIElements.Angle'),axis:v(),none:false};
        if(type==='UIElements.Scale')return {$type:type,$struct:true,value:v()};
        if(type==='UIElements.Translate')return {$type:type,$struct:true,x:zero('UIElements.Length'),y:zero('UIElements.Length'),z:0,none:false};
        if(type==='UIElements.StyleTranslate'||type==='UIElements.StyleScale'||type==='UIElements.StyleRotate')
            return {$type:type,$struct:true,$style:true,value:zero('UIElements.'+type.slice(16)),keyword:0};
        if(type==='UIElements.FillGradient')return {$type:type,$struct:true,gradient:null,gradientType:0,addressMode:0,start:v2(),end:v2(),center:v2(),focus:v2(),radius:0};
        if(type==='UIElements.Angle')return {$type:type,$struct:true,value:0,unit:0};
        if(type==='CustomRenderTextureUpdateZone')return S.customTextures.zone();
        if(type==='UIVertex')return S.graphicMeshes.blank();
        if(type==='System.Guid')return S.guids.value();
        if(S.actions?.events&&type.startsWith('InputSystem.')){
            const value=S.actions.events.zero(type);
            if(value)return value;
        }
        if(type==='InputSystem.LowLevel.IMECompositionString')return {$type:type,$struct:true,text:''};
        if(type==='InputSystem.Utilities.InternedString')return {$type:type,$struct:true,text:null};
        if(type==='InputSystem.InputControlPath+ParsedPathComponent')return {$type:type,$struct:true,name:'',layout:'',displayName:'',usages:[]};
        if(type==='InputSystem.InputBinding')return S.actions.bindings.empty();
        if(type==='UI.Navigation')return {$type:type,$struct:true,mode:0,wrapAround:false,
            selectOnLeft:null,selectOnUp:null,selectOnRight:null,selectOnDown:null};
        if(type==='EventSystems.RaycastResult')return {$type:type,$struct:true,gameObject:null,module:null,
            worldPosition:v(),worldNormal:v(),origin:v(),screenPosition:v2(),distance:0,index:0,depth:0,sortingLayer:0,sortingOrder:0,displayIndex:0};
        if(type==='UI.SpriteState')return {$type:type,$struct:true,highlightedSprite:null,pressedSprite:null,selectedSprite:null,disabledSprite:null};
        if(type==='UI.ColorBlock')return {$type:type,$struct:true,normalColor:color(0,0,0,0),highlightedColor:color(0,0,0,0),
            pressedColor:color(0,0,0,0),selectedColor:color(0,0,0,0),disabledColor:color(0,0,0,0),colorMultiplier:0,fadeDuration:0};
        if(type==='Keyframe'||type==='GradientAlphaKey'||type==='GradientColorKey')return S.curves.zero(type);
        return Object.create(null);
    }
    function get(x){return x&&x.$ref?x.owner[x.key]:x}
    const integerArrays=new WeakMap();
    function stored(owner,value){
        if(typeof value!=='number'||!Array.isArray(owner))return copy(value);
        const tag=integerArrays.get(owner);
        return tag===1?value|0:tag===2?value>>>0:value;
    }
    function set(owner,key,value){if(owner==null)throw exception('Null reference at '+key,'System.NullReferenceException');owner[key]=stored(owner,value)}
    function ref(owner,key,fallback,element=false){
        if(owner==null)throw exception('Null reference at '+key,'System.NullReferenceException');
        if(fallback!==undefined&&!own(owner,key))owner[key]=fallback;
        return element?{$ref:true,owner,key,element}:{$ref:true,owner,key};
    }
    // Borrowed by the generated code for an immediate, read-only
    // struct accessor. Initialize missing fields as ldflda would, without
    // allocating a reference and a new default value on every read.
    function structField(owner,key,type){
        if(owner==null)throw exception('Null reference at '+key,'System.NullReferenceException');
        if(!own(owner,key))owner[key]=zero(type);
        return owner[key];
    }
    // A typed load copies a value even when its storage is already a
    // Vector or Quaternion. Read each component once and leave the stored
    // floats unchanged. A missing field creates no persistent storage.
    function vectorValue(a,width){
        if(!a||typeof a!=='object')return a;
        const x=a.x,y=a.y;
        return width===3?{x,y,z:a.z}:width===2?{x,y}:{x,y,z:a.z,w:a.w};
    }
    function writeAxes(a,b,c){
        // Read every input before assigning output slots, even for aliases.
        const axes=M.orthoNormalize(get(a),get(b),c?get(c):null);
        write(a,axes[0]);write(b,axes[1]);
        if(c)write(c,axes[2]);
    }
    // A field write preserves the identity of reference values. The
    // aggregate and array paths still handle boxed structs and integer slots.
    function setMember(owner,key,value){
        if(owner==null)throw exception('Null reference at '+key,'System.NullReferenceException');
        owner[key]=value;
    }
    function setVector(owner,key,value,width){
        if(owner==null)throw exception('Null reference at '+key,'System.NullReferenceException');
        owner[key]=vectorValue(value,width);
    }
    function vectorField(owner,key,width){
        if(owner==null)throw exception('Null reference at '+key,'System.NullReferenceException');
        if(own(owner,key))return vectorValue(owner[key],width);
        return width===3?v():width===2?v2():q(0,0,0,0);
    }
    function write(r,value){if(!r||!r.$ref)throw Error('Expected reference');set(r.owner,r.key,value)}
    function field(owner,key,fallback){if(owner==null)throw exception('Null reference at '+key,'System.NullReferenceException');return own(owner,key)?copy(owner[key]):fallback}
    // Typed references and primitive fields require no value-type clone.
    // Keep null and own-property behavior identical to the generic path.
    function member(owner,key,fallback){if(owner==null)throw exception('Null reference at '+key,'System.NullReferenceException');return own(owner,key)?owner[key]:fallback}
    const owns=Object.prototype.hasOwnProperty;
    function own(o,k){return owns.call(o,k)}
    function truth(x){return x!==null&&x!==undefined&&x!==0&&x!==false}
    function checked32(op,x,y,unsigned){
        x=unsigned?x>>>0:x|0;y=unsigned?y>>>0:y|0;
        const result=op==='mul'?x*y:op==='sub'?x-y:x+y;
        if(unsigned?result<0||result>4294967295:result< -2147483648||result>2147483647)
            throw exception('Integer overflow','System.OverflowException');
        return result;
    }
    function divide(x,y,unsigned,remainder){
        x=unsigned?x>>>0:x|0;y=unsigned?y>>>0:y|0;
        if(y===0)throw exception('Attempted to divide by zero.','System.DivideByZeroException');
        if(x===-2147483648&&y===-1)throw exception('Arithmetic operation resulted in an overflow.','System.OverflowException');
        if(remainder)return unsigned?(x%y)>>>0:(x%y)|0;
        return unsigned?(x/y)>>>0:(x/y)|0;
    }
    function initializeArray(dst,values){
        if(!Array.isArray(values)||dst.length!==values.length)throw Error('Array initializer size');
        for(let i=0;i<values.length;i++)dst[i]=stored(dst,values[i]);
    }
    function array(count,def,kind){
        if(count<0)throw exception('Array length out of range','System.OverflowException');
        if(count>1000000||!Number.isInteger(count))throw Error('Array length out of range');
        const output=Array.from({length:count},()=>copy(def));
        if(kind)integerArrays.set(output,kind);
        if(S.rectArrays)S.rectArrays.note(output,def,kind);
        return output;
    }
    S.length=arr=>{if(arr==null)S.nullCall();return arr.length};
    function element(arr,k){if(arr==null)S.nullCall();if(k<0||k>=arr.length)throw exception('Array bounds '+k,'System.IndexOutOfRangeException');return arr[k]}
    function at(arr,k){return copy(element(arr,k))}
    function put(arr,k,value){element(arr,k);arr[k]=stored(arr,value)}
    S.storeReference=(arr,k,value)=>{
        element(arr,k);
        if(value!=null)S.boxes?.checkStore(arr,value);
        arr[k]=value;
    };
    S.release=target=>{
        const x=get(target),id=hooks.$dispose?.[x?.$type];
        if(Number.isInteger(id))return run(id,[S.receiver(x)]);
        if(x?.$type==='TextGenerator')return S.legacyText.dispose(x);
        if(x?.$type==='VFX.VFXSpawnerState')return S.graphs.call(x.$type,'Dispose',x,[]);
        if(x?.$type==='PhysicsSceneLoadScope')return S.scenePhysics.scope('Dispose',x,[]);
        if(x?.$guiScope)return S.imgui.call('GUI+Scope','Dispose',x,[]);
        if(x?.$type==='XR.ARSubsystems.XRCpuImage'||x?.$type==='XR.ARSubsystems.XRCpuImage+AsyncConversion')
            return S.ar.camera.call(x.$type,'Dispose',target,[]);
        if(x?.$type==='XR.ARSubsystems.TrackableChanges`1')return S.ar.records.call(x.$type,'Dispose',target,[]);
        if(x?.$type==='HumanPoseHandler')return S.muscles.call(x.$type,'Dispose',x,[]);
        if(x?.$type==='Unity.Profiling.ProfilerMarker+AutoScope'||x?.$type==='Unity.Profiling.ProfilerRecorder')return S.host.profile(x.$type,'Dispose',x,[]);
        if(x?.$type==='System.Threading.SemaphoreSlim')return S.tasks.semaphore('Dispose',x,[]);
        if(S.tasks?.owns(x))return S.tasks.dispose(x);
        if(S.scheduling?.owns(x?.$type))return S.scheduling.dispose(x);
        if(S.requests&&x&&S.requests.matches(x,'System.IDisposable'))return S.requests.dispose(x);
        if(x?.$type==='Jobs.TransformAccessArray')return S.transformJobs.array('Dispose',x,[]);
        if(x?.$type==='Rendering.CommandBuffer')return S.commands.dispose(x);
        if(S.actions?.disposable(x))return S.actions.release(x);
        if(x?.$gpuBuffer)return S.compute.storage.release(x);
        if(x?.$type==='Rendering.VolumeStack')return S.post.dispose(x);
        if(x?.$type==='Rendering.RTHandleSystem'||x?.$graphBuilder||x?.$feature)return S.features.dispose(x);
        if(x?.$event&&x.$type?.startsWith('UIElements.'))return S.toolkit.call('UIElements.EventBase','Dispose',x,[]);
        if(x?.$type==='UIElements.Painter2D'||x?.$type?.startsWith('UIElements.VisualElementReference')||
            x?.$type?.startsWith('UIElements.VisualElementAssetReferenceTable'))return S.toolkit.call(x.$type,'Dispose',x,[]);
        if(x?.$type==='UI.VertexHelper')return S.graphicMeshes.call('Dispose',x,[]);
        if(x?.$pairs)return S.tables.dispose(x);
        if(x?.$type==='Mesh+MeshDataArray')return S.meshData.dispose(x);
        if(S.bitStorage?.owns(x?.$type))return S.bitStorage.release(x);
        if(S.nativeText?.owns(x?.$type))return S.nativeText.call(x.$type,'Dispose',x,[]);
        if(S.unsafeContainers?.owns(x?.$type))return S.unsafeContainers.release(x);
        if(x?.$buffer)return S.buffers.dispose(x);
        if(x?.$pool)return S.collections.pool(x.$type,'Dispose',x,[]);
        if(x?.$tween&&S.reactive)return S.reactive.complete(x);
        const cursor=x?.$box?x.value:x;
        if(cursor?.$enumerator){
            if(cursor.finishOnDispose){cursor.index=cursor.values.length;delete cursor.current}
            return;
        }
        if(x?.$type==='BoundsInt+PositionEnumerator'||x?.$type==='RectInt+PositionEnumerator')return;
        throw Error('No compiled Dispose method for '+(x?.$type||'null'));
    };
    function matches(obj,type){
        if(obj==null)return false;
        if(type==='System.Object'||S.boxes?.matches(obj,type)||S.ar?.matches(obj,type)||
            S.spatial?.provider?.matches(obj,type)||S.xrSystems?.matches(obj,type))return true;
        if(typeof obj==='string')return type==='System.String'||type==='System.IComparable'||type==='System.IEnumerable';
        if(typeof obj==='boolean')return type==='System.Boolean'||type==='System.ValueType';
        if(typeof obj==='number')return type==='System.ValueType'||type===(Number.isInteger(obj)?'System.Int32':'System.Double');
        if(obj instanceof Error&&catches(obj,type))return true;
        if(S.addresses&&S.addresses.referenceMatches(obj,type))return true;
        if(S.panelData&&(obj.$member||obj.collection)&&S.panelData.collectionMatches(obj,type))return true;
        if(obj.$type==='WebCamTexture'&&type==='Texture')return true;
        if(obj.$type==='CustomRenderTexture'&&(type==='RenderTexture'||type==='Texture'))return true;
        if(type==='System.IDisposable'&&(obj.$type==='HumanPoseHandler'||S.tasks?.owns(obj)||S.scheduling?.owns(obj.$type)))return true;
        return type==='ResourceRequest'&&obj.$type==='AssetBundleRequest'||
            type==='AsyncOperation'&&(obj.$type==='ResourceRequest'||obj.$bundleRequest||obj.$instantiation)||
            type==='Profiling.Sampler'&&obj.$type==='Profiling.CustomSampler'||type==='AsyncInstantiateOperation'&&obj.$instantiation||S.requests?.matches(obj,type)||S.actions?.matches(obj,type)||obj.$guiScope&&(type==='GUI+Scope'||type==='System.IDisposable')||type==='System.IDisposable'&&(obj.$type==='PhysicsSceneLoadScope'||obj.$enumerator||obj.$pairs||obj.$buffer&&obj.owns||obj.$type==='Unity.Profiling.ProfilerMarker+AutoScope'||obj.$type==='Unity.Profiling.ProfilerRecorder'||obj.$type==='Rendering.CommandBuffer'||obj.$type==='Jobs.TransformAccessArray'||obj.$type==='Mesh+MeshDataArray')||obj.$type===type||hooks.$contracts?.[type]?.includes(obj.$type)||S.directors?.matches(obj,type)||hooks.$bases?.[obj.$type]?.includes(type)}
    function as(obj,type){return obj==null?null:matches(obj,type)||obj.$joint3D&&physics.joints3D.matches(obj,type)||obj.$joint&&physics.planar.joints.matches(obj,type)||obj.shape&&(obj.shape.d2?'Collider2D':'Collider')===type||obj.$node&&component(obj.$node,type)===obj?obj:null}
    function enumName(type,value){
        const raw=get(value),table=hooks.$enums?.[type];
        const key=raw?.$i64?S.i64.string(raw,!!hooks.$unsigned?.[type]):String(raw);
        if(table&&own(table,key))return table[key];
        if(table&&hooks.$flags?.[type]&&key!=='0'){
            // Match FlagsAttribute's largest-first reduction, including
            // composite names. Store the 64-bit masks in the build.
            let lo=raw?.$i64?raw.lo:raw>>>0,hi=raw?.$i64?raw.hi:Math.floor(raw/4294967296);
            const names=[];
            for(const [a,b,name] of hooks.$flags[type]){
                if((lo&a)===(a|0)&&(hi&b)===(b|0)){
                    lo^=a;hi^=b;names.push(name);
                    if(!lo&&!hi)return names.reverse().join(', ');
                }
            }
        }
        return key;
    }
    Object.assign(S,{exception,catchable,catches,enumName,step,run,method,matches,allocate,make,zero,truth,fromFloat:M.fromFloat,divide,checked32,initializeArray,get,set,ref,write,field,member,structField,own,array,at,element,put,as,val:copy,call:polyBindings(M,S)});
    if(doc.integerTime)S.integerTime=polyIntegerTime(S);
    if(doc.physicsCore2D)S.core2D=polyCore2D(M,S);
    if(doc.valueContracts)S.boxes=polyValueContracts(M,S);
    if(doc.comparisons)S.comparisons=polyComparisons(M,S);
    if(doc.host)S.host=polyEnvironment(M,S);
    if(doc.lodGroups)S.levels=polyLevels(M,S);
    if(doc.spans)S.spans=polySpans(M,S);
    if(doc.rectArrays)S.rectArrays=polyRectArrays(M,S);
    if(doc.ordering)S.ordering=polyOrdering(M,S);
    if(doc.gizmos)S.gizmos=polyGizmos(M,S);
    // PhysicsWorld draws can be the entire visual representation of a game.
    // Do not enable editor-only gizmo scripts or Debug.DrawLine for them.
    if(doc.physicsCore2D)S.physicsDrawing=S.gizmos||polyGizmos(M,S);
    if(doc.input||doc.xr?.devices||doc.inputManager?.xrControllers)S.controllers=polyControllerChannels(M,S);
    if(typeof polySpatial!=='undefined'&&doc.xr)S.spatial=polySpatial(M,S);
    if(S.spatial&&doc.xr.devices&&typeof polyXRDevices==='function')S.xrDevices=polyXRDevices(M,S);
    if(S.xrDevices&&doc.xr.integratedInput)S.xrSystems=polyXRSystems(M,S);
    if(typeof polyHandShapes!=='undefined'&&S.spatial&&doc.xr.limits)S.handShapes=polyHandShapes(M,S);
    if(typeof polyXRRig!=='undefined'&&S.spatial&&doc.xr.rig)S.rig=polyXRRig(M,S);
    if(typeof polyInteraction!=='undefined'&&S.spatial)S.interaction=polyInteraction(M,S);
    if(typeof polyLibraries!=='undefined'&&doc.libraries)S.libraries=polyLibraries(M,S);
    if(typeof polyGrid!=='undefined'&&doc.grid)S.grid=polyGrid(M,S);
    if(typeof polyTiles!=='undefined'&&doc.tiles)S.tiles=polyTiles(M,S);
    if(typeof polyIK!=='undefined'&&doc.ik)S.ik=polyIK(M,S);
    if(typeof polyStorage!=='undefined'&&doc.storage)S.storage=polyStorage(M,S);
    if(typeof polyPixels!=='undefined'&&doc.pixels)S.pixels=polyPixels(M,S);
    if(doc.imageAPI)S.images=polyImageConversion(M,S);
    if(doc.screenCapture)S.capture=polyScreenCapture(S);
    if(doc.atlasAPI)S.textureAtlas=polyTextureAtlas(M,S);
    if(doc.cubemaps)S.cubes=polyCubemaps(M,S);
    if(doc.probes)S.probes=polyReflectionProbes(M,S);
    if(typeof polyGraphs!=='undefined'&&doc.graphs)S.graphs=polyGraphs(M,S);
    if(typeof polyCinema!=='undefined'&&doc.cinema)S.cinema=polyCinema(M,S);
    if(typeof polyLights!=='undefined'&&doc.light2D)S.light2D=polyLights(M,S);
    if(typeof polySorting!=='undefined'&&doc.sorting)S.sorting=polySorting(M,S);
    if(typeof polyConstraints!=='undefined'&&doc.constraints)S.constraints=polyConstraints(M,S);
    if(typeof polyLocomotion!=='undefined'&&doc.locomotion)S.locomotion=polyLocomotion(M,S);
    if(typeof polyReactive!=='undefined'&&doc.reactive)S.reactive=polyReactive(M,S);
    if(typeof polyXRFeedback!=='undefined'&&doc.feedback)S.feedback=polyXRFeedback(M,S);
    if(typeof polyXRReaders!=='undefined'&&doc.readers)S.readers=polyXRReaders(M,S);
    if(typeof polyCharacters!=='undefined'&&doc.characters)S.characters=polyCharacters(M,S);
    if(typeof polyMovement!=='undefined'&&doc.movement)S.movement=polyMovement(M,S);
    if(typeof polyMorphs!=='undefined'&&doc.morphs)S.morphs=polyMorphs(M,S);
    if(typeof polyAffordances!=='undefined'&&doc.affordances)S.affordances=polyAffordances(M,S);
    if(typeof polyComfort!=='undefined'&&doc.comfort)S.comfort=polyComfort(M,S);
    if(typeof polyRenderTargets==='function'&&(doc.targets||doc.video||doc.hasDisplay||doc.animationCull||doc.particleCull))S.targets=polyRenderTargets(M,S);
    if(doc.post)S.post=polyPostProcessing(M,S);
    if(doc.features)S.features=polyRendererFeatures(M,S);
    if(typeof polyDrawCommands==='function'&&doc.commands)S.commands=polyDrawCommands(M,S);
    if(doc.immediateGL)S.gl=polyImmediate(M,S);
    if(doc.transfers)S.transfers=polyTransfers(M,S);
    if(doc.hashes)S.hashes=polyHashes(S);
    if(doc.compute)S.compute=polyCompute(M,S);
    if(doc.primitives)S.primitives=polyPrimitives(M,S);
    if(doc.pointers)S.pointers=polyPointers(S);
    if(doc.arenas)S.arenas=polyArenas(S);
    if(doc.bucketViews)S.bucketViews=polyBucketViews(M,S);
    if(doc.bitStorage)S.bitStorage=polyBitStorage(S);
    if(doc.collectionOps)S.collectionOps=polyCollectionOps(M,S);
    if(doc.nativeStreams)S.nativeStreams=polyNativeStreams(S);
    if(doc.unsafeContainers)S.unsafeContainers=polyUnsafeContainers(S);
    if(doc.nativeText)S.nativeText=polyNativeText(M,S);
    if(doc.types?.$shared)S.shared=polySharedStorage(S);
    if(doc.volumes)S.volumes=polyVolumes(S);
    if(doc.fileStreams)S.fileStreams=polyFileStreams(S);
    if(doc.compression)S.compression=polyCompression(S);
    if(doc.textConversion)S.textConversion=polyTextConversion(S);
    if(doc.managedResources)S.managedResources=polyManagedResources(S);
    if(doc.memoryViews)S.memoryViews=polyMemoryViews(S);
    if(doc.dataStreams)S.dataStreams=polyDataStreams(S);
    if(doc.plugins)S.plugins=polyPlugins(S);
    if(typeof polyVideo!=='undefined'&&doc.video)S.video=polyVideo(M,S);
    if(typeof polyLayout!=='undefined'&&doc.layout)S.layout=polyLayout(M,S);
    if(typeof polyParticleApi!=='undefined'&&doc.particleApi)S.particleApi=polyParticleApi(M,S);
    if(typeof polySlices!=='undefined'&&doc.slices)S.slices=polySlices(M,S);
    if(typeof polySpriteMasks!=='undefined'&&doc.spriteMasks)S.spriteMasks=polySpriteMasks(M,S);
    if(typeof polyTileCollision!=='undefined'&&doc.tileCollision)S.tileCollision=polyTileCollision(M,S);
    if(typeof polyShadows!=='undefined'&&doc.shadow2D)S.shadow2D=polyShadows(M,S);
    if(typeof polyTurbulence!=='undefined'&&doc.turbulence)S.turbulence=polyTurbulence(M,S);
    if(typeof polyComposites!=='undefined'&&doc.composites)S.composites=polyComposites(M,S);
    if(typeof polyShapes2D!=='undefined'&&doc.shapes2D)S.shapes2D=polyShapes2D(M,S);
    if(typeof polyProcedural!=='undefined'&&doc.mutableMeshes)S.meshes=polyProcedural(M,S);
    if(doc.meshData)S.meshData=polyMeshData(M,S);
    if(doc.worldText)S.worldText=polyWorldText(M,S);
    if(doc.textGenerator)S.legacyText=polyTextGenerator(M,S);
    if(doc.cooking)S.cooking=polyMeshCooking(M,S);
    if(doc.terrainData)S.terrain=polyTerrain(M,S);
    if(typeof polyIMGUI!=='undefined'&&doc.imgui)S.imgui=polyIMGUI(M,S);
    if(doc.avatars)S.muscles=polyMuscles(M,S);
    if(typeof polyAnimation!=='undefined'&&doc.animation)S.animation=polyAnimation(M,S);
    if(doc.clipPlayables)S.clipPlayer=polyClipPlayables(M,S);
    if(doc.propertyBindings)S.propertyBindings=polyPropertyBindings(M,S);
    if(doc.animationJobs)S.animationJobs=polyAnimationJobs(M,S);
    if(doc.fabric)S.fabric=polyCloth(M,S);
    if(doc.navMesh)S.nav=polyNavMesh(M,S);
    if(doc.playables)S.playables=polyPlayables(M,S);
    if(doc.directors)S.directors=polyDirectors(M,S);
    if(typeof polyCanvasSpace!=='undefined'&&doc.canvasApi)S.canvasSpace=polyCanvasSpace(M,S);
    if(doc.keyboard&&typeof polySoftInput==='function')S.softInput=polySoftInput(M,S);
    if(typeof polyUI!=='undefined'&&doc.ui)S.ui=polyUI(M,S);
    if(doc.panelData)S.panelData=polyPanelData(M,S);
    if(typeof polyToolkit!=='undefined'&&doc.toolkit)S.toolkit=polyToolkit(M,S);
    if(typeof polyPanelWorld==='function'&&(doc.toolkit||doc.xr?.toolkit!=null||doc.panelWorld))
        S.panelSpace=polyPanelWorld(M,S);
    if(typeof polyVisibility==='function'&&doc.hasDisplay)S.visibility=polyVisibility(M,S);
    if(doc.inputManager)S.legacy=polyLegacyInput(M,S);
    if(typeof polyScreenPad==='function'&&doc.panelInput)S.panel=polyScreenPad(M,S);
    if(doc.sensors)S.sensors=polySensors(M,S);
    if(typeof polyActions!=='undefined'&&doc.input)S.actions=polyActions(M,S);
    if((doc.scenePhysics||doc.queries2D)&&typeof polyScenePhysics==='function')S.scenePhysics=polyScenePhysics(S);
    if(doc.contactEvents)S.contactEvents=polyContactEvents(M,S);
    if(doc.immediatePhysics)S.immediatePhysics=polyImmediatePhysics(M,S);
    if(doc.physicsCommands)S.physicsCommands=polyPhysicsCommands(M,S);
    if(doc.scenes&&typeof polyScenes==='function'){
        S.scenes=polyScenes(M,S);
        // Reserve authored IDs for as-yet unloaded scenes.
        for(const raw of doc.nodes)serial=Math.max(serial,raw.id+1);
    }
    if(doc.skeletons&&!S.scenes)for(const raw of doc.nodes)serial=Math.max(serial,raw.id+1);
    const records=doc.assets||[];
    const mixers=(doc.mixers||[]).map(m=>({$asset:true,$type:'Audio.AudioMixer',name:m.name,defaults:m.values,
        values:Object.assign(Object.create(null),m.values)}));
    const assets=records.map(a=>Object.assign(Object.create(null),{$asset:true,$type:a.type,name:a.name}));
    if(doc.textAssets)S.files=polyResourceFiles(S);
    if(doc.addresses)S.addresses=polyAddressables(S);
    if(doc.customTextures){S.customTextures=polyCustomTextures(M,S);S.customTextures.load()}
    if(doc.webOrigins)S.requests=polyRequests(S);
    if(doc.bundles)S.bundles=polyBundles(M,S);
    if(doc.scheduling)S.scheduling=polyScheduling(S);
    if(doc.workQueue)S.workQueue=polyWorkQueue(S);
    if(doc.tasks)S.tasks=polyTasks(S);
    if(doc.awaitables)S.awaits=polyAwaitables(S);
    if(doc.localization)S.localization=polyLocalization(S);
    if(doc.ar)S.ar=polyARTracking(M,S);
    if(doc.mediaAccess)S.mediaAccess=polyMediaAccess(S);
    if(doc.readback)S.readbacks=polyReadback(M,S);
    if(doc.spawn)S.spawn=polySpawn(M,S);
    if(doc.voices?.generators)S.generators=polyGenerators(M,S,doc.voices);
    if(doc.voices)S.sounds=polySounds(M,S,mixers);
    S.assets=assets;
    // Every source-to-clone association exists before copying fields. This
    // includes references back to self or to the second component of a type.
    // Managed references are local to a serialized host. Allocate every
    // shell before resolving links, then deliver the callbacks once the
    // entire graph is ready. The weak tables never retain a destroyed prefab.
    const managedRefs=new WeakSet(),afterHost=new WeakMap();
    function assignFields(host,fields,remap){
        const records=fields?.$references;
        if(!records){
            for(const key of Object.keys(fields||{}))host[key]=decode(fields[key],remap,null,host[key]);
            return;
        }
        const refs=records.map(record=>{
            if(record.$localized||record.$localizedAsset){
                const entry=decode(record,remap);
                managedRefs.add(entry);
                return entry;
            }
            const entry=Object.assign(allocate(record.$type),{$type:record.$type});
            const schema=hooks.$data?.[entry.$type];
            managedRefs.add(entry);
            if(schema?.ctor!=null)run(schema.ctor,[entry]);
            return entry;
        });
        for(let i=0;i<records.length;i++){
            if(records[i].$localized||records[i].$localizedAsset)continue;
            for(const key of Object.keys(records[i]))
                if(key!=='$type')refs[i][key]=decode(records[i][key],remap,refs,refs[i][key]);
        }
        for(const key of Object.keys(fields))if(key!=='$references')host[key]=decode(fields[key],remap,refs,host[key]);
        afterHost.set(host,refs);
    }
    function afterFields(host){
        if(host.$track&&S.directors)S.directors.trackFields(host);
        const refs=afterHost.get(host);
        if(refs)afterHost.delete(host);
        // Measured on 6000.2.6f2 for scene reload and Instantiate.
        // Every link is assigned before either side observes the graph.
        if(refs)for(let i=refs.length-1;i>=0;i--){
            const item=refs[i],schema=hooks.$data?.[item.$type];
            if(schema?.$after!=null)run(schema.$after,[item]);
        }
        invoke(host,'$after');
    }
    if(hooks.$archives?.contracts)S.trackReferences=(host,entries)=>{
        for(const item of entries)managedRefs.add(item);
        afterHost.set(host,entries);
    };
    Object.assign(S,{assignFields,afterFields});
    // Unity fills inline [Serializable] classes in place when a field
    // initializer has already supplied the concrete instance. Other
    // components may be holding it before the first Awake. Managed
    // references instead belong to the host's own identity table.
    function inlineInstance(schema,type,prior){
        return !!schema&&prior?.$type===type&&!prior.$asset&&!prior.$node&&
            !prior.$struct&&!hooks.$structs?.[type]&&!managedRefs.has(prior);
    }
    // A serialized array reuses both storage and elements when its
    // initializer has the right size. Resizing replaces all the elements.
    // List<T> also retains its identity when its backing store changes.
    function inlineSequence(prior,count){
        if(!Array.isArray(prior))return new Array(count);
        if(prior.length===count)return prior;
        const list=S.boxes?.name(prior).startsWith('System.Collections.Generic.List`1')||S.collections?.isList(prior);
        if(!list){
            const resized=new Array(count);
            S.boxes?.inherit(prior,resized);
            if(integerArrays.has(prior))integerArrays.set(resized,integerArrays.get(prior));
            return resized;
        }
        const capacity=Math.max(prior.$capacity??prior.length,count);
        prior.length=0;
        prior.length=count;
        prior.$capacity=capacity;
        return prior;
    }
    function copyFields(source,destination,fields,remap,capturing=false){
        const visited=new Map();
        let graph=null;
        function value(item,depth,prior){
            if(!item||typeof item!=='object')return item;
            if(remap.has(item))return remap.get(item);
            if(item.$dead||item.$node?.dead)return null;
            if(item.$node||item.$asset)return item;
            if(visited.has(item))return visited.get(item);
            if(depth>64)throw exception('Serialized clone depth exceeded');
            const schema=item.$type&&hooks.$data?.[item.$type];
            if(item.$type&&!schema&&!item.$struct&&!item.signals)return item;
            if(Array.isArray(item)&&!schema){
                const list=inlineSequence(capturing?null:prior,item.length);visited.set(item,list);
                for(let i=0;i<item.length;i++)list[i]=value(item[i],depth+1,list[i]);
                if(S.rectArrays)S.rectArrays.inherit(item,list);
                if(integerArrays.has(item))integerArrays.set(list,integerArrays.get(item));
                return list;
            }
            if(item.$dictionaryPacket||!schema&&item.isSet===false&&item.map instanceof Map){
                // An async Instantiate snapshot retains pairs only. Never copy
                // a live Map or comparer closure into a cloned behaviour.
                const packet={$dictionaryPacket:[],keyType:item.keyType||item.$index?.type};
                visited.set(item,packet);
                const append=(k,v)=>packet.$dictionaryPacket.push([value(k,depth+1),value(v,depth+1)]);
                if(item.$dictionaryPacket)for(const [k,v] of item.$dictionaryPacket)append(k,v);
                else for(const entry of S.collections.items(item))append(entry.Key,entry.Value);
                if(capturing)return packet;
                const map=S.collections.restore(packet.$dictionaryPacket,packet.keyType,prior);
                visited.set(item,map);
                return map;
            }
            if(item.signals&&item.key==='Invoke'){
                const list=(item.signals.Invoke||[]).filter(e=>e.persistent).map(e=>({
                    ...e,receiver:value(e.receiver,depth+1),constant:value(e.constant,depth+1)
                }));
                return {$type:item.$type,signals:{Invoke:list},key:'Invoke'};
            }
            const reuse=!capturing&&!managedRefs.has(item)&&inlineInstance(schema,item.$type,prior);
            const result=reuse?prior:allocate(item.$type);visited.set(item,result);
            if(schema){
                if(!item.$captured&&schema.$before!=null)run(schema.$before,[item]);
                if(capturing)result.$captured=true;
                result.$type=item.$type;
                if(item.$struct)result.$struct=true;
                if(!capturing&&!reuse&&schema.ctor!=null)run(schema.ctor,[result]);
            }
            if(managedRefs.has(item)){
                managedRefs.add(result);
                if(!graph)graph=[];
                graph.push([item,result,schema]);
                return result;
            }
            for(const k of schema?.$fields||Object.keys(item))if(own(item,k))result[k]=value(item[k],depth+1,result[k]);
            if(!capturing&&schema?.$after!=null)run(schema.$after,[result]);
            return result;
        }
        for(const k of fields)if(own(source,k))destination[k]=value(source[k],0,destination[k]);
        if(graph){
            // value() appends newly discovered referenced objects to this queue.
            for(let i=0;i<graph.length;i++){
                const [item,result,schema]=graph[i];
                for(const k of schema?.$fields||Object.keys(item))if(own(item,k))result[k]=value(item[k],0,result[k]);
            }
            if(!capturing)afterHost.set(destination,graph.map(row=>row[1]));
        }
    }
    function createAsset(type,original,volume=false){
        if(original?.$dead)throw exception('Cannot clone destroyed asset');
        if(!volume&&!original&&hooks.$factory?.[type]?.kind!=='asset')throw exception('Unregistered ScriptableObject '+type);
        if(!volume&&original&&S.post?.assetType(type))return S.post.create(type,original);
        if(original&&type==='TextAsset')return S.files.clone(original);
        if(original&&type==='TerrainData')return S.terrain.clone(original);
        if(original)invoke(original,'$before');
        const clone=Object.assign(Object.create(null),{$asset:true,$type:type,$clone:true,name:original?original.name+'(Clone)':''});
        if(type==='Tilemaps.Tile')S.tiles.call(type,'.ctor',clone,[]);
        initializeFields(clone,hooks.$factory?.[type]);
        invoke(clone,'$init');
        if(original){
            const fields=hooks[type]?.$fields||Object.keys(original).filter(k=>!k.startsWith('$')&&k!=='name');
            copyFields(original,clone,fields,new Map([[original,clone]]));
            afterFields(clone);
        }
        if(S.resources)S.resources.register(clone);
        invoke(clone,'Awake');
        if(!clone.$dead)invoke(clone,'OnEnable');
        return clone;
    }
    function freeAsset(item,seconds=0){
        if(!item.$clone)throw exception('Only runtime copies of asset objects can be destroyed');
        if(item.$dead||item.$dying)return;
        if(seconds>0){delay(null,()=>freeAsset(item),seconds);return}
        item.$dying=true;
        if(item.$type==='TerrainData')S.terrain.dispose(item);
        if(item.$type==='InputSystem.InputActionAsset'&&S.actions)S.actions.dispose(item);
        invoke(item,'OnDisable');invoke(item,'OnDestroy');item.$dead=true;
    }
    function reloadAsset(i){
        const asset=assets[i],r=records[i];
        if(asset.$dying)return;
        asset.$dying=true;
        invoke(asset,'OnDisable');invoke(asset,'OnDestroy');
        asset.$dead=true;
        const fresh=assets[i]=Object.assign(Object.create(null),{$asset:true,$type:r.type,name:r.name});
        invoke(fresh,'$init');
        assignFields(fresh,r.fields);
        afterFields(fresh);invoke(fresh,'OnEnable');
    }
    Object.assign(S,{createAsset,copyAsset:item=>createAsset(item.$type,item),freeAsset,reloadAsset});
    function listeners(list,remap){
        return list.map(e=>{
            const entry={receiver:decode(e.target,remap),id:e.method,persistent:true,args:e.args,builtin:e.builtin,
                state:e.state??2,name:e.name??e.builtin?.[1],missing:!!e.missing};
            if(e.target&&!entry.receiver)entry.missing=true;
            if(own(e,'constant'))entry.constant=decode(e.constant,remap);
            return entry;
        });
    }
    S.listeners=listeners;
    function decode(value,remap,refs,prior) {
        if(value===null||typeof value!=='object')return value;
        // Nested assets in a loaded VisualTreeAsset (including the USS
        // on a managed element) already hold live object references.
        // A second decode must preserve the object, not index by true.
        if(value.$asset===true)return value;
        // A decoded USS token or object reference can hold the live
        // material itself. Keep identity, shader state and its subscriber
        // set across style changes and VisualTreeAsset clones.
        if(value.$type==='Material'&&value.users instanceof Set)return value;
        if(value.$infinite===1||value.$infinite===-1)return value.$infinite*Infinity;
        if(value.$local!==undefined){
            const item=refs?.[value.$local];
            if(!item)throw exception('Missing managed reference '+value.$local);
            return item;
        }
        if(value.$textAsset!==undefined)return S.files.files[value.$textAsset];
        if(value.$address!==undefined)return S.addresses.reference(value);
        if(value.$localizedAsset)return S.localization.reference(value.$localizedAsset);
        if(value.$localized)return S.localization.localized(value.$localized,v=>decode(v,remap,refs));
        if(value.$runtimeDefault)return zero(value.$runtimeDefault);
        if(value.$dimensions)return S.rectArrays.decode(value,remap);
        if(value.$navAsset!==undefined&&S.nav)return S.nav.asset(value.$navAsset);
        if(value.$movie!==undefined&&S.video)return S.video.clips.get(value.$movie);
        if(value.$uiClip!==undefined)return S.toolkit.clips.asset(value.$uiClip);
        if(value.$clip!==undefined&&S.clipPlayer)return S.clipPlayer.asset(value);
        if(value.$controller!==undefined&&S.clipPlayer)return S.clipPlayer.control(value);
        if(value.$avatar!==undefined)return S.muscles.avatars[value.$avatar];
        if(value.$avatarMask!==undefined&&S.clipPlayer)return S.clipPlayer.maskAsset(value);
        if(value.$mesh!==undefined)return S.meshes.load(value.$mesh);
        if(value.$terrainData!==undefined)return S.terrain.data(value.$terrainData);
        if(value.$terrainLayer!==undefined)return S.terrain.layer(value.$terrainLayer);
        if(value.$mixer!==undefined)return mixers[value.$mixer];
        if(value.$group!==undefined&&S.sounds)return S.sounds.groups[value.$group];
        if(value.$snapshot!==undefined)return mixers[value.$snapshot[0]].snapshots[value.$snapshot[1]];
        if(value.$font!==undefined)return S.typography.fonts[value.$font]||null;
        // Live clip references survive Instantiate. Only serialized asset
        // indices should resolve through the build's asset table.
        if((value.$downloaded||value.$runtime)&&value.$type==='AudioClip')return value;
        if(value.$graphAsset!==undefined)return S.graphs.asset(value.$graphAsset);
        if(value.$imageLibrary!==undefined)return S.ar.images.library(value.$imageLibrary);
        if(value.$asset!==undefined)return assets[value.$asset];
        if(value.$curve||value.$gradient)return S.curves.decode(value);
        if(value.$particle||value.$burst||value.$range!==undefined||value.$paint)return S.particleApi.decode(value);
        if(value.$event)return {$type:value.$type,signals:{Invoke:listeners(value.$event,remap)},key:'Invoke'};
        if(value.$action!==undefined)return S.actions.at(value.$action);
        if(value.$i64)return S.i64.make(value.$i64[0],value.$i64[1]);
        if(value.$collection==='Dictionary')return S.collections.restore(decode(value.items,remap,refs),value.keyType,prior);
        if(value.$collection)return S.collections.create(value.$collection,decode(value.items,remap,refs),true);
        if(value.$value==='Rendering.SphericalHarmonicsL2')return S.harmonics.empty(value.data);
        if(value.$value)return S.values.decode(value.$value,value.data);
        if(value.$v)return vec(value.$v);
        if(value.$c)return color(...value.$c);
        if(value.$id!==undefined){
            const node=map[remap&&remap[value.$id]||value.$id];
            if(node?.volumes&&value.kind==='Rendering.Volume'&&value.$ordinal!==undefined)
                return node.volumes[value.$ordinal]||null;
            if(node?.navParts&&value.$ordinal!==undefined&&S.nav.handles(value.kind))
                return node.navParts.filter(c=>c.$type===value.kind)[value.$ordinal]||null;
            if(value.$ordinal!==undefined&&node?.scripts){
                const repeated=(value.kind==='UI.Shadow'||value.kind==='UI.Outline'?node.ui?.effects||[]:node.scripts).filter(s=>s.$type===value.kind);
                if(repeated.length)return repeated[value.$ordinal]||null;
            }
            if(value.$filter!==undefined)return node?.audioFilters?.[value.$filter]||null;
            if(value.$source!==undefined)return node?.speakers?.[value.$source]||null;
            if(value.$player!==undefined)return node?.videoPlayers?.[value.$player]||null;
            if(value.$trigger!==undefined)return node?.triggers?.[value.$trigger]||null;
            if(value.$gesture!==undefined&&node&&node.gestures)return node.gestures[value.$gesture]||null;
            if(value.$joint3D!==undefined)return node?.joints3D?.[value.$joint3D]||null;
            if(value.$joint!==undefined)return node?.joints2D?.[value.$joint]||null;
            if(value.$shape!==undefined&&node&&node.shapes&&node.shapes[value.$shape])return node.shapes[value.$shape].component;
            return component(node,value.kind);
        }
        if(value.$physicsMaterial!==undefined)return materials3D[value.$physicsMaterial];
        if(value.$physicsMaterial2D!==undefined)return materials2D[value.$physicsMaterial2D];
        if(value.$compute)return S.compute.asset(value.$compute);
        if(value.$volume)return S.compute.images.asset(value.$volume);
        if(value.$shader)return S.visual.referenceShader(value.$shader);
        if(value.$material)return S.visual.asset(value.$material);
        if(value.$spriteAtlas!==undefined)return S.spriteAssets.atlas(value.$spriteAtlas);
        if(value.$sprite!==undefined)return S.visual.sprites[value.$sprite]||null;
        if(value.$texture)return S.visual.texture(value.$texture);
        if(value.$sound!==undefined)return S.sounds?S.sounds.clips[value.$sound]||null:value.$sound;
        if(Array.isArray(value)){
            const list=inlineSequence(prior,value.length);
            for(let i=0;i<value.length;i++)list[i]=decode(value[i],remap,refs,list[i]);
            return list;
        }
        const schema=value.$type&&hooks.$data?.[value.$type];
        const reuse=inlineInstance(schema,value.$type,prior);
        const result=reuse?prior:allocate(value.$type);
        if(!reuse&&schema?.ctor!=null){
            result.$type=value.$type;
            run(schema.ctor,[result]);
        }
        for(const k of Object.keys(value))result[k]=decode(value[k],remap,refs,result[k]);
        if(schema?.$after!=null)run(schema.$after,[result]);
        return result;
    }
    // Repeated rotation and nonuniform scale can shear the world basis.
    // Compose local transforms directly for points, vectors and matrices.
    let interpolating=false;
    function viewLocal(n){return interpolating?physics.local(n):n}
    function viewWorld(n){return world(n,0,interpolating)}
    function viewProject(n,p,inverse=false,vector=false){return project(n,p,inverse,vector,0,interpolating)}
    function viewMove(n,p){
        if(!interpolating)return move(n,p);
        n.p=map[n.parent]?viewProject(map[n.parent],p,true):copy(p);
    }
    // Unity evaluates world rotation from the child up. Reassociating
    // parent products can change the last bit at every joint and can flip
    // comparisons against Quaternion.identity in iterative solvers.
    const poses=new WeakMap(),forwardBasis=new WeakMap(),inverseBasis=new WeakMap();
    function unityMatrix(n,inverse=false,view=interpolating,logical=true){
        const key=world(n,0,view),cached=inverse?inverseBasis:forwardBasis;
        // A logical canvas has its own pixel coordinates. Its grid can
        // change with the viewport even when its XR transform is unchanged.
        const overlay=logical&&S.canvasRoot?.(n);
        if(!overlay&&cached.has(key))return cached.get(key);
        let value;
        for(let t=n;t;t=map[t.parent]){
            const local=overlay&&t===overlay?S.unityWorld(t):view?viewLocal(t):t;
            const m=M.localMatrix(local,inverse);
            value=!value?m:inverse?M.composeMatrix(value,m):M.composeMatrix(m,value);
            if(t===overlay)break;
        }
        if(!overlay)cached.set(key,value);
        return value;
    }
    function unityWorld(n,view=interpolating){
        const source=world(n,0,view),cached=poses.get(source);
        if(cached)return cached;
        const local=view?viewLocal(n):n;
        let rotation=M.single(local.q),position=M.single(local.p);
        for(let ancestor=map[n.parent];ancestor;ancestor=map[ancestor.parent]){
            const t=view?viewLocal(ancestor):ancestor;
            position=M.transformPoint(t,position,false,false,false);
            rotation=M.transformProduct(t.q,relativeRotation(t.s,rotation));
        }
        // Matrix composition is unnecessary for the common position and
        // rotation reads. Only materialize it for a consumer of world scale.
        let measured;
        const result={...source,q:rotation,p:position,get s(){
            return measured||(measured=M.transformScale(unityMatrix(n,false,view,false),rotation));
        }};
        poses.set(source,result);
        return result;
    }
    function physicsWorld(n){
        // world() checks local channels and the entire parent chain,
        // replacing worldCache on a pose change. Cache the converted
        // pose on that exact snapshot, independent of interpolation.
        world(n);
        const cache=n.worldCache;
        if(cache.physics)return cache.physics;
        const value=unityWorld(n,false);
        // Keep even a not-yet-read scale frozen until SyncTransforms.
        void value.s;
        if(cache.parent?.nonuniform)value.shear={m:unityMatrix(n,false,false,false),q:value.q};
        return cache.physics=value;
    }
    function unrotate(parent,rotation){
        if(!parent)return rotation;
        const t=viewLocal(parent),p=unrotate(map[parent.parent],rotation);
        return relativeRotation(t.s,M.transformProduct(inv(t.q),p));
    }
    // Snapshot watched local channels before the write so a round trip
    // to the old pose still invalidates hasChanged. Unwatched writes only
    // need the parent chain for the world-to-local conversion.
    function writePosition(n,p){
        if(n.watchTransform)viewWorld(n);
        S.unityMove(n,p);
    }
    function writeRotation(n,q){
        if(n.watchTransform)viewWorld(n);
        S.unityTurn(n,q);
    }
    function writePose(n,p,q){
        writePosition(n,p);
        S.unityTurn(n,q);
    }
    function viewTurn(n,q){
        n.q=M.localRotation(unrotate(map[n.parent],q));
        if(S.spatialRead)physics.moved(n);
    }
    function unityProject(n,p,inverse=false,vector=false,direction=false,depth=0){
        if(depth>128)throw Error('Scene hierarchy depth or cycle');
        const parent=map[n.parent];
        if(inverse&&parent)p=unityProject(parent,p,true,vector,direction,depth+1);
        const value=M.transformPoint(viewLocal(n),p,inverse,vector,direction,direction&&depth>0);
        return parent&&!inverse?unityProject(parent,value,false,vector,direction,depth+1):value;
    }
    function unityMove(n,p){
        n.p=map[n.parent]?unityProject(map[n.parent],p,true):M.single(p);
        if(S.spatialRead)physics.moved(n);
    }
    Object.assign(S,{viewLocal,viewWorld,viewProject,viewMove,viewTurn});
    // A hierarchy can shear or reflect the input. Apply every local TRS in
    // the original order, reusing one private result instead of allocating
    // temporary vectors and inverse quaternions at every level. The public
    // Transform methods keep their separate single-precision path.
    function project(n,p,inverse=false,vector=false,depth=0,view=false){
        const out={x:p.x,y:p.y,z:p.z};
        return projectInto(n,out,inverse,vector,depth,view);
    }
    function projectInto(n,out,inverse,vector,depth,view){
        if(depth>128)throw Error('Scene hierarchy depth or cycle');
        const parent=map[n.parent];
        if(view)n=viewLocal(n);
        if(inverse&&parent)projectInto(parent,out,true,vector,depth+1,view);
        const r=n.q,t=n.p,s=n.s;
        let bx=out.x,by=out.y,bz=out.z||0,x=r.x,y=r.y,z=r.z;
        if(inverse){
            if(!vector){
                bx-=t.x;by-=t.y;bz=(bz-(t.z||0))||0;
            }
            x=-x;y=-y;z=-z;
        }else{
            bx*=s.x;by*=s.y;bz=((s.z||0)*bz)||0;
        }
        const tx=2*(y*bz-z*by),ty=2*(z*bx-x*bz),tz=2*(x*by-y*bx);
        const rx=bx+r.w*tx+(y*tz-z*ty),ry=by+r.w*ty+(z*tx-x*tz),rz=bz+r.w*tz+(x*ty-y*tx);
        if(inverse){
            out.x=s.x?rx/s.x:0;out.y=s.y?ry/s.y:0;out.z=s.z?rz/s.z:0;
        }else{
            out.x=vector?rx:t.x+rx;out.y=vector?ry:t.y+ry;out.z=vector?rz:(t.z||0)+(rz||0);
            if(parent)return projectInto(parent,out,false,vector,depth+1,view);
        }
        return out;
    }
    S.project=project;
    // A reflection in an ancestor reverses rotations about the other axes.
    // Conjugating by the parent's scale signs is its own inverse.
    function relativeRotation(s,r){
        if(s.x>=0&&s.y>=0&&s.z>=0)return r;
        const x=s.x<0?-1:1,y=s.y<0?-1:1,z=s.z<0?-1:1;
        return q(r.x*y*z,r.y*x*z,r.z*x*y,r.w);
    }
    S.relativeRotation=relativeRotation;
    function world(n,level=0,view=false) {
        if(level>128)throw Error('Scene hierarchy depth or cycle');
        if(reading){
            if(view&&n.viewStamp===stamp)return n.viewCache.value;
            if(!view&&n.stamp===stamp)return n.worldCache.value;
        }
        // Animation tracks can write individual axes in place. Compare the
        // numbers as well as the parent snapshot so a late pose change or
        // a same-frame reparent can never reuse a stale world transform.
        const parent=map[n.parent],w=parent?world(parent,level+1,view):null;
        const local=view?viewLocal(n):n,p=local.p,q=local.q,s=local.s,c=view?n.viewCache:n.worldCache;
        if(reading){
            if(view)n.viewStamp=stamp;
            else n.stamp=stamp;
        }
        if(c&&c.parent===w&&c.px===p.x&&c.py===p.y&&c.pz===p.z&&
            c.qx===q.x&&c.qy===q.y&&c.qz===q.z&&c.qw===q.w&&
            c.sx===s.x&&c.sy===s.y&&c.sz===s.z)return c.value;
        const value=w?{p:w.nonuniform?project(parent,p,false,false,0,view):add(w.p,rotate(w.q,mul(w.s,p))),q:product(w.q,relativeRotation(w.s,q)),s:mul(w.s,s)}:
            {p:copy(p),q:copy(q),s:copy(s)};
        if(w?.nonuniform||s.x!==s.y||s.x!==s.z)value.nonuniform=true;
        n[view?'viewCache':'worldCache']={parent:w,px:p.x,py:p.y,pz:p.z,qx:q.x,qy:q.y,qz:q.z,qw:q.w,sx:s.x,sy:s.y,sz:s.z,value};
        return value;
    }
    // Scale writes are common in feedback, debug bars and selectors.
    // Keep layout invalidation on the compiled and generic binding paths.
    function setLocalScale(n,value){
        const s=n.s;
        if(s.x===value.x&&s.y===value.y&&s.z===value.z)return;
        if(n.watchTransform)world(n);
        n.s=v(value.x,value.y,value.z);
        if(n.ui&&S.layout)S.layout.mark(n);
    }
    function move(n,p){
        n.p=map[n.parent]?project(map[n.parent],p,true):copy(p);
        if(S.spatialRead)physics.moved(n);
    }
    function turn(n,q){
        const parent=map[n.parent],w=parent&&world(parent);
        n.q=qnorm(w?relativeRotation(w.s,product(inv(w.q),q)):q);
    }
    function active(n){
        if(!n)return true;
        if(n.treeVersion===tree)return n.on;
        let p=n,hops=0,on=true;
        while(p){
            if(p.treeVersion===tree){on=p.on;break}
            if(!p.active||p.prefab||p.dead){on=false;break}
            p=map[p.parent];if(++hops>128)throw Error('Scene cycle');
        }
        n.treeVersion=tree;n.on=on;
        return on;
    }
    // A child can be added, reparented or destroyed inside an activation
    // callback. Iterate snapshots so that callbacks cannot skip siblings.
    const children=new Map();
    function link(n){
        if(!n.parent)return;
        let bucket=children.get(n.parent);
        if(!bucket)children.set(n.parent,bucket=new Set());
        bucket.add(n);
    }
    function unlink(n){
        const bucket=children.get(n.parent);if(!bucket)return;
        bucket.delete(n);if(!bucket.size)children.delete(n.parent);
    }
    function childNodes(n){return Array.from(children.get(n.id)||[])}
    // Only for read-only traversals. Code that can call scripts or
    // change the hierarchy must take the childNodes snapshot instead.
    S.childrenForRead=n=>children.get(n.id);
    S.hierarchyRevision=()=>tree;
    // A hierarchy message reaches disabled and inactive scripts, including
    // those that will receive Awake only when the object later activates.
    const treeMessages=!!S.canvasUpdates||Object.values(hooks).some(t=>t&&(
        t.OnBeforeTransformParentChanged!=null||t.OnTransformParentChanged!=null||t.OnTransformChildrenChanged!=null));
    function changed(n,event='OnTransformChildrenChanged'){
        if(!treeMessages||!n||n.dead||n.dying)return;
        S.canvasUpdates?.inheritedParent(n,event);
        for(const s of n.scripts.slice())if(!s.$dead&&!s.$dying)invoke(s,event);
    }
    function branch(n){
        const list=[],stack=[n];
        while(stack.length){
            const current=stack.pop();
            list.push(current);
            const kids=childNodes(current);
            for(let i=kids.length-1;i>=0;i--)stack.push(kids[i]);
        }
        return list;
    }
    function reorder(n,index){
        const root=!n.parent;
        if(root&&doc.mathVersion>=67)return;
        const list=root?nodes.filter(p=>!p.parent&&!p.prefab&&!p.generated&&!p.dead):childNodes(map[n.parent]);
        const i=list.indexOf(n);
        if(i<0)return;
        index=M.clamp(index,0,list.length-1);
        if(index===i)return;
        list.splice(i,1);
        list.splice(index,0,n);
        S.ui?.masks?.mark();
        if(root){
            S.cameras.invalidate();
            let k=0;
            for(let j=0;j<nodes.length;j++){
                const p=nodes[j];
                if(!p.parent&&!p.prefab&&!p.generated&&!p.dead)nodes[j]=list[k++];
            }
        }else{
            children.set(n.parent,new Set(list));
            if(S.layout)S.layout.mark(n);
            changed(map[n.parent]);
        }
    }
    function find(path,root=null) {
        if(path==null){
            if(root)throw exception('Value cannot be null.','System.ArgumentNullException');
            return null;
        }
        if(!path)return root;
        if(root&&!path.includes('/')){
            if(path==='..')return map[root.parent]||null;
            const siblings=children.get(root.id);
            if(siblings)for(const child of siblings)if(!child.dead&&child.name===path)return child;
            return null;
        }
        // A leading slash starts a global search at active scene roots,
        // even on Transform.Find. A relative transform path may traverse an
        // inactive subtree. Keep alternate matches until the whole path fits.
        const rooted=path[0]==='/',local=!!root&&!rooted;
        if(rooted)path=path.slice(1);
        if(path.endsWith('/'))path=path.slice(0,-1);
        if(!path)return null;
        const parts=path.split('/');
        let branches=local?[root]:null;
        for(let i=0;i<parts.length;i++){
            const key=parts[i],last=i===parts.length-1;
            if(!key)return null;
            const found=[];
            if(!branches){
                for(const node of nodes)if(node.name===key&&(!rooted||!node.parent)&&active(node)){
                    if(last)return node;
                    found.push(node);
                }
            }else if(key==='..'){
                for(const node of branches){
                    const parent=map[node.parent];
                    if(!parent||parent.dead||found.includes(parent))continue;
                    if(last)return parent;
                    found.push(parent);
                }
            }else for(const parent of branches){
                const siblings=children.get(parent.id);
                if(!siblings)continue;
                for(const child of siblings)if(!child.dead&&child.name===key&&(local||active(child))){
                    if(last)return child;
                    found.push(child);
                }
            }
            if(!found.length)return null;
            branches=found;
        }
        return null;
    }
    // Native adapters, siblings of the same script, and collider shapes
    // occupy separate stores. A component can have several interface keys.
    // Return each reference once, in editor order, then runtime additions.
    function candidates(n,type,inventory=false){
        if(!inventory&&(!hooks.$queries||!own(hooks.$queries,type)))return null;
        const list=[];
        const add=c=>{
            // A derived Selectable and its adapter represent the same
            // component. ExecuteEvents must visit the managed receiver
            // once and let an override decide when to call the base.
            if(c&&c===n.control&&c.derived)c=c.derived;
            if(c&&!c.$dead&&(inventory||matches(c,type))&&!list.includes(c))list.push(c);
        };
        for(const key of Object.keys(n.components))if(key!=='GameObject')add(n.components[key]);
        if(n.navParts)for(const part of n.navParts)add(part);
        if(n.volumes)for(const c of n.volumes)add(c);
        if(n.speakers)for(const c of n.speakers)add(c);
        if(n.audioFilters)for(const c of n.audioFilters)add(c);
        if(n.videoPlayers)for(const c of n.videoPlayers)add(c);
        for(const script of n.scripts)add(script);
        for(const shape of n.shapes||[])add(shape.component);
        for(const joint of n.joints3D||[])add(joint);
        for(const joint of n.joints2D||[])add(joint);
        if(!list.length)return null;
        if(n.componentSlots){
            // Native adapters, scripts and repeated shapes occupy distinct
            // stores. All components attached after a snapshot come last.
            const rank=c=>n.componentSlots.get(c)??Infinity;
            return list.sort((a,b)=>rank(a)-rank(b));
        }
        if(list.length===1||!n.raw.componentOrder)return list;
        const ordered=[];
        for(const kind of n.raw.componentOrder){
            const i=list.findIndex(c=>c.$type===kind||kind==='RectTransform'&&c.$type==='Transform');
            if(i>=0)ordered.push(list.splice(i,1)[0]);
        }
        return ordered.concat(list);
    }
    S.candidates=candidates;
    // Preserve the current component sequence before an AddComponent can
    // change another store. Nested calls from Awake see their owner already
    // in place. Removed references are weak and recycled slots stay retired.
    S.indexComponents=n=>{
        const all=candidates(n,'Component')||[];
        if(!n.componentSlots){n.componentSlots=new WeakMap();n.nextSlot=0}
        for(const c of all)if(!n.componentSlots.has(c))n.componentSlots.set(c,n.nextSlot++);
        if(S.reserveIdentities)S.reserveIdentities(n);
    };
    // For a visibility check the existence of a concrete renderer is
    // sufficient. Avoid constructing and sorting interface query results
    // on every node for every camera. Preserve the normal lookup for
    // script implementations and for calls which need component order.
    const renderTypes=new Set(['Tilemaps.TilemapRenderer','MeshRenderer','SpriteRenderer','SpriteMask',
        'SkinnedMeshRenderer','LineRenderer','TrailRenderer','VFX.VFXRenderer','ParticleSystemRenderer','UIElements.PanelRenderer']);
    S.hasRenderer=n=>{
        const c=n.components[n.kind];
        if(c&&!c.$dead&&renderTypes.has(n.kind))return true;
        return !!component(n,'Renderer');
    };
    function component(n,type){
        if(!n||n.dead)return null;
        if(hooks.$queries){
            const list=candidates(n,type);
            if(list)return list[0];
        }
        if(n.scripts?.length&&own(hooks,type))return n.scripts.find(s=>matches(s,type))||n.components[type]||null;
        // A package compiled as ordinary managed code can implement the
        // same contracts as an exported built-in component. Keep looking
        // through managed instances if no native component is attached.
        if(n.cameraRig?.virtual&&(type==='Unity.Cinemachine.CinemachineVirtualCameraBase'||type==='Unity.Cinemachine.ICinemachineCamera'))return n.cameraRig.virtual;
        if(type==='U2D.IK.Solver2D')return n.ikSolver||null;
        if(type==='InputSystem.OnScreen.OnScreenControl')return n.onScreen?.[0]||null;
        if(n.ar&&S.ar){
            const item=n.ar.find(c=>S.ar.matches(c,type));if(item)return item;
        }
        if(type==='GridLayout')return n.grid||n.tilemap||null;
        if(type==='RectTransform'){
            if(!n.raw.rect&&!n.rect)return null;
            type='Transform';
        }
        if(type==='EventSystems.BaseRaycaster')return n.casters?.[0]||n.raycaster||n.scripts.find(c=>c.$caster&&!c.$dead)||null;
        if(type==='EventSystems.PhysicsRaycaster')return n.casters?.find(c=>c.eventMask!==undefined)||null;
        if(type==='UI.Shadow')return n.ui?.effects?.[0]||null;
        if(type==='UI.LayoutGroup')return n.layout?.group||null;
        if(type==='UI.HorizontalOrVerticalLayoutGroup')return n.layout?.group?.axis<2?n.layout.group:null;
        if(type==='Renderer'){
            if(!renderTypes.has(n.kind))return null;
            type=n.kind;
        }
        if(type==='UI.Selectable'||type==='UI.Button'&&n.control?.$type==='UI.Button')
            return n.components[n.control?.config.derived]||n.control||null;
        if(type==='UI.Graphic'||type==='UI.MaskableGraphic'){
            if(n.ui?.meshGraphic)return n.scripts.find(s=>matches(s,type))||null;
            if(n.ui?.customGraphic)return n.components[type==='UI.Graphic'?n.kind:type]||null;
            if(!['UI.Image','UI.RawImage','UI.Text'].includes(n.kind)&&!(n.ui&&n.label))return null;
            type=n.kind;
        }
        if(type==='CharacterController')return n.character||null;
        if(n.effectors2D&&type==='Effector2D')return n.effectors2D.find(c=>c.$type.endsWith('Effector2D'))||null;
        if(n.joints3D&&type?.endsWith('Joint'))return n.joints3D.find(j=>physics.joints3D.matches(j,type))||null;
        if(n.joints2D&&type?.endsWith('Joint2D'))return n.joints2D.find(j=>physics.planar.joints.matches(j,type))||null;
        if(n.shapes&&type&&type.includes('Collider')){
            const hit=n.shapes.find(c=>c.kind===type||(c.d2?'Collider2D':'Collider')===type);
            return hit?hit.component:null;
        }
        if(!type)return null;
        if(n.motion&&type==='XR.Interaction.Toolkit.Locomotion.LocomotionProvider')return n.motion.find(c=>c.locomotionState!==undefined)||null;
        if(type==='XR.Interaction.Toolkit.Locomotion.Teleportation.BaseTeleportationInteractable')return n.target?.config.teleport?n.target:null;
        if(type==='Animations.IConstraint')return n.constraints?.[0]||null;
        if(S.interaction&&S.interaction.component(n,type))return S.interaction.component(n,type);
        return n.components[type]||n.scripts?.find(s=>matches(s,type))||null;
    }
    // Apply one continuous force per active fixed step. Manual calls to
    // Physics.Simulate consume the same accumulators as Rigidbody.AddForce.
    const loadVectors=['force','relativeForce','torque','relativeTorque'];
    function addConstant(n,raw={}){
        if(!n.body||n.body.d2||n.articulation)return null;
        if(n.components.ConstantForce)return n.components.ConstantForce;
        const c=attach(n,'ConstantForce');
        c.$enabled=raw.enabled!==false;
        for(const k of loadVectors)c[k]=raw[k]?v(...raw[k]):v();
        (S.constants3D||(S.constants3D=new Set())).add(c);
        return c;
    }
    S.addConstant=addConstant;
    function fixedForces(){
        for(const c of S.constants3D){
            const n=c.$node;
            if(!c.$enabled||!n.body||n.body.kinematic||n.prefab||!active(n))continue;
            const rb=n.components.Rigidbody,rotation=world(n).q;
            const f=add(c.force,rotate(rotation,c.relativeForce));
            const t=add(c.torque,rotate(rotation,c.relativeTorque));
            if(f.x||f.y||f.z)S.call('Rigidbody','AddForce',rb,[f,0]);
            if(t.x||t.y||t.z)S.call('Rigidbody','AddTorque',rb,[t,0]);
        }
    }
    // Serialized arrays are immutable snapshots. Setters replace whole values,
    // so instantiated components can safely share the source until written.
    function lightSettings(a={}){
        return {type:'Point',range:10,enabled:true,intensity:1,angle:30,inner:21.802082061767578,
            mask:-1,temperature:6570,useTemperature:false,bounce:1,shadows:0,shadowStrength:1,
            shadowNearPlane:.2,shadowBias:.05,shadowNormalBias:.4,shadowResolution:-1,shadowCustomResolution:-1,
            lightUnit:1,luxAtDistance:1,enableSpotReflector:true,renderMode:0,renderingLayerMask:1,
            lightShadowCasterMode:0,forceVisible:false,useViewFrustumForShadowCasterCull:true,shapeRadius:.025,cookieSize2D:[.5,.5],
            useBoundingSphereOverride:false,useShadowMatrixOverride:false,
            ...a,color:a.color?color(...a.color):color()};
    }
    function addLight(n,a={}){
        if(n.light)return n.components.Light;
        const component=attach(n,'Light');
        n.light=lightSettings(a);
        component.$enabled=n.light.enabled;
        (S.lamps||(S.lamps=new Set())).add(n);
        return component;
    }
    S.resetLight=function(x){
        const n=x.$node;
        // Baking output describes the scene bake. Reset restores
        // authoring properties without erasing that assignment.
        n.light=lightSettings({bakingOutput:n.light.bakingOutput,enabled:x.$enabled});
        x.$enabled=n.light.enabled;
    };
    S.addLight=addLight;
    function attach(n,type) {
        const c=Object.create(null);c.$node=n;c.$type=type;c.$enabled=true;n.components[type]=c;return c;
    }
    S.attach=attach;
    function addShape(n,raw){
        physical.add(n);
        const list=n.shapes||(n.shapes=[]);
        const value=Object.assign({enabled:true,trigger:false,bounce:0},raw,{index:n.nextShape??list.length,
            center:vec(raw.center||[0,0,0]),size:vec(raw.size||[1,1,1])});
        if(value.material3D&&!value.material3D.$type)value.material3D=decode(value.material3D);
        if(value.material2D&&!value.material2D.$type)value.material2D=decode(value.material2D);
        value.kind=raw.kind||(raw.d2?(raw.sphere?'CircleCollider2D':raw.capsule!==undefined?'CapsuleCollider2D':'BoxCollider2D'):
            raw.sphere?'SphereCollider':raw.capsule!==undefined?'CapsuleCollider':'BoxCollider');
        const c=value.component=Object.create(null);
        c.$node=n;c.$type=value.kind;c.shape=value;c.$enabled=!!value.enabled;
        if(c.$type==='WheelCollider')physics.wheels.attach(value);
        if(c.$type==='CharacterController'){
            n.character=c;
            c.velocity=v();c.collisionFlags=0;c.fall=0;
            for(const [key,initial] of Object.entries({slopeLimit:45,stepOffset:.3,skinWidth:.08,minMoveDistance:0,
                enableOverlapRecovery:true,detectCollisions:true}))if(value[key]===undefined)value[key]=initial;
        }
        n.nextShape=value.index+1;
        list.push(value);
        if(value.cooked)value.cooked.users.add(value);
        if(value.kind==='TerrainCollider'&&S.terrain)S.terrain.collider(value);
        return c;
    }
    S.addShape=addShape;
    // Cloning and additive loads assemble whole subtrees before activation.
    // Applying the scaler at allocation would resize the parent while none
    // of its children exist, discarding their anchored offsets.
    // Private animation poses are transform data. They share the matrix
    // cache, visibility and skin uploader, but have no public child links,
    // execution order, component queries or scene ownership of their own.
    function createSkeleton(n,source){
        const joints=[null,n],paths=Object.create(null),labels=['',''];
        paths['']=n;
        for(const [parent,name,p,r,s] of source.joints){
            if(!joints[parent])throw Error('Invalid skeleton parent on '+n.name);
            const path=labels[parent]?labels[parent]+'/'+name:name;
            const id=serial++,node={id,name,parent:joints[parent].id,p:M.single(vec(p)),q:M.single(vec(r)),s:M.single(vec(s)),
                active:true,prefab:n.prefab,layer:n.layer,generated:true,scripts:[],components:Object.create(null),raw:{}};
            map[id]=node;
            labels.push(path);
            joints.push(node);
            if(!paths[path])paths[path]=node;
        }
        n.poseRig={joints,paths,sockets:[]};
    }
    function bindSkeleton(n,remap){
        const local=id=>remap?.[id]||id;
        if(n.poseRig){
            const rig=n.poseRig;
            for(const [slot,id] of n.raw.animator.skeleton.sockets){
                const pose=rig.joints[slot],socket=map[local(id)];
                if(!pose||!socket||socket.parent!==n.id)continue;
                // Unity exposes an optimized renderer at its skin root.
                // Its authored transform path still owns non-pose curves.
                const skin=socket.raw.skin;
                const source=skin?.skeleton&&local(skin.skeleton)===n.id&&rig.joints[skin.joint];
                rig.sockets.push({slot,pose:source||pose,socket});
                pose.socket=socket;
            }
        }
        const data=n.raw.skin;
        if(!data?.skeleton)return;
        const id=local(data.skeleton),joints=map[id]?.poseRig?.joints;
        if(!joints)throw Error('Missing animation rig on '+n.name);
        const slot=i=>{
            if(!joints[i])throw Error('Invalid skin binding on '+n.name);
            return joints[i].id;
        };
        n.skin={bones:data.bones.map(slot),root:data.joint?slot(data.joint):id,
            optimized:true,owner:id,publicRoot:local(data.root),originalRoot:data.joint?slot(data.joint):id};
    }
    // Mirror only the transformed sockets Unity actually exposes. A sword
    // under an exposed hand is still the same object with the same parent.
    function syncSockets(n){
        for(const {pose,socket} of n.poseRig.sockets){
            if(socket.dead||socket.parent!==n.id)continue;
            let matrix=M.localMatrix(pose),rotation=pose.q;
            for(let p=map[pose.parent];p&&p!==n;p=map[p.parent]){
                matrix=M.composeMatrix(M.localMatrix(p),matrix);
                rotation=product(p.q,rotation);
            }
            socket.p=matrix[3];
            socket.q=M.single(qnorm(rotation));
            socket.s=M.transformScale(matrix,socket.q);
        }
    }
    S.syncSockets=syncSockets;
    function freeSkeleton(n){
        const joints=n.poseRig.joints;
        for(let i=joints.length-1;i>1;i--){
            const joint=joints[i];
            joint.dead=true;
            visible.delete(joint);hidden.delete(joint);
            if(adapter.destroy)adapter.destroy(joint);
            delete map[joint.id];
        }
        n.poseRig=null;
    }
    function makeNode(raw,deferVisibility=false) {
        const id=raw.id!==undefined?raw.id:serial++;
        requireCapacity(1);
        if(id===0||map[id])throw Error('Invalid or duplicate object id '+id);
        serial=Math.max(serial,id+1);
        const n={id,instance:++instance,generated:!!raw.generated,parent:raw.parent||0,name:raw.name??'New Game Object',tag:raw.tag||'Untagged',layer:raw.layer||0,
            p:M.single(vec(raw.p||[0,0,0])),q:M.single(vec(raw.q||[0,0,0,1])),s:M.single(vec(raw.s||[1,1,1])),
            sortLayer:raw.sortLayer||0,sortPivot:!!raw.sortPivot,
            active:raw.active!==false,visible:raw.visible!==false,kind:raw.kind,rect:raw.rect,order:raw.order||0,
            prefab:!!raw.prefab,components:Object.create(null),scripts:[],raw,flipX:raw.flipX,flipY:raw.flipY};
        if(S.scenes){n.destination=S.scenes.destination();if(!n.parent)S.scenes.enter(n)}
        nodes.push(n);map[id]=n;link(n);tree++;
        if(raw.clip)clips.add(n);
        if(raw.animator)animated.add(n);
        if(raw.body)physical.add(n);
        attach(n,'GameObject');attach(n,'Transform');
        if(raw.sortingGroup)S.sorting.attach(n,raw.sortingGroup);
        if(raw.light2D)S.light2D.attach(n,raw.light2D);
        if(raw.shadow2D)S.shadow2D.attach(n,raw.shadow2D);
        if(raw.cameraRig)S.cinema.attach(n,raw);
        if(raw.lod)S.levels.attach(n,raw.lod);
        if(raw.constraints)S.constraints.attach(n,raw.constraints);
        if(raw.ikManager||raw.ikSolver)S.ik.attach(n,raw);
        if(raw.grid)S.grid.attach(n,raw.grid);
        if(raw.tiles)S.tiles.attach(n,raw.tiles);
        if(raw.camera){
            const camera=attach(n,'Camera');
            S.cameras.init(n,raw.projection);
            camera.$enabled=n.projection.enabled!==false;
        }
        if(raw.screenCanvas)screens.add(n);
        if(raw.skin)n.skin=raw.skin;
        if(raw.kind){
            if(raw.forceRenderingOff!==undefined)n.forceRenderingOff=raw.forceRenderingOff;
            if(raw.rendererPriority!==undefined)n.rendererPriority=raw.rendererPriority;
            if(raw.forceMeshLod!==undefined)n.forceMeshLod=raw.forceMeshLod;
            if(raw.meshLodSelectionBias!==undefined)n.meshLodSelectionBias=raw.meshLodSelectionBias;
            if(raw.motionVectorGenerationMode!==undefined)n.motionVectorGenerationMode=raw.motionVectorGenerationMode;
            if(raw.staticShadowCaster!==undefined)n.staticShadowCaster=raw.staticShadowCaster;
            if(raw.probeOverride!==undefined)n.probeOverride=raw.probeOverride;
        }
        if(raw.reflection)S.probes.attach(n,raw.reflection);
        if(raw.postVolumes&&S.post)for(const row of raw.postVolumes)S.post.attach(n,row);
        if(raw.cloth&&S.fabric)S.fabric.attach(n,raw.cloth);
        if(raw.parts)n.parts=raw.parts.map(p=>Object.assign({},p,{color:color(...p.color)}));
        S.visual.init(n,raw);
        if(raw.morph&&S.morphs)S.morphs.attach(n,raw.morph);
        if(raw.meshInfo)n.meshInfo={$type:'Mesh',...raw.meshInfo,names:[],frames:[]};
        if(S.libraries)S.libraries.attach(n,raw);
        if(raw.line)S.lines.load(n,raw.line);
        if(raw.label)n.label=Object.assign({},raw.label,{color:color(...raw.label.color)});
        if(raw.kind)attach(n,raw.kind);
        if(raw.runtimeSkin!==undefined&&S.meshes?.skins)S.meshes.skins.dynamic(n,raw.runtimeSkin,raw.runtimeWeights);
        else if(raw.skin&&raw.skinSource!=null)S.meshes?.skins?.applyBudget(n);
        if(raw.worldText)S.worldText.attach(n,raw.worldText);
        if(raw.terrain&&S.terrain)S.terrain.attach(n,raw.terrain);
        if(raw.filter){
            if(S.meshes)S.meshes.attach(n,raw);
            else attach(n,'MeshFilter');
        }
        if(raw.runtimeStream!==undefined||raw.vertexStream!=null)
            S.meshes.setStream(n,raw.runtimeStream!==undefined?raw.runtimeStream:S.meshes.load(raw.vertexStream));
        if(S.spriteMasks)S.spriteMasks.attach(n,raw);
        if(raw.particles)S.particles.attach(n,raw.particles);
        if(raw.graph)S.graphs.attach(n,raw.graph);
        if(raw.videoPlayers)for(const player of raw.videoPlayers)S.video.attach(n,player);
        else if(raw.video)S.video.attach(n,raw.video);
        if(raw.animator?.skeleton)createSkeleton(n,raw.animator.skeleton);
        if(raw.animator&&S.animation)S.animation.attach(n,raw.animator);
        if(raw.director||raw.signals)S.directors.attach(n,raw);
        if(raw.navSurface||raw.navLinks||raw.navAgent||raw.navObstacle||raw.navModifier)S.nav.attach(n,raw);
        if(raw.triggers)n.triggers=raw.triggers.map((raw,i)=>{
            const type='EventSystems.EventTrigger';
            const c=i?{$type:type,$node:n}:attach(n,type);
            c.$enabled=raw.enabled!==false;c.events=Object.create(null);
            return c;
        });
        if(raw.button!==undefined){attach(n,'UI.Button');n.button=raw.button}
        if(raw.skybox)S.harmonics.attach(n,raw.skybox);
        if(raw.light)addLight(n,raw.light);
        if(raw.field)S.particles.fields.attach(n,S.decode(raw.field));
        if(raw.listener&&S.sounds?.space)S.sounds.space.listener(n,raw.listener);
        if(raw.speakers)for(const rawSource of raw.speakers)S.sounds.attach(n,rawSource);
        if(raw.filters&&S.sounds?.filters)for(const rawFilter of raw.filters)S.sounds.filters.attach(n,rawFilter.kind,rawFilter);
        if(raw.sound){attach(n,'AudioSource');n.sound=Object.assign({playing:false,spatialBlend:0},raw.sound,{mixer:decode(raw.sound.mixer)})}
        if(raw.articulation)physics.articulations.attach(n,raw.articulation);
        if(raw.body){
            attach(n,raw.body.d2?'Rigidbody2D':'Rigidbody');
            n.body=Object.assign({velocity:v(),angular:v(),mass:1,drag:0,angularDrag:0,gravity:1,constraints:0},raw.body);
            // A serialized body without a native actor may carry Unity's
            // all-zero inactive snapshot. Neither solver count can be zero
            // on a live actor. Preserve explicit zero limits on live bodies.
            if(!n.body.d2&&n.body.iterations===0&&n.body.velocityIterations===0){
                for(const key of ['iterations','velocityIterations','depenetration','sleepThreshold','maxAngularVelocity','maxLinearVelocity'])
                    delete n.body[key];
                n.body.massDirty=true;
            }
            if(n.body.material2D&&!n.body.material2D.$type)n.body.material2D=decode(n.body.material2D);
            if(n.body.initialVelocity)n.body.velocity=v(...n.body.initialVelocity);
            if(n.body.initialAngular)n.body.angular=vec(n.body.initialAngular);
            if(n.body.inertiaRotation)n.body.inertiaRotation=vec(n.body.inertiaRotation);
            if(n.body.inertia&&!n.body.d2)n.body.inertia=vec(n.body.inertia);
            if(n.body.initialSpin)n.body.angular.z=n.body.initialSpin*M.rad;
            if(n.body.com)n.body.com=vec(n.body.com);
            if(n.body.interpolation)physics.track(n);
            if(raw.constant3D)addConstant(n,raw.constant3D);
            if(raw.joints3D)for(const joint of raw.joints3D)physics.joints3D.attach(n,joint);
            if(raw.joints2D&&physics.planar)for(const joint of raw.joints2D)physics.planar.joints.attach(n,joint);
        }
        if(raw.effectors2D)for(const entry of raw.effectors2D)physics.planar.fields.attach(n,entry);
        for(const data of raw.shapes||[])addShape(n,data);
        if(S.interaction)S.interaction.attach(n,raw);
        if(raw.vignette&&S.comfort)S.comfort.attach(n,raw.vignette);
        if(S.locomotion)S.locomotion.attach(n,raw);
        if(S.rig)S.rig.attach(n,raw);
        if(raw.ar&&S.ar)S.ar.attach(n,raw);
        if(S.actions)S.actions.attach(n,raw);
        if(S.ui)S.ui.attach(n,raw);
        if(raw.responses)S.affordances.attach(n,raw.responses);
        if(raw.panelConfiguration)S.panelSpace.attach(n,raw.panelConfiguration);
        if(raw.toolkitManager)S.panelSpace?.watch(n);
        if(raw.document)S.toolkit.attach(n,raw);
        if(raw.scripts)for(const record of raw.scripts)addBehaviour(n,record);
        if(raw.ownerFlags)n.components.GameObject.hideFlags=raw.ownerFlags;
        if(raw.partFlags){
            n.partFlags=true;
            const seen=Object.create(null);
            for(const c of candidates(n,'Component',true)||[]){
                const index=seen[c.$type]||0;
                seen[c.$type]=index+1;
                const value=raw.partFlags[c.$type]?.[index];
                if(value!=null)c.hideFlags=value;
            }
        }
        if(S.reserveIdentities)S.reserveIdentities(n);
        if(!loading&&!deferVisibility)indexVisibility(n,active(n));
        return n;
    }
    function addBehaviour(n,record){
        const type=record.type,first=n.components[type];
        const s=record.extension&&first||attach(n,type);
        if(first)n.components[type]=first;
        if(record.extension&&!n.components[record.extension])n.components[record.extension]=s;
        s.$record=record;
        s.$enabled=record.enabled!==false;
        s.$order=record.order||0;s.$serial=orderSerial++;
        s.$sequence=record.sequence||0x7fffffff;
        if(s.$order||record.sequence)ordered++;
        n.scripts.push(s);
        const table=hooks[type];
        if(table?.$provider)S.locomotion.register(s,table.$provider);
        if((table?.$casterType||table?.$trackedCaster)&&S.ui?.raycasters)S.ui.raycasters.register(s,table);
        if(table)for(const key of Object.keys(phases))if(table[key]!==undefined)addScript(phases[key],s);
        return s;
    }
    function initializeFields(obj,entry){
        if(!entry?.defaults)return;
        for(const key of Object.keys(entry.defaults)){
            if(!key.startsWith('$')&&!own(obj,key))obj[key]=entry.defaults[key];
        }
    }
    function createBehaviour(n,type){
        const entry=hooks.$factory?.[type];
        if(entry?.kind!=='script'||!n||n.dead||n.dying||n.prefab)throw exception('Cannot add '+type+' to this object');
        if(entry.one&&component(n,entry.one)||entry.control&&n.control)return null;
        for(const dep of entry.needs||[]){
            if(!component(n,dep))S.call('GameObject','AddComponent',n.components.GameObject,[],dep);
            if(!component(n,dep))throw exception('Missing required component '+dep);
        }
        if(n.scripts.length>=1024)throw exception('Component limit reached');
        const s=addBehaviour(n,{type,enabled:true,order:entry.order,fields:{},extension:entry.graphic});
        if(entry.graphic)S.canvasUpdates.prepare(s);
        if(entry.control){
            if(!n.ui)S.canvasUpdates.add(n,'RectTransform');
            S.ui.createControl(n,entry.control,type);
        }
        initializeFields(s,entry);
        invoke(s,'$init');
        activateScript(s,active(n));
        if(hooks[type]?.$layout)S.layout.mark(n);
        return s;
    }
    S.createBehaviour=createBehaviour;
    function hydrate(n,remap,transfer) {
        if(n.poseRig||n.raw.skin?.skeleton)bindSkeleton(n,remap);
        if(n.cloth)S.fabric.hydrate(n,remap);
        if(n.navParts)S.nav.hydrate(n,remap);
        if(n.lod)S.levels.hydrate(n,remap);
        if(n.joints3D)physics.joints3D.hydrate(n,remap);
        if(n.joints2D)physics.planar.joints.hydrate(n,remap);
        n.scripts.forEach(script=>{
            invoke(script,'$init');
            const fields=hooks[script.$type]?.$fields;
            if(transfer&&fields)copyFields(transfer.from.get(script),script,fields,transfer.to);
            else assignFields(script,script.$record.fields,remap);
            afterFields(script);
        });
        if(n.player&&S.actions?.players)S.actions.players.hydrate(n,remap);
        if(n.playerManager)S.actions.players.manager.hydrate(n,remap);
        if(n.cameraRig)S.cinema.hydrate(n,remap);
        if(n.universal)S.cameras.hydrate(n,remap);
        if(n.raw.postVolumes&&S.post)S.post.hydrate(n,remap);
        if(n.raw.imageLayer&&S.post?.classic)S.post.classic.layer(n,remap);
        if(n.fx&&!n.fx.graph){
            if(remap&&n.fx.cfg.customSpace)n.fx.cfg.customSpace=remap[n.fx.cfg.customSpace]||n.fx.cfg.customSpace;
            S.particles.contacts?.hydrate(n,remap);
            S.particles.fields?.hydrate(n,remap);
            S.particles.links?.hydrate(n,remap);
            S.particles.triggers?.hydrate(n,remap);
            S.particles.surfaces?.hydrate(n,remap);
        }
        if(n.constraints)S.constraints.hydrate(n,remap);
        if(n.ikManager||n.ikSolver)S.ik.hydrate(n,remap);
        if(n.tilemap)S.tiles.hydrate(n.tilemap,remap);
        if(n.shapes&&S.composites)S.composites.link(n,remap);
        if(n.video)S.video.hydrate(n,remap);
        if(n.animator)S.animation.prepare(n.animator,remap);
        if(n.director||n.signals)S.directors.hydrate(n,remap);
        if(S.interaction)S.interaction.hydrate(n,remap);
        if(n.vignette)S.comfort.hydrate(n,remap);
        if(S.locomotion)S.locomotion.hydrate(n,remap);
        if(n.responses)S.affordances.hydrate(n,remap);
        if(S.rig)S.rig.hydrate(n,remap);
        if(n.ar&&S.ar)S.ar.hydrate(n,remap);
        if(S.ui)S.ui.hydrate(n,remap);
        if(n.panelConfiguration)S.panelSpace.hydrate(n,remap);
        if(n.document)S.toolkit.hydrate(n);
        if(n.triggers)n.triggers.forEach((c,i)=>{
            const events=n.raw.triggers[i].events;
            for(const key in events)c.events[key]=listeners(events[key],remap);
        });
        n.click=(n.raw.click||[]).map(c=>({target:decode(c.target,remap),method:c.method}));
    }
    function cloneRecord(n){
        for(const source of n.scripts)if(hooks[source.$type]?.$before!=null)invoke(source,'$before');
        const raw=Object.assign({},n.raw,{prefab:false,name:n.name,tag:n.tag,layer:n.layer,active:n.active,p:ar(n.p),q:ar(n.q),s:ar(n.s)});
        for(const key of ['lightmapST','realLightmapST','lightmapIndex','realtimeLightmapIndex'])
            if(n[key]!==undefined)raw[key]=Array.isArray(n[key])?n[key].slice():n[key];
        if(n.fx?.graph)raw.graph=S.graphs.snapshot(n.fx);
        // A component may override its owner with zero. Keep each occurrence
        // separate and take the snapshot before an async instantiate yields.
        delete raw.partFlags;
        raw.ownerFlags=n.components.GameObject.hideFlags||0;
        if(n.partFlags){
            const seen=Object.create(null);
            for(const c of candidates(n,'Component',true)||[]){
                const index=seen[c.$type]||0;
                seen[c.$type]=index+1;
                if(c.hideFlags==null||c.hideFlags===raw.ownerFlags)continue;
                const flags=raw.partFlags||(raw.partFlags=Object.create(null));
                (flags[c.$type]||(flags[c.$type]=[]))[index]=c.hideFlags;
            }
        }
        if(n.terrain){
            if(n.renderFlags)raw.renderFlags=n.renderFlags.slice();
            raw.renderingLayerMask=n.renderingLayerMask;
        }
        if(n.componentSlots)raw.componentOrder=(candidates(n,'Component')||[]).map(c=>c.$type);
        if(n.raw.scripts||n.scripts.length)raw.scripts=n.scripts.map(s=>({...s.$record,enabled:s.$enabled,sequence:0}));
        if(n.parts){
            delete raw.block;delete raw.indexed;
            if(n.materialCount!==undefined)raw.materialCount=n.materialCount;
            if(n.emptySlots)raw.nullMaterials=Array.from(n.emptySlots);
            delete raw.staticBatch;
            if(n.block)raw.block=n.block;
            raw.parts=n.parts.map(({material,source,overrides,localBlock,...p},i)=>{
                if(localBlock)(raw.indexed||(raw.indexed=Object.create(null)))[p.slot??i]=localBlock;
                // Keep resolved materials, but reconstruct property blocks
                // on the clone from the original inputs, not its final tint.
                if(material)return {...p,...(source||{}),mesh:p.mesh,slot:p.slot,pass:p.pass,
                    color:Array.isArray(source?.color)?source.color:ar(p.color)};
                return Object.assign({},p,{color:ar(p.color)});
            });
        }
        if(n.animator){
            raw.animator={...n.animator.config,enabled:n.animator.$enabled,speed:n.animator.speed};
            raw.animator.keepOnHide=n.animator.keepOnHide;raw.animator.writeOnHide=n.animator.writeOnHide;
            if(n.animator.human)raw.animator.humanRig=n.animator.human.index;
            if(n.animator.motion)raw.animator.rootMotion=n.animator.rootMotion;
        }
        else if(raw.animator)delete raw.animator;
        // A clone itself can become the source of another instantiation.
        // Serialize current public IDs, not template IDs or private joint IDs.
        if(n.poseRig&&raw.animator)raw.animator.skeleton={
            ...n.raw.animator.skeleton,sockets:n.poseRig.sockets
                .filter(e=>!e.socket.dead&&e.socket.parent===n.id).map(e=>[e.slot,e.socket.id])};
        if(n.probeAnchor!==undefined)raw.probeAnchor=n.probeAnchor?.id||0;
        if(n.skin)raw.skin=n.skin.optimized?
            {...n.raw.skin,skeleton:n.skin.owner,root:n.skin.publicRoot}:n.skin;
        if(n.kind==='SkinnedMeshRenderer'){
            if(n.drawMesh){raw.runtimeSkin=n.drawMesh.mesh;raw.runtimeWeights=n.morph?.weights.slice()}
            if(n.updateOffscreen!==undefined)raw.updateOffscreen=n.updateOffscreen;
            for(const key of ["skinForce","skinMotion","skinTarget"])if(n[key]!==undefined)raw[key]=n[key];
            if(n.quality!==undefined)raw.skinQuality=n.quality;
        }
        if(n.cloth)raw.cloth=S.fabric.snapshot(n);
        if(n.ui)S.ui.snapshot(n,raw);
        if(n.worldText)S.worldText.snapshot(n,raw);
        else if(raw.worldText){delete raw.worldText;delete raw.label;raw.kind=n.kind}
        // Per-renderer shader user data belongs to a live renderer.
        // Object.Instantiate constructs new renderer state.
        // A renderer and a filter can be added independently. Components
        // installed by RequireComponent may be cloned while the source
        // is inactive, before user Awake adds the matching mesh filter.
        if(n.kind==='MeshRenderer'||n.kind==='SkinnedMeshRenderer'){
            raw.kind=n.kind;raw.visible=n.visible;
            delete raw.shaderUser;
        }
        if(n.renderFlags)raw.renderFlags=n.renderFlags.slice();
        if(n.forceRenderingOff!==undefined)raw.forceRenderingOff=n.forceRenderingOff;
        if(n.rendererPriority!==undefined)raw.rendererPriority=n.rendererPriority;
        if(n.forceMeshLod!==undefined)raw.forceMeshLod=n.forceMeshLod;
        if(n.meshLodSelectionBias!==undefined)raw.meshLodSelectionBias=n.meshLodSelectionBias;
        if(n.motionVectorGenerationMode!==undefined)raw.motionVectorGenerationMode=n.motionVectorGenerationMode;
        if(n.staticShadowCaster!==undefined)raw.staticShadowCaster=n.staticShadowCaster;
        if(n.probeOverride!==undefined)raw.probeOverride=n.probeOverride;
        if(n.renderingLayerMask!==undefined)raw.renderingLayerMask=n.renderingLayerMask;
        if(n.casters)raw.casters=S.ui.raycasters.snapshot(n);
        if(n.raycaster){
            raw.trackedRaycaster=n.raycaster.$enabled;
            const {ignoreReversedGraphics,checkFor2DOcclusion,checkFor3DOcclusion,blockingMask,raycastTriggerInteraction}=n.raycaster;
            raw.trackedSettings={ignoreReversedGraphics,checkFor2DOcclusion,checkFor3DOcclusion,blockingMask,raycastTriggerInteraction};
        }
        if(n.speakers)raw.speakers=S.sounds.snapshot(n);
        if(n.audioFilters)raw.filters=S.sounds.filters.snapshot(n);
        const receiver=n.components.AudioListener;
        if(receiver)raw.listener={enabled:receiver.$enabled};
        else delete raw.listener;
        if(n.video)raw.videoPlayers=n.videoPlayers.map(S.video.snapshot);
        else if(raw.videoPlayers)delete raw.videoPlayers;
        if(raw.video)delete raw.video;
        if(n.volumes)raw.postVolumes=S.post.snapshot(n);
        if(n.imageLayer)raw.imageLayer={enabled:n.imageLayer.$enabled,mask:n.imageLayer.mask,trigger:n.imageLayer.trigger};
        if(n.projection)S.cameras.snapshot(n,raw);
        if(n.reflection)raw.reflection=S.probes.snapshot(n);
        const skybox=n.components.Skybox;
        if(skybox)raw.skybox={enabled:skybox.$enabled,material:S.harmonics.material(skybox)};
        else delete raw.skybox;
        if(n.light){
            raw.light={...n.light,color:ar(n.light.color)};
            // Per-layer cull distances are runtime-only for Instantiate.
            delete raw.light.layerShadowCullDistances;
        }
        else delete raw.light;
        if(n.field||n.fx)S.particles?.fields?.snapshot(n,raw);
        const push=n.components.ConstantForce;
        if(push){
            const cfg=raw.constant3D={enabled:push.$enabled};
            for(const k of loadVectors)cfg[k]=ar(push[k]);
        }else delete raw.constant3D;
        if(S.libraries)S.libraries.clone(n,raw);
        if(n.tilemap)raw.tiles=S.tiles.snapshot(n.tilemap);
        if(n.grid)raw.grid=S.grid.serialize(n.grid);
        if(n.components.MeshFilter){
            raw.filter=true;raw.kind=n.kind;
            if(n.drawMesh)raw.runtimeMesh=n.drawMesh.mesh;
        }
        if(n.vertexStream||n.raw.vertexStream!=null)raw.runtimeStream=n.vertexStream||null;
        if(n.line)raw.line=S.lines.serialize(n);
        if(n.trail)S.trails.snapshot(n,raw.line);
        if(n.morph&&n.raw.morph)raw.morph={mesh:n.raw.morph.mesh,weights:n.morph.weights.slice()};
        if(n.spriteWeights)raw.spriteWeights=n.spriteWeights.slice();
        if(n.triggers)raw.triggers=n.triggers.map((c,i)=>({enabled:c.$enabled,events:n.raw.triggers[i].events}));
        if(n.slice)raw.slice=n.slice.slice();
        if(S.spriteMasks)S.spriteMasks.clone(n,raw);
        if(n.kind==='SpriteRenderer'){
            raw.kind=n.kind;raw.visible=n.visible;raw.order=n.order;raw.sortLayer=n.sortLayer;raw.sortPivot=n.sortPivot;
        }else if(raw.kind==='SpriteRenderer'){
            raw.kind=n.kind;
            for(const key of ['sprite','parts','spriteWeights','spriteRig','flipX','flipY','paint','slice','sortPivot','spriteMaskInteraction'])delete raw[key];
        }
        if(n.sprite!==undefined){
            raw.sprite=n.sprite?n.sprite.index:-1;raw.flipX=n.flipX;raw.flipY=n.flipY;
            if(n.spriteRig)raw.spriteRig=Object.assign({},n.spriteRig,{enabled:n.components['U2D.Animation.SpriteSkin'].$enabled});
        }
        delete raw.articulation;
        if(n.articulation){
            raw.articulation=physics.articulations.snapshot(n);
            delete raw.body;
        }else if(n.body&&!n.body.d2){
            // Clone the live settings, including bodies added from C#.
            // Unity instantiates a new actor without queued forces or a
            // connection to the original actor's centre-of-mass storage.
            const b=n.body,body={...b};
            for(const name of ['velocity','angular','forces','motionPosition','motionRotation','sleepChange','sleeping',
                'initialVelocity','initialAngular','sequence'])delete body[name];
            for(const name of ['com','inertia','inertiaRotation'])if(b[name])body[name]=ar(b[name]);
            raw.body=body;
        }else if(n.body){
            // A new Rigidbody2D starts at rest, with live serialized
            // properties. Its local mass centre and inertia come from
            // the new fixtures. Scene file ranks don't survive cloning.
            const body=raw.body={d2:true};
            for(const k of ['mass','autoMass','gravity','drag','angularDrag','bodyType','simulated','kinematic',
                'fullKinematic','continuous','constraints','interpolation','material2D','include','exclude','sleepMode'])
                if(n.body[k]!==undefined)body[k]=n.body[k];
        }else delete raw.body;
        if(n.terrain)raw.terrain=S.terrain.snapshot(n.terrain);
        if(n.lod)raw.lod=S.levels.snapshot(n.lod);
        else delete raw.lod;
        if(n.joints2D)raw.joints2D=physics.planar.joints.snapshot(n);
        if(n.joints3D)raw.joints3D=physics.joints3D.snapshot(n);
        if(n.effectors2D)raw.effectors2D=physics.planar.fields.snapshot(n);
        if(n.shapes)raw.shapes=n.shapes.filter(c=>!c.panelCollider).map(c=>Object.assign({},c,{center:ar(c.center),size:ar(c.size),component:null,sequence:0}));
        return raw;
    }
    // Unity async instantiation captures serialized input on submission.
    // Delay allocation, constructor callbacks, remapping and registration
    // until integration. No hidden scene objects exist while paused.
    function captureClone(original){
        const watermark=serial,empty=new Map();
        let count=0;
        function visit(n){
            count++;
            const record=cloneRecord(n);
            const packet={id:n.id,record,components:{...n.components},scripts:n.scripts.slice()};
            packet.fields=n.scripts.map(script=>{
                const fields=hooks[script.$type]?.$fields;
                const values=Object.create(null);
                if(fields)copyFields(script,values,fields,empty,true);
                return values;
            });
            if(n.parts)packet.parts=n.parts.map(p=>({material:p.material}));
            if(n.shapes)packet.shapes=n.shapes.map(c=>({component:c.component,panelCollider:c.panelCollider}));
            for(const k of ['joints3D','joints2D','triggers','effectors2D','speakers','videoPlayers','volumes'])
                if(n[k])packet[k]=n[k].slice();
            packet.children=childNodes(n).filter(child=>child.id<watermark&&!child.dead&&
                !child.tileInstance&&!child.raw.panelProxy&&!child.raw.xrAttach).map(visit);
            return packet;
        }
        const pose=preservedPose(original);
        return {tree:visit(original),pose,count};
    }
    function duplicate(original,args,configure,requested,packet=null) {
        if(!packet&&(!original||original.dead))throw Error('Instantiate requires an existing object');
        const remap=Object.create(null),created=[],transfer={to:new Map(),from:new Map()};
        // Only traverse the original subtree. Newly allocated ids start
        // at the watermark, including if we clone below our own child.
        const watermark=serial;
        // A synchronous clone is bounded by the current node count. An
        // asynchronous snapshot can outlive every object it captured.
        if(packet)requireCapacity(packet.count);
        else if(nodes.length*2>maxNodes){
            let count=0;
            function visit(n){
                count++;
                for(const child of childNodes(n))if(copyChild(child))visit(child);
            }
            visit(original);
            requireCapacity(count);
        }
        function copyChild(n){return n.id<watermark&&!n.dead&&!n.tileInstance&&!n.raw.panelProxy&&!n.raw.xrAttach}
        function clone(n,parent) {
            const raw={...(packet?n.record:cloneRecord(n)),id:serial++,parent};
            remap[n.id]=raw.id;
            const child=makeNode(raw,true);created.push(child);
            for(const key of Object.keys(n.components)){
                if(child.components[key])transfer.to.set(n.components[key],child.components[key]);
            }
            for(let i=0;i<n.scripts.length;i++){
                transfer.to.set(n.scripts[i],child.scripts[i]);
                transfer.from.set(child.scripts[i],packet?n.fields[i]:n.scripts[i]);
            }
            if(n.shapes){
                let i=0;
                for(const shape of n.shapes)if(!shape.panelCollider)transfer.to.set(shape.component,child.shapes[i++].component);
            }
            for(const kind of ['joints3D','joints2D','triggers','effectors2D','speakers','videoPlayers','volumes'])
                if(child[kind])n[kind].forEach((c,i)=>transfer.to.set(c,child[kind][i]));
            if(n.parts)S.visual.cloneParts(n,child);
            if(packet){for(const sub of n.children)clone(sub,child.id)}
            else for(const sub of childNodes(n))if(copyChild(sub))clone(sub,child.id);
            return child;
        }
        const placement=Array.isArray(args)?null:args;
        const parent=placement?placement.parent:args.find(x=>x&&x.$type==='Transform');
        const root=clone(packet?packet.tree:original,parent?parent.$node.id:0);
        if(parent&&doc.hierarchyCapacity)S.hierarchy.moving(null,parent.$node,created.length);
        root.name+=packet?' (Clone)':'(Clone)';
        if(placement?.scene?.loaded&&!parent)S.scenes.assign(root,placement.scene);
        for(const n of created){
            remapVisuals(n,remap);
            hydrate(n,remap,transfer);
        }
        // RectTransform.Instantiate without a parent preserves the anchored
        // position and sizeDelta. Using the physical XR world pose here
        // injects the metres of the display panel into a pixel hierarchy.
        const p=placement?placement.p:args[0]?.x!==undefined?args[0]:null;
        const r=placement?placement.r:p?args[1]:null;
        const keep=placement?placement.worldSpace:!!parent&&!p&&!!args[1];
        if(root.ui&&S.layout)S.layout.reparent(root,keep);
        if(keep&&packet){
            // Asynchronous copies retain the serialized local scale while
            // acquiring the original world position and rotation.
            if(!p)S.unityMove(root,packet.pose.p);
            if(!r)S.unityTurn(root,packet.pose.q);
        }else if(keep&&!p&&!r)restorePose(root,preservedPose(original));
        if(p){
            if(placement&&!keep)root.p=copy(p);
            else S.unityMove(root,p);
        }
        if(r){
            if(placement&&!keep)root.q=M.localRotation(r);
            else S.unityTurn(root,r);
        }
        if(configure)configure(root,remap);
        if(physics.joints3D)for(const n of created)if(n.joints3D)for(const c of n.joints3D)physics.joints3D.calibrate(c);
        activateGroup(created);
        if(parent&&!root.dead&&root.parent===parent.$node.id)changed(parent.$node);
        return requested?transfer.to.get(requested)||component(root,requested.$type):root;
    }
    function preservedPose(n){
        const w=S.unityWorld(n),p=map[n.parent];
        // Uniform ancestors commute with a child's rotation. Keep the
        // exact local factors in that case, including subpixel UI scales.
        const uniform=(!p||!viewWorld(p).nonuniform)&&!S.canvasRoot?.(n);
        return {p:w.p,q:w.q,s:uniform?viewWorld(n).s:w.s,uniform};
    }
    function restorePose(n,w){
        S.unityMove(n,w.p);S.unityTurn(n,w.q);
        const parent=map[n.parent];
        if(w.uniform&&(!parent||!viewWorld(parent).nonuniform)&&!S.canvasRoot?.(n)){
            n.s=parent?M.single(div(w.s,viewWorld(parent).s)):copy(w.s);
        }else{
            // A nonuniform parent scales each *rotated* child axis
            // differently. Determine its gain with a unit local scale.
            n.s=v(1,1,1);
            const basis=S.unityMatrix(n);
            n.s=M.single(div(w.s,M.transformScale(basis,S.unityWorld(n).q)));
        }
    }
    function detach(n,parent,keep) {
        for(let p=parent;p;p=map[p.parent])if(p===n)throw Error('Cannot parent an ancestor to a descendant');
        const next=parent?parent.id:0;
        if(n.parent===next||n.parentChanging||n.dying||parent?.dying)return;
        const old=map[n.parent],notify=treeMessages?branch(n):null;
        if(notify){
            n.parentChanging=true;
            try{for(const item of notify)changed(item,'OnBeforeTransformParentChanged')}
            finally{delete n.parentChanging}
            if(n.dead||parent?.dead)return;
            for(let p=parent;p;p=map[p.parent])if(p===n)return;
        }
        const w=keep&&preservedPose(n);
        const wasActive=active(n);
        if(doc.hierarchyCapacity)S.hierarchy.moving(n,parent);
        if(S.scenes){
            if(!parent)n.destination=S.scenes.of(n);
            S.scenes.enter(n);
        }
        if(S.layout)S.layout.mark(map[n.parent]);
        unlink(n);n.parent=next;link(n);tree++;
        if(n.watchTransform)for(let item=parent;item;item=map[item.parent])item.watchTransform=true;
        S.ui?.masks?.mark();
        if(S.layout)S.layout.reparent(n,keep);
        if(keep)restorePose(n,w);
        if(S.libraries&&!n.library)S.libraries.refresh(n);
        if(wasActive!==active(n))refreshTree(n);
        if(S.toolkit)S.toolkit.refreshDocuments(n,old||null);
        if(notify){
            for(const item of notify)changed(item,'OnTransformParentChanged');
            changed(old);changed(parent);
        }
    }
    function invoke(script,name,args=[],manualStart=false) {
        const method=own(hooks,script.$type)?hooks[script.$type][name]:undefined;
        if(!Number.isInteger(method)){
            if(script.$asset&&S.post?.custom)S.post.custom.on(script,name);
            return;
        }
        // Animation, collision and other callbacks can run outside Update.
        // Give a proven callback a private query window. A nested unknown
        // call still clears the snapshot through run()'s mutation barrier.
        const ownBatch=!S.spatialRead&&spatialReads?.has(method)&&spatialWork();
        if(ownBatch)S.spatialRead=true;
        // Preserve the actual polling component across nested callbacks.
        // A keyboard layout can be shared by one player or split across two.
        const priorReader=S.inputReader;
        if(S.panel)S.inputReader=script;
        let result;
        try{result=run(method,[script].concat(args))}
        catch(error){if(S.spatialRead)physics.endRead();reportCallback(error,name);return}
        finally{
            if(S.panel)S.inputReader=priorReader;
            if(ownBatch){S.spatialRead=false;physics.endRead()}
        }
        if(!manualStart&&name==='Start'&&isRoutine(result))coroutine(script,result);
        return result;
    }
    function hook(n,name,args,contactMessage=false) {
        if(n.element&&S.toolkit&&active(n))S.toolkit.pointer(n.element,name,args?.[0]);
        // The solver has already selected both receivers. A callback can
        // disable a GameObject or queue its destruction before its sibling
        // or the other object receives this same message.
        if(n.dead||(!n.scripts.length&&!n.triggers)||(!contactMessage&&!active(n)))return;
        if(n.triggers)for(const c of n.triggers)if(c.$enabled)signal(c,name,args);
        const contact=name.startsWith('OnTrigger')||name.startsWith('OnCollision');
        for(const s of n.scripts.slice()){
            if(s.$dead||s.$dying||(!contactMessage&&(s.$retiring||n.retiring)))continue;
            if(s.$running||contact&&s.$awake)invoke(s,name,args);
        }
    }
    function activateGroup(group){
        physics.prime(group);
        if(S.nav)S.nav.prepare(group);
        if(!ordered){for(const n of group)if(!n.dead)activate(n);return}
        const list=[];
        for(const n of group)if(!n.dead)activate(n,list);
        activateOrdered(list);
    }
    function activateOrdered(list){
        list.sort(byOrder);
        for(const s of list)if(!s.$node.dead)activateScript(s,active(s.$node));
    }
    function beginActivation(s,on){
        if(s.$dead||s.$dying||s.$retiring||s.$node.retiring||s.$node.dying)return -1;
        // UI action references take effect in the module's own OnEnable
        // slot, including scene loads split over multiple frames.
        if(s.$module){S.ui.navigation.modules.active(s.$node);return -1}
        if(s.$playerRole){S.actions.participant(s.$node,s.$playerRole);return -1}
        if(on&&!s.$awake){
            s.$awake=true;
            const c=s.$node.control;
            if(c?.derived===s&&hooks[s.$type]?.Awake==null)S.ui.awakeControl(c);
            return 1;
        }
        return 0;
    }
    function toggleScript(s,on){
        const should=on&&s.$enabled&&!s.$dead&&!s.$retiring&&!s.$node.retiring&&active(s.$node);
        if(should!==!!s.$running){
            s.$running=should;
            if(should){
                s.$activation=++activation;
                const table=hooks[s.$type];
                if(!s.$started&&table&&(Number.isInteger(table.Start)||Number.isInteger(table.Update)||
                    Number.isInteger(table.FixedUpdate)||Number.isInteger(table.LateUpdate)))awaitingStart.add(s);
            }else{
                awaitingStart.delete(s);
                S.panel?.forget(s);
            }
            const name=should?'OnEnable':'OnDisable',node=s.$node;
            if(node.ui?.customGraphic&&node.kind===s.$type&&hooks[s.$type]?.[name]==null)
                S.canvasUpdates?.dirty(s,name);
            return name;
        }
    }
    function activateScript(s,on){
        const state=beginActivation(s,on);
        if(state<0)return;
        if(state)invoke(s,'Awake');
        const name=toggleScript(s,on);
        if(name)invoke(s,name);
    }
    function* loadingMessage(s,name){
        const method=own(hooks,s.$type)?hooks[s.$type][name]:undefined;
        if(!Number.isInteger(method))return;
        try{yield* S.loadCall(method,[s])}
        catch(error){reportCallback(error,name)}
    }
    function* loadScript(s,on){
        const state=beginActivation(s,on);
        if(state<0)return;
        if(state)yield* loadingMessage(s,'Awake');
        const name=toggleScript(s,on);
        if(name)yield* loadingMessage(s,name);
    }
    function activate(n,defer,only=null) {
        const on=activateVisuals(n);
        if(n.fx)(n.fx.graph?S.graphs:S.particles).enable(n,on);
        return activateComponents(n,on,defer,only);
    }
    function activateVisuals(n){
        const on=active(n);
        indexVisibility(n,on);
        if(n.document)S.toolkit.notifyPanel(n.document);
        if(n.reflection)S.probes.activate(n,on);
        if(n.volumes)for(const c of n.volumes)S.post.activate(c,on);
        if(on&&n.tilemap&&!n.tilemap.populated)S.tiles.populate(n.tilemap);
        if(on&&n.tilemap?.cellEdits)S.tileCollision.flush(n.tilemap);
        return on;
    }
    function activateComponents(n,on,defer,only=null){
        // A passive preview owns geometry only. No script, XRI registry,
        // physics solver or playback lifecycle runs until a real host opens it.
        if(adapter.layoutOnly)return on;
        if(doc.viewHistory&&n.projection&&(!only||only===n.components.Camera))
            S.cameras.activate(n,!!(on&&n.components.Camera?.$enabled));
        if(on&&n.joints3D&&!only)
            for(const joint of n.joints3D)if(!joint.$dead)physics.joints3D.calibrate(joint,false,true);
        // A tracking-acquired callback can activate an entire rig after
        // the normal pose pass. Position the parent before enabling its
        // children so an interactor never stores a world pose as local.
        if(on&&n.poseDriver&&S.spatial)S.rig.drive(n.poseDriver);
        if(on&&n.pointer)S.interaction.awake(n.pointer);
        if(on&&n.reticleVisual)S.rig.awake(n.reticleVisual);
        if(on&&S.interaction&&(n.pointer||n.target||n.manager||n.interactionGroup||n.snapVolume))S.interaction.activate(n);
        if(n.animator)S.animation.active(n.animator,on);
        if(n.navParts)S.nav.activate(n,on);
        if(n.director)S.directors.active(n.director,on);
        if(n.video)for(const c of n.videoPlayers)S.video.enable(c,on&&c.$enabled);
        if(n.speakers)for(const c of n.speakers)S.sounds.enable(c,on);
        if(!on)for(const script of n.scripts)stopRoutines(script);
        if(!on&&n.shapes)physics.deactivate2D(n);
        if(!on&&n.body&&doc.physicsVersion>=67)physics.retireActor(n.body);
        if(!on&&S.interaction)S.interaction.deactivate(n);
        if(S.actions){
            if(n.uiModule&&defer&&S.ui?.navigation?.modules){
                const spec=n.raw.moduleInput;
                defer.push({$module:true,$node:n,$order:spec?.order||0,$sequence:spec?.sequence||0x7fffffff,$serial:orderSerial++});
            }
            // PlayerInput runs at its own script execution order. Earlier
            // Awake methods may add a device, and a later UI module may
            // acquire the very same actions after OnControlsChanged.
            if(defer&&(n.player||n.playerManager)){
                for(const key of ['player','playerManager'])if(n[key]){
                    const spec=n.raw[key];
                    defer.push({$playerRole:key,$node:n,$order:spec?.order??(key==='player'?-100:0),
                        $sequence:spec?.sequence||0x7fffffff,$serial:orderSerial++});
                }
            }
            S.actions.activate(n,!!defer);
        }
        // Toggling one component during Awake must not start unrelated
        // siblings before their turn in the hierarchy's activation queue.
        if(only){
            if(only.$record)activateScript(only,on);
        }else for(const s of n.scripts.slice()){
            if(defer)defer.push(s);
            else activateScript(s,on);
        }
        return on;
    }
    function refreshTree(root){
        // SetActive and a reparent that changes activeInHierarchy create
        // one activation wave. Both directions visit the children before
        // their parent. Scene load and Instantiate use separate queues.
        const enabling=active(root),queue=enabling&&ordered?[]:null;
        // Reactivating recreates the physics actors at their current
        // transforms. Publish the entire subtree before any OnEnable
        // handler queries a sibling. Leave other bodies unsynchronized.
        if(enabling&&S.physical.size){
            const bodies=[];
            function collect(n){
                if(n.dead||!n.active)return;
                if(S.physical.has(n))bodies.push(n);
                for(const child of childNodes(n))if(child.parent===n.id)collect(child);
            }
            collect(root);
            if(bodies.length)physics.prime(bodies);
        }
        function visit(n){
            if(n.dead)return;
            for(const child of childNodes(n))if(child.parent===n.id)visit(child);
            if(!n.dead)activate(n,queue);
        }
        visit(root);
        if(queue){
            // Keep the wave's stable traversal within each execution order.
            queue.sort((a,b)=>a.$order-b.$order);
            for(const s of queue)if(!s.$node.dead)activateScript(s,active(s.$node));
        }
    }
    function enable(n,on){
        if(n.active===!!on)return;
        rawActive(n,on);
        refreshTree(n);
    }
    function callNamed(s,target,arg){
        if(Array.isArray(target[0])){
            const concrete=(arg?.$box?S.boxes.name(arg):arg?.$type)||(typeof arg==='string'?'System.String':typeof arg==='number'?
                (Number.isInteger(arg)?'System.Int32':'System.Single'):null);
            target=(arg==null&&target.find(t=>t[1]===0))||
                target.find(t=>t[2]===concrete)||target.find(t=>t[1]===1&&arg!=null&&matches(arg,t[2]))||
                target.find(t=>t[2]==='System.Object')||target.find(t=>t[1]===0)||target[0];
        }
        const [id,count]=target;
        return run(id,count?[s,copy(S.boxes?S.boxes.argument(arg,target[2]):arg)]:[s]);
    }
    // Messages are resolved against compiler-emitted indices. Disabled
    // behaviours still receive messages on active GameObjects. Snapshot the
    // receivers because a callback can destroy itself or its entire subtree.
    function send(n,route,name,arg,required,channel='$send'){
        let found=false;
        function visit(node){
            if(!node||node.dead)return;
            if(active(node))for(const s of node.scripts.slice()){
                if(s.$dead||node.dead)continue;
                const table=hooks[s.$type]?.[channel];
                if(!table||!own(table,name))continue;
                found=true;callNamed(s,table[name],arg);
            }
            if(route==='SendMessageUpwards')visit(map[node.parent]);
            else if(route==='BroadcastMessage')for(const child of childNodes(node))visit(child);
        }
        visit(n);
        if(!found&&required)adapter.log?.(route+' '+name+' has no receiver on '+n.name);
    }
    const destruction=new Set();
    function disableScript(s){
        const n=s.$node;
        s.$enabled=false;
        if(n.target===s||n.pointer===s)S.interaction.deactivate(n,s);
        if(s.$running){s.$running=false;invoke(s,'OnDisable')}
        S.panel?.forget(s);
    }
    // Unity disables a Behaviour before its destruction queue drains.
    // Keep it discoverable until detach so another callback sees the
    // same object, and end voices before the mixer visits the source.
    function quiet(c){
        c.$enabled=false;
        if(c.sound)S.sounds.enable(c,false);
        if(c.$type==='Light')c.$node.light.enabled=false;
    }
    function disableTree(n){
        n.retiring=true;
        for(const child of childNodes(n))if(child.parent===n.id)disableTree(child);
        for(const s of n.scripts.slice())disableScript(s);
        // Unity disables Collider2D immediately, even though the object
        // remains addressable and active until the destruction queue drains.
        if(n.components.ConstantForce)quiet(n.components.ConstantForce);
        if(n.light)quiet(n.components.Light);
        if(n.speakers)for(const source of n.speakers)quiet(source);
        if(n.audioFilters)for(const effect of n.audioFilters)quiet(effect);
        if(n.components.AudioListener)quiet(n.components.AudioListener);
        if(n.joints2D)for(const joint of n.joints2D)joint.$enabled=false;
        if(n.effectors2D)for(const field of n.effectors2D)field.$enabled=false;
        if(n.shapes)for(const c of n.shapes.slice())if(c.d2)physics.disableShape(c);
    }
    function releaseScript(s,detach){
        if(s.$dead||s.$dying)return;
        s.$dying=true;
        disableScript(s);
        if(detach&&(s.$node.target===s||s.$node.pointer===s||s.$node.manager===s||s.$node.targetFilter===s))S.interaction.detach(s);
        if(S.scheduling)S.scheduling.release(s);
        if(s.$awake)invoke(s,'OnDestroy');
        if(s.$provider)S.locomotion.providers.delete(s);
        if(s.$caster)S.ui?.raycasters?.unregister(s);
        s.$dead=true;
        stopTasks(s);stopRoutines(s);
        if(s.$order||s.$record.sequence)ordered--;
        awaitingStart.delete(s);
        for(const set of Object.values(phases))if(set.delete(s))set.sorted=null;
        if(detach){
            const node=s.$node,i=node.scripts.indexOf(s);
            if(i>=0)node.scripts.splice(i,1);
            for(const key of Object.keys(node.components))if(node.components[key]===s){
                delete node.components[key];
                const next=node.scripts.find(other=>matches(other,key));
                if(next)node.components[key]=next;
            }
        }
    }
    function destroyObject(item,now=false){
        const n=item?.$node;
        if(!item||item.$dead||item.$dying||n?.dead||n?.dying)return;
        if(n?.prefab||item.$asset&&!item.$clone)throw exception('Cannot destroy a bundled template or asset');
        const script=!!item.$record,animator=(item.$type==='Animator'||item.$type==='Animation')&&item===n?.animator;
        const speaker=n?.speakers?.includes(item),volume=n?.volumes?.includes(item);
        const audioControl=item?.$filter||item?.$type==='AudioListener'&&n?.components.AudioListener===item;
        const fabric=!!n?.cloth&&item===n.cloth;
        const physicalPart=!script&&n&&(item.$effector||item.$joint3D||item.$joint||item.shape||
            item.$type==='ArticulationBody'||item.$type==='Rigidbody'||item.$type==='Rigidbody2D');
        const interaction=!script&&n&&S.interaction&&(n.reticleVisual===item||n.manager===item||
            n.pointer===item||n.target===item||n.targetFilter===item||n.snapVolume===item||n.interactionGroup===item);
        const constant=item===n?.components.ConstantForce;
        const field=!!n?.field&&item===n.components.ParticleSystemForceField;
        const lamp=!!n?.light&&item===n.components.Light;
        const backdrop=item.$type==='Skybox'&&item===n?.components.Skybox;
        const worldLabel=!!n?.worldText&&item===n.components.TextMesh;
        const navigation=n?.navParts?.includes(item),levels=item===n?.lod;
        const arComponent=n?.ar?.includes(item),player=n?.videoPlayers?.includes(item);
        const sprite=n&&item.$type==='SpriteRenderer'&&n.components.SpriteRenderer===item;
        const layout=item.$type==='Grid'&&item===n?.grid;
        const panelDocument=n&&item===n.document;
        if(!panelDocument&&!backdrop&&!layout&&!sprite&&!physicalPart&&!interaction&&!player&&!arComponent&&!item.$asset&&!script&&!speaker&&!audioControl&&!lamp&&!field&&!constant&&!volume&&!animator&&!navigation&&!levels&&!fabric&&!worldLabel&&item.$type!=='GameObject')
            throw exception('Cannot remove '+item.$type+' independently');
        if(!now){
            if(destruction.has(item))return;
            destruction.add(item);
            if(interaction){item.$retiring=true;S.interaction.deactivate(n,item)}
            else if(script){item.$retiring=true;disableScript(item)}
            else if(physicalPart&&item.shape?.d2)physics.disableShape(item.shape);
            else if((physicalPart&&(item.$effector||item.$joint))||speaker||audioControl||lamp||backdrop||field||constant)quiet(item);
            else if(n&&item.$type==='GameObject')disableTree(n);
            return;
        }
        destruction.delete(item);
        if(panelDocument)return S.toolkit.destroyDocument(item);
        if(layout)return S.grid.detach(item);
        if(physicalPart){
            if(item.$joint3D)return physics.joints3D.remove(item);
            if(item.$joint)return physics.planar.joints.remove(item);
            if(item.$effector)return physics.planar.fields.remove(item);
            return physics.destroy(item);
        }
        if(interaction){
            item.$dying=true;
            S.interaction.detach(item);
            for(const key of Object.keys(n.components))if(n.components[key]===item)delete n.components[key];
            item.$dead=true;
            return;
        }
        if(sprite){
            if(S.spriteMasks)S.spriteMasks.dispose(n);
            S.visual.release(n);
            item.$dead=true;delete n.components.SpriteRenderer;
            n.kind=undefined;n.parts=n.paint=n.paintParts=n.block=n.sprite=n.skin=n.slice=n.spriteWeights=undefined;
            n.materialCount=n.emptySlots=n.spriteRig=n.bounds=n.maskInteraction=undefined;
            return;
        }
        if(player){S.video.dispose(item);return}
        if(arComponent){S.ar.dispose(n,item);return}
        if(fabric){S.fabric.detach(n);return}
        if(backdrop){
            item.$dead=true;delete n.components.Skybox;return;
        }
        if(worldLabel){S.worldText.detach(n);return}
        if(volume){S.post.detach(item);return}
        if(constant){
            S.constants3D.delete(item);delete n.components.ConstantForce;
            item.$dead=true;
            return;
        }
        if(field){S.particles.fields.remove(item);return}
        if(lamp){
            S.lamps.delete(n);
            delete n.light;delete n.components.Light;
            item.$dead=true;
            return;
        }
        if(speaker){S.sounds.detach(item);return}
        if(audioControl){
            if(item.$filter)S.sounds.filters.detach(item);else S.sounds.space.remove(item);
            return;
        }
        if(levels){S.levels.detach(item);return}
        if(navigation){S.nav.detach(item);return}
        if(animator){S.animation.detach(item);return}
        if(item.$asset)freeAsset(item);
        else if(script)releaseScript(item,true);
        else dispose(n);
    }
    function flushDestroyed(){
        for(const item of destruction)destroyObject(item,true);
        destruction.clear();
    }
    Object.assign(S,{destroyObject,send});
    function dispose(n,seconds=0) {
        if(!n||n.dead||n.dying)return;
        if(seconds>0){delay(null,()=>dispose(n),seconds);return}
        // Destroy requests disable scripts immediately. The object stays
        // active until the end-of-frame boundary. Unity invokes OnDestroy
        // in parent-first order while every transform still has its links.
        if(doc.hierarchyCapacity&&n.parent)S.hierarchy.moving(n,null);
        const family=branch(n);
        for(const item of family)item.dying=true;
        rawActive(n,false);
        if(!n.retiring)disableTree(n);
        for(const item of family)for(const script of item.scripts.slice())releaseScript(script,false);
        for(let i=family.length-1;i>=0;i--)removeNode(family[i]);
    }
    function removeNode(n){
        if(S.interaction)S.interaction.dispose(n);
        if(n.vignette)S.comfort.dispose(n);
        if(S.locomotion)S.locomotion.dispose(n);
        if(n.responses)S.affordances.dispose(n);
        if(n.video)for(const c of n.videoPlayers.slice())S.video.dispose(c);
        if(S.rig)S.rig.dispose(n);
        if(S.ar)S.ar.dispose(n);
        if(n.animator){
            S.animation.listeners?.release(n.animator);
            if(n.animator.implicit)S.playables.unbindController(n.animator.implicit);
            n.animator.asset?.bound?.delete(n.animator);
        }
        if(n.lod)S.levels.detach(n.lod);
        if(n.cloth)S.fabric.remove(n);
        if(n.navParts)S.nav.dispose(n);
        if(n.director)S.directors.dispose(n.director);
        if(n.reflection)S.probes.release(n);
        if(n.components.ConstantForce)S.constants3D?.delete(n.components.ConstantForce);
        if(n.field)S.particles.fields.remove(n.components.ParticleSystemForceField);
        if(n.light)S.lamps?.delete(n);
        if(n.light2D)S.light2D.release(n);
        if(n.shadow2D)S.shadow2D.release(n);
        if(n.cameraRig)S.cinema.release(n);
        if(S.post&&(n.universal||n.volumes))S.post.release(n);
        if(n.constraints)S.constraints.release(n);
        if(n.ikManager)S.ik.release(n.ikManager);
        if(n.shapes&&S.composites)S.composites.detach(n);
        if(n.tilemap)S.tiles.release(n.tilemap);
        if(n.fx)(n.fx.graph?S.graphs:S.particles).release(n);
        if(n.panelConfiguration||n.raw.toolkitManager||n.document)S.panelSpace?.release(n);
        if(n.document)S.toolkit.release(n);
        screens.delete(n);
        if(S.layout&&n.ui)S.layout.mark(map[n.parent]);
        if(n.speakers)for(const c of n.speakers)S.sounds.stop(c);
        if(n.audioFilters)S.sounds.filters.dispose(n);
        if(n.components.AudioListener&&S.sounds?.space)S.sounds.space.remove(n.components.AudioListener);
        if(S.ui)S.ui.dispose(n);
        if(S.spriteMasks)S.spriteMasks.dispose(n);
        if(n.joints3D)for(const c of n.joints3D)physics.joints3D.remove(c);
        if(n.effectors2D)for(const c of n.effectors2D)physics.planar.fields.remove(c);
        if(n.terrain)S.terrain.release(n.terrain);
        if(n.shapes&&S.cooking)for(const shape of n.shapes){
            if(shape.data?.$type==='TerrainData')S.terrain.release(shape);
            S.cooking.release(shape);
        }
        if(n.worldText)S.worldText.release(n);
        if(n.trail)S.trails.release(n);
        if(n.sourceMesh)n.sourceMesh.skinReaders?.delete(n);
        if(n.drawMesh||n.vertexStream)S.meshes.release(n);
        S.visual.release(n);
        if(n.projection)S.cameras.invalidate();
        n.dead=true;unlink(n);children.delete(n.id);tree++;removed=true;
        changed(map[n.parent]);
        if(S.transformJobs)S.transformJobs.forget(n);
        if(S.actions)S.actions.activate(n);
        if(input.target===n.id)input.target=0;
        if(S.spatial)for(const slot of S.spatial.slots){
            if(slot.Target?.$node===n)slot.Target=null;
            if(slot.Captured?.$node===n)slot.Captured=null;
        }
        visible.delete(n);hidden.delete(n);
        if(n.poseRig)freeSkeleton(n);
        if(physical.delete(n))physics.clearQueries();
        physics.smooth.delete(n);clips.delete(n);animated.delete(n);
        if(adapter.destroy)adapter.destroy(n);
        delete map[n.id];
    }
    function delay(owner,fn,seconds,label='') {
        const task={owner,fn,at:time.time+seconds,label};tasks.push(task);return task;
    }
    function stopTasks(owner,label){
        for(const task of tasks)if(task.owner===owner&&(label===undefined||label===task.label))task.canceled=true;
        tasks=tasks.filter(t=>!t.canceled);
    }
    function schedule(owner,label,seconds,repeat=0){
        if(repeat<0)throw S.exception('Invalid repeat time');
        const task=delay(owner,()=>invoke(owner,label),seconds,label);task.repeat=repeat;
        task.invoke=true;task.yielded=++yieldSerial;
        // The timer queue measures a new delay from the current fixed
        // clock, including in a render frame with no FixedUpdate.
        task.at=time.fixedTime+seconds;
    }
    // A handle can have one waiting caller. A stopped child does not
    // complete the yield in its caller. Conversely, stopping the caller
    // leaves a separately started child running. Drop suspended chains
    // here so they never accumulate in the update queue.
    function cancelRoutine(r,blocked=false){
        while(r&&!r.done){
            const caller=r.caller;
            if(r.wait?.caller===r){
                r.wait.caller=null;
                r.wait.claimed=true;
                blocked=true;
            }
            r.caller=r.wait=null;
            r.done=true;r.blocked=blocked;
            routines.delete(r);
            r=caller;blocked=true;
        }
    }
    function stopRoutines(owner,which){
        for(const r of routines)if(r.owner===owner&&(which===undefined||which===r||which===r.label||r.stack.includes(which))){
            cancelRoutine(r);
        }
    }
    function isRoutine(value){
        const cursor=value?.$box?value.value:value;
        return cursor?.$next>=0;
    }
    function coroutine(owner,obj,argument){
        const label=typeof obj==='string'?obj:null;
        if(label!==null){
            const table=hooks[owner.$type]?.$routines;
            if(!table||!own(table,label)){
                S.adapter.log?.('No coroutine named '+label+' on '+owner.$type);
                return null;
            }
            obj=callNamed(owner,table[label],argument);
            if(obj==null)return null;
        }
        return drain(beginRoutine(owner,obj,label));
    }
    function* beginRoutine(owner,obj,label){
        if(!isRoutine(obj))throw S.exception('StartCoroutine requires a compiled iterator');
        if(!active(owner.$node))return null;
        if(routines.size>=8192)throw Error('Concurrent coroutine limit');
        const routine={$type:'Coroutine',owner,iterator:obj,label,stack:[obj],done:false};
        routines.add(routine);yield* advance(routine);
        return routine.done&&!routine.blocked?null:routine;
    }
    let yieldSerial=0;
    function* advance(r){
        // Unwind a child and its waiting callers in the same player
        // loop phase. Do not recurse or poll once per frame per level.
        while(r&&!r.done){
            try{yield* moveNext(r)}
            catch(error){cancelRoutine(r);reportCallback(error,'MoveNext');return}
            if(!r.done||!r.caller)return;
            const child=r;
            r=child.caller;
            child.caller=null;
            if(r.done||r.wait!==child)return;
            if(!active(r.owner.$node)){cancelRoutine(r);return}
            r.wait=null;
        }
    }
    function* moveNext(r){
        let entering=false;
        while(r.stack.length&&!r.done){
            const it=r.stack[r.stack.length-1];
            const next=it?.$box?it.value?.$next:it?.$next;
            const moved=renderSteps?.has(next)?yield* S.loadCall(next,[S.receiver(it)]):S.nextItem(it);
            if(r.done)return;
            if(!moved){
                r.stack.pop();
                if(!entering)continue;
                // An inline IEnumerator whose very first MoveNext
                // returns false still yields the caller for one frame.
                // This includes immediately satisfied custom waits.
                r.wait=null;r.frame=time.frameCount+1;r.phase='update';
                r.yielded=++yieldSerial;
                return;
            }
            entering=false;
            // AsyncOperationHandle<T> is a value type. A C# iterator boxes it
            // when assigning Current, while native AsyncOperation is a class.
            const current=S.currentItem(it,true);
            const wait=current?.$box&&current.value?.$addressOp?current.value:current;
            if(isRoutine(wait)){
                if(r.stack.length>=96||r.stack.includes(wait))throw Error('Nested coroutine limit');
                r.stack.push(wait);entering=true;continue;
            }
            if(wait?.$type==='Coroutine'){
                if(wait.blocked){cancelRoutine(r,true);return}
                if(wait.done){S.step();continue}
                if(wait.caller||wait.claimed){cancelRoutine(r,true);return}
                for(let p=r;p;p=p.caller)if(p===wait)throw Error('Circular coroutine wait');
                wait.caller=r;
                r.wait=wait;r.phase='child';
                return;
            }
            r.wait=wait;r.yielded=++yieldSerial;
            r.frame=time.frameCount+1;
            // A scene load that is still in flight resumes its yielding
            // coroutine before Start in the newly loaded scene. A yield
            // of an already-complete operation waits for the next update.
            r.phase=wait?.$type==='AsyncOperation'&&wait.entry&&wait.async&&!wait.isDone?'scene':wait?.phase||'update';
            r.at=time.time+Math.max(0,wait?.seconds||0);
            r.wall=time.unscaledTime+Math.max(0,wait?.waitTime||0);
            return;
        }
        routines.delete(r);r.done=true;r.wait=null;
    }
    function* resume(phase){
        if(!routines.size&&!tasks.length)return;
        // Waiting for a frame and waiting for scaled seconds use separate
        // queues. For timed resumptions Unity compares the due times, then
        // insertion order. Two delays can expire on the same frame in the
        // reverse of coroutine creation order.
        const ready=[];
        for(const r of routines){
            if(r.done||r.phase!==phase||(phase==='update'||phase==='scene')&&time.frameCount<r.frame)continue;
            if(!active(r.owner.$node)){cancelRoutine(r);continue}
            const w=r.wait;
            // Float waits such as 0.05f end just beyond the third 60 Hz
            // frame. Only allow for roundoff in the double clock.
            if(w?.seconds&&time.time+1e-12<r.at||w?.waitTime&&time.unscaledTime+1e-12<r.wall||
               w?.$addressOp&&S.addresses.waiting(w)||
               (w?.$instantiation||w?.$bundleRequest||w?.$type==='AsyncOperation'||w?.$type==='ResourceRequest'||w?.$type==='Networking.UnityWebRequestAsyncOperation')&&!w.isDone)continue;
            ready.push(r);
        }
        // Unity drains invokes at the end of each script phase. A callback
        // scheduled while draining cannot enter the same wave recursively.
        if(tasks.length&&(phase==='fixed'||phase==='update'||phase==='late')){
            for(const t of tasks)if(t.invoke&&!t.canceled&&t.at<=time.time+1e-12)ready.push(t);
        }
        const compareDue=(a,b)=>{
            const x=!!a.invoke||a.wait?.seconds!=null,y=!!b.invoke||b.wait?.seconds!=null;
            if(x!==y)return x?1:-1;
            if(x&&Math.abs(a.at-b.at)>1e-12)return a.at-b.at;
            return a.yielded-b.yielded;
        };
        if(ready.length>1)ready.sort(compareDue);
        for(let at=0;at<ready.length;at++){
            const r=ready[at];
            if(r.invoke){
                if(r.canceled)continue;
                S.step();
                if(r.repeat>0){r.at+=r.repeat;r.yielded=++yieldSerial}
                else r.canceled=true;
                if(!r.owner.$dead&&active(r.owner.$node))r.fn();
                // Reinsert a repeating timer at its own deadline instead
                // of advancing it to the end of a slow frame. A new timer
                // created by the callback waits for the next drain.
                if(!r.canceled&&r.repeat>0&&r.at<=time.time+1e-12){
                    let lo=at+1,hi=ready.length;
                    while(lo<hi){
                        const i=(lo+hi)>>1;
                        if(compareDue(r,ready[i])<0)hi=i;else lo=i+1;
                    }
                    ready.splice(lo,0,r);
                }
                continue;
            }
            if(r.done||!active(r.owner.$node))continue;
            const w=r.wait;
            if(w?.predicate){
                try{if(truth(broadcast(w.predicate,[]))===w.whileTrue)continue}
                catch(error){cancelRoutine(r);reportCallback(error,'keepWaiting');continue}
            }
            yield* advance(r);
        }
        if(tasks.length)tasks=tasks.filter(t=>!t.canceled);
    }
    Object.assign(S,{stopRoutines,schedule,isInvoking:(owner,key)=>+tasks.some(t=>!t.canceled&&t.owner===owner&&(key===undefined||t.label===key))});
    function receive(topic,value) {
        if(typeof topic!=='string'||!topic||topic.length>64||typeof value!=='string'||value.length>4096)return false;
        if(!own(S.inbox,topic)&&Object.keys(S.inbox).length>=128)return false;
        if(pending.length>=256)return false;
        S.inbox[topic]=value;pending.push([topic,value]);return true;
    }
    function pointer(x,y,pressed,target=0,source=0){
        if(!Number.isFinite(x)||!Number.isFinite(y))return;
        input.point=v2(M.clamp(x),M.clamp(y));input.source=source;
        if(source!=null)input.sampled=true;
        if(pressed&&!input.held){input.down=true;input.target=target}
        if(!pressed&&input.held)input.up=true;
        input.held=!!pressed;
    }
    function animate(n){
        const clip=n.raw.clip;
        if(!clip||clip.time<=0)return;
        const t=clip.loop?time.time%clip.time/clip.time:Math.min(1,time.time/clip.time);
        const rotations=Object.create(null);
        for(const track of clip.tracks){
            const node=map[track.id];if(!node)continue;
            const [prop,k]=track.key.split('.'),a=track.values;
            const at=t*(a.length-1),i=Math.floor(at),value=M.mix(a[i],a[Math.min(i+1,a.length-1)],at-i);
            if(prop==='localEulerAnglesRaw'){
                if(!rotations[node.id])rotations[node.id]=angles(node.q);
                rotations[node.id][k]=value;
            } else node[prop==='m_LocalPosition'?'p':prop==='m_LocalScale'?'s':'q'][k]=value;
        }
        for(const id in rotations)map[id].q=euler(rotations[id]);
        for(const track of clip.tracks)if(map[track.id]&&track.key.startsWith('m_LocalRotation'))map[track.id].q=qnorm(map[track.id].q);
    }
    function pause(value,keepBudget=false){
        if(value)S.sounds?.microphone?.stop();
        if(pendingLoad){
            if(value)S.ar?.camera?.pause(true);
            // Pause the transition itself. Deliver focus changes only once
            // the incoming scene is complete, without resetting its budget.
            S.paused=pendingLoad.paused=value;
            if(value)pendingLoad.interrupted=true;
            return;
        }
        if(paused===value)return;
        S.paused=paused=value;
        if(S.ar)S.ar.pause(value);
        S.sensors?.pause(value);
        S.xrSystems?.suspend();
        if(!keepBudget)budget=workLimit;
        if(S.host)S.host.focus(!value);
        for(const n of nodes){hook(n,'OnApplicationPause',[+value]);hook(n,'OnApplicationFocus',[+!value])}
        if(S.spatial&&paused){
            for(let slot=0;slot<3;slot++)S.spatial.update({slot,cancel:true});
            if(S.rig)S.rig.modalitiesChanged();
            S.spatial.updateHands(0);
            if(S.interaction)S.interaction.tick();
            S.spatial.finish();
        }
        if(paused&&S.contacts)S.contacts.suspend();
        if(paused)S.controllers?.suspend();
        if(paused&&S.actions)S.actions.suspend();
        else if(!paused)S.actions?.events?.resume();
        if(paused&&S.ui)S.ui.reset();
        input.held=input.down=input.up=false;
        S.screen.mouse=null;input.source=null;
        S.legacy?.suspend();
    }
    // A game camera can be created after loading, or a persistent camera
    // from an earlier scene can outlive the authored camera in the catalog.
    // Ignore disabled cameras, prefabs and render-to-texture passes.
    function gameCamera(){
        let chosen=map[doc.camera];
        const ready=S.cameras.screenCamera;
        if(!ready(chosen)){
            chosen=null;
            for(const t of visible)if(ready(t)){
                if(t.tag==='MainCamera'){chosen=t;break}
                if(!chosen||(t.projection.depth||0)>(chosen.projection.depth||0))chosen=t;
            }
            doc.camera=chosen?.id||0;
        }
        return chosen;
    }
    function alignScreens(){
        if(!doc.display&&!screens.size)return;
        const node=doc.display?gameCamera():map[doc.camera];
        if(!node||node.dead)return;
        const c=node.projection,w=world(node);
        // A projection override does not resize the output display. All
        // cameras, UI and input share one viewport through aspect changes.
        if(doc.display){doc.origin=ar(w.p);doc.rotation=ar(w.q);doc.ortho=c.ortho?c.size:0;doc.fov=c.fov;}
        for(const n of screens){
            if(n.dead||n.prefab)continue;
            // Prefab canvases often have no pixel dimensions in the asset.
            // Materialize the root rect now so layout and drawing never
            // receive an infinite scale during an additive load or clone.
            if(!(n.raw.screenCanvas[0]>0&&n.raw.screenCanvas[1]>0))S.canvasSpace?.resizeScreen(n,false);
            const [width,height]=n.raw.screenCanvas;
            if(!(width>0&&height>0))continue;
            const camera=n.ui?.screenCamera&&map[n.ui.eventCamera];
            const source=camera?.projection?camera:node;
            // Screen Space - Camera has a real transform on the camera
            // plane. The physical position of the game panel is independent.
            if(!camera&&!doc.display&&!n.ui?.dynamicScreen)continue;
            const depth=camera?(n.ui.distance??100):doc.display?Math.max(.1,c.near+.4):1.6;
            const frame=S.cameras.screenPlane(source,depth,!camera);
            const unit=!camera&&!doc.display?1/width:Math.min(frame.height/height,frame.width/width);
            move(n,frame.p);turn(n,frame.q);n.s=v(unit,unit,unit);
        }
    }
    function tick(dt) {
        if(adapter.layoutOnly||paused||S.host?.quit||!Number.isFinite(dt)||dt<0)return;
        if(S.waitingForRender){
            resumeDraw();
            return;
        }
        if(S.screen.resize)S.screen.resize();
        if(pendingLoad){
            if(!pendingLoad.paused)resumeLoad(dt);
            return;
        }
        if(S.customTextures)S.customTextures.tick(dt);
        // Attaching to an already running clock (for instance, an additive
        // scene in a replay) must carry its fractional fixed-step remainder.
        // A fresh player alone needs the fixed phase at time zero. An
        // additive scene can start one render frame after bootstrap but
        // before the first nonzero fixed tick.
        if(opening){
            initialFixed=false;
            accumulator=Math.max(0,time.time-time.deltaTime-time.fixedTime);
        }else if(!time.frameCount&&time.time>0){
            initialFixed=false;
            accumulator=Math.max(0,time.time-time.fixedTime);
        }
        const realDelta=dt;
        dt=S.host?S.host.begin(dt):time.captureDeltaTime||dt;
        if(S.commands)S.commands.begin();
        if(S.features)S.features.begin();
        budget=workLimit;
        if(!opening)time.frameCount++;
        // Scene activation belongs to this frame. OnEnable or sceneLoaded
        // must agree with Start even when activation spans host intervals.
        // A change to timeScale there affects the following frame.
        beginTime(dt,realDelta);
        const job=S.scenes?.tick();
        if(job){
            pendingLoad={job,dt,realDelta,elapsed:0};
            S.loadingScene=true;
            return resumeLoad(0);
        }
        finishTick(dt,realDelta);
    }
    function resumeLoad(elapsed){
        // One game step, one work budget and one input sample. Wall
        // clocks include the Lens intervals spent constructing the scene.
        const task=pendingLoad;
        task.elapsed+=elapsed;
        countdown=64;
        deadline=loadNow()+adapter.sceneSliceMs;
        try{
            if(!task.job.next().done)return;
        }catch(error){
            pendingLoad=null;S.loadingScene=false;
            throw error;
        }
        pendingLoad=null;S.loadingScene=false;
        if(task.interrupted){pause(true,true);pause(false,true)}
        // Keep the one scaled activation frame, and account for wall time
        // spent awaiting the remaining slices exactly once.
        time.unscaledDeltaTime+=task.elapsed;
        time.unscaledTime+=task.elapsed;
        time.realtimeSinceStartup+=task.elapsed;
        finishTick(task.dt,task.realDelta+task.elapsed);
    }
    function deliverInteractions(){
        if(!S.interaction&&!S.affordances&&!S.locomotion)return;
        S.host?.meters?.start('Hands');
        if(S.interaction)S.interaction.tick();
        if(S.affordances)S.affordances.tick();
        if(S.locomotion)S.locomotion.tick();
        S.host?.meters?.end('Hands');
    }
    function deliverInput(deferManager=false){
        if(S.interaction)S.interaction.buttons();
        if(S.rig)S.rig.assist();
        if(S.toolkit||S.panelSpace||S.ui){
            S.host?.meters?.start('UI');
            if(S.toolkit)S.toolkit.tick();
            if(S.panelSpace)S.panelSpace.begin();
            if(S.ui)S.ui.tick();
            S.host?.meters?.end('UI');
        }
        if(!deferManager)deliverInteractions();
        if(input.down) {
            for(const n of nodes)hook(n,'OnLensTap',[input.point]);
            const hit=map[input.target];
            if(hit&&active(hit)){
                hook(hit,'OnMouseDown');
                if(hit.button)for(const action of hit.click)if(action.target)run(action.method,[action.target]);
            }
        }
        if(input.up&&map[input.target])hook(map[input.target],'OnMouseUp');
    }
    function beginTime(dt,realDelta){
        // A recording rate drives scaled game time. Unscaled clocks still
        // measure elapsed time, including through a pause or scene load.
        if(opening)opening=false;
        else{
            time.unscaledDeltaTime=realDelta;time.unscaledTime+=realDelta;time.realtimeSinceStartup+=realDelta;
            const prior=time.time;
            if(S.integerTime?.advance()){
                // Changing the recording rate rebases Time.time in ticks
                // of the new clock. The fixed loop follows elapsed scaled
                // time, even if that differs from the reported deltaTime.
                accumulator+=time.time-prior-time.deltaTime;
            }else{
                time.deltaTime=time.timeScale*dt;
                if(!time.captureDeltaTime)time.deltaTime=Math.min(time.maximumDeltaTime,time.deltaTime);
                time.time+=time.deltaTime;
            }
            if(S.host)time.smoothDeltaTime=time.frameCount<=1||time.deltaTime===0?time.deltaTime:
                time.smoothDeltaTime+.2*(time.deltaTime-time.smoothDeltaTime);
        }
    }
    // Unity exposes the fixed interval as a float, but schedules its
    // boundaries in DiscreteTime ticks. Subtracting the float duration
    // loses a step at the very first exact 30/60 Hz boundary. Preserve the
    // returned float for C# and the integrator, including custom rates.
    function fixedInterval(){
        const dt=time.fixedDeltaTime;
        if(doc.mathVersion<67||!doc.mathVersion)return dt;
        return Math.max(1,Math.round(dt*141120000))/141120000;
    }
    function* scheduled(name,marker,body){
        for(const _ of S.scheduling.boundaries(name,marker))yield* body();
    }
    function submitDisplay(){
        S.sounds?.allocate();
        if(!adapter.sync)return;
        if(S.host?.meters)S.host.meters.start('Render');
        if(physics.smooth.size)physics.present(accumulator,state=>adapter.sync(state));
        else adapter.sync(S);
        if(S.host?.meters)S.host.meters.end('Render');
    }
    // A render wait advances the display only. Keep the guest's clock,
    // fixed-step remainder, coroutine queue, input and instruction budget
    // on the same Unity frame, even for multiple draws in one Update.
    S.waitingForRender=false;
    let held=null;
    function finishTick(dt,realDelta){
        frameSteps=frameLoop(dt,realDelta);
        resumeDraw();
    }
    function resumeDraw(){
        let error;
        if(held){
            if(adapter.drawReady&&!adapter.drawReady(held.draw)){
                if(++held.wait<8)return;
                error=S.exception('Camera draw timed out before pixel transfer.');
            }
            S.$exceptions=held.handlers;
            S.inputReader=held.reader;
            depth=held.depth;
            held=null;
        }
        S.waitingForRender=false;
        try{
            const item=error?frameSteps.throw(error):frameSteps.next();
            if(item.done){frameSteps=null;return}
            if(!item.value?.draw||!adapter.sync)throw Error('Invalid render suspension');
            // Callbacks caused by presentation do not belong to the
            // suspended method's exception or input stack.
            held={draw:item.value.draw,wait:0,depth,handlers:S.$exceptions,reader:S.inputReader};
            depth=0;S.$exceptions=null;S.inputReader=null;
            S.waitingForRender=true;
            if(S.spatialRead){S.spatialRead=false;physics.endRead()}
            if(S.ui)S.ui.refresh();
            if(S.worldText)S.worldText.refresh();
            if(S.toolkit)S.toolkit.refresh(true);
            submitDisplay();
        }catch(e){
            frameSteps=null;held=null;S.waitingForRender=false;throw e;
        }
    }
    function updateActions(){
        const meter=S.host?.meters;
        meter?.start('Input');
        S.actions.tick();
        meter?.end('Input');
    }
    function* frameLoop(dt,realDelta){
        const meter=S.host?.meters;
        S.capture?.begin();
        if(S.spawn)S.spawn.tick();
        S.readbacks?.tick();
        S.harmonics?.tick();
        if(S.scheduling){
            S.scheduling.phase('TimeUpdate');
            S.scheduling.phase('Initialization');
        }
        S.sensors?.tick();
        if(S.screen.mouse)S.screen.beginFrame();
        if(S.contacts&&!S.actions)S.contacts.tick();
        if(S.legacy){
            S.panel?.tick();
            S.legacy.tick();
        }
        if(S.rig){S.rig.modalitiesChanged();S.rig.poses()}
        if(S.ar){S.locomotion?.align();S.ar.tick()}
        if(S.tiles)S.tiles.advance();
        if(S.video)S.video.tick();
        if(S.requests)S.requests.tick();
        if(S.softInput)S.softInput.tick();
        if(S.files)S.files.tick();
        if(S.bundles)S.bundles.tick();
        if(S.addresses)S.addresses.tick();
        if(S.sounds)S.sounds.tick(realDelta,true);
        S.mediaAccess?.tick();
        interpolating=false;
        if(S.scenes&&routines.size)yield* resume('scene');
        if(S.scheduling)yield* scheduled('EarlyUpdate','ScriptRunDelayedStartupFrame',startScripts);
        else if(awaitingStart.size)yield* startScripts();
        if(S.interaction)S.interaction.start();
        for(const msg of pending.splice(0))for(const n of nodes)hook(n,'OnLensMessage',msg);
        if(S.spatial)S.spatial.updateHands(0);
        alignScreens();
        if(S.panel&&!S.legacy)S.panel.tick();
        if(S.imgui)S.imgui.beginFrame();
        if(S.movement)S.movement.inputs();
        if(S.interaction)S.interaction.inputs();
        // Raw Lens input is already available before simulation. For an
        // Input System project, gather samples now and deliver interactions
        // once its queued and projected controls have been updated.
        // The XR manager evaluates its Dynamic pass after PhysX has
        // delivered trigger enter/exit, including scenes without actions.
        const xrUpdate=!!hooks.$xrRegistry;
        if(S.actions)S.actions.capture();
        else if(!xrUpdate)deliverInput();
        for(const task of tasks.filter(t=>!t.invoke&&t.at<=time.time)){
            if(task.canceled)continue;
            if(task.repeat>0)task.at=Math.max(time.time,task.at+task.repeat);
            else task.canceled=true;
            if(!task.owner||active(task.owner.$node))task.fn();
        }
        tasks=tasks.filter(t=>!t.canceled);
        const period=fixedInterval();
        const maxSteps=Math.min(64,Math.max(1,Math.floor(time.maximumDeltaTime/period+1e-6)));
        accumulator=Math.min(accumulator+time.deltaTime,period*maxSteps);
        const frame=time.deltaTime,now=time.time,unscaled=time.unscaledDeltaTime;
        S.core2D?.$frame();
        const fixedScale=Math.max(1e-7,time.timeScale);
        // Unity runs the first physics phase at fixed time zero. FixedUpdate
        // and contact callbacks observe the fixed clock even on catch-up ticks.
        let catchup=0,fabricTime=0;
        while(catchup++<=maxSteps){
            const interval=fixedInterval();
            if(!(initialFixed&&frame>0)&&accumulator+1e-10<interval)break;
            fabricTime+=interval;
            if(initialFixed)initialFixed=false;
            else {
                time.fixedTime+=interval;accumulator-=interval;
            }
            // Project each fixed boundary back from the current unscaled
            // render time. Summing fixedDeltaTime / timeScale cannot recover
            // elapsed time across a pause or an interval longer than the cap.
            const boundary=time.unscaledTime-Math.max(0,accumulator)/fixedScale;
            time.fixedUnscaledDeltaTime=boundary-time.fixedUnscaledTime;
            time.fixedUnscaledTime=boundary;
            time.inFixedTimeStep=1;time.deltaTime=time.fixedDeltaTime;time.time=time.fixedTime;
            time.unscaledDeltaTime=time.fixedUnscaledDeltaTime;
            const fixed=function* (){
                if(S.core2D)S.core2D.$beforeFixed();
                if(S.actions?.settings.updateMode===2)updateActions();
                if(S.constants3D?.size)fixedForces();
                if(physics.planar?.fields)physics.planar.fields.fixed();
                yield* phase('FixedUpdate');
                if(S.animation||S.playables){
                    meter?.start('Motion');
                    if(S.animation)S.animation.tick(true);
                    if(S.playables)S.playables.tick(true);
                    meter?.end('Motion');
                }
                if(S.interaction)S.interaction.fixed(time.fixedDeltaTime);
                physics.step(time.fixedDeltaTime);
                if(S.core2D){
                    meter?.start('Core2D');
                    S.core2D.$fixed(time.fixedDeltaTime);
                    meter?.end('Core2D');
                }
                if(routines.size||tasks.length)yield* resume('fixed');
                S.awaits?.phase('fixed');
            };
            if(S.scheduling)yield* scheduled('FixedUpdate','ScriptRunBehaviourFixedUpdate',fixed);
            else yield* fixed();
        }
        time.inFixedTimeStep=0;time.deltaTime=frame;time.time=now;time.unscaledDeltaTime=unscaled;
        if(physics.spatialSettings.simulationMode===1)physics.simulate3D(frame);
        if(physics.planar&&physics.simulation.simulationMode===1)physics.simulate(frame);
        // Dynamic input arrives after the catch-up steps. Run the UI and
        // interaction consumers once, even if the game clock is paused.
        if(S.actions?.settings.updateMode===1)updateActions();
        const eventModule=ordered&&S.actions&&S.ui?.navigation?.input();
        // UI dispatch is an Update participant. A click can enable a
        // behaviour, but that behaviour must not run Update in the wave
        // which accepted the click, even without an explicit EventSystem.
        const order=hooks.$xrUI&&xrUpdate?Math.min(eventModule?.$node.raw.events?.order??-200,doc.xr?.uiOrder??-200):
            eventModule?(eventModule.$node.raw.events?.order??-1000):S.actions&&S.ui?-Infinity:undefined;
        if((S.actions||xrUpdate)&&order===undefined)deliverInput();
        if(S.core2D)S.core2D.$tween(Math.max(0,accumulator),time.fixedDeltaTime);
        if(S.nav){
            meter?.start('Navigation');
            S.nav.tick(frame);
            meter?.end('Navigation');
        }
        const update=function* (){
            if(physics.smooth.size){
                interpolating=true;
                physics.prepare(accumulator);
            }
            if(S.post)S.post.tick();
            yield* phase('Update',order);
            if(S.toolkit)S.toolkit.finishLayout();
            if(S.comfort)S.comfort.tick();
            if(routines.size||tasks.length)yield* resume('update');
            S.awaits?.phase('update');
            if(S.requests)S.requests.notify();
            if(S.bundles)S.bundles.notify();
        };
        if(S.scheduling){
            S.scheduling.phase('PreUpdate');
            yield* scheduled('Update','ScriptRunBehaviourUpdate',update);
        }else yield* update();
        S.core2D?.$update(time.deltaTime);
        flushDestroyed();
        if(S.animation||S.directors||S.playables){
            meter?.start('Motion');
            if(S.animation)S.animation.tick(false);
            if(S.directors)S.directors.tick();
            if(S.playables)S.playables.tick();
            meter?.end('Motion');
        }
        if(S.tiles)S.tiles.tick();
        if(S.composites)S.composites.tick();
        if(S.particles||S.graphs){
            meter?.start('Effects');
            if(S.particles)S.particles.tick();
            if(S.graphs)S.graphs.tick();
            meter?.end('Effects');
        }
        for(const n of clips)if(active(n))animate(n);
        if(S.constraints)S.constraints.tick();
        if(S.ik)S.ik.tick();
        if(S.scheduling)yield* scheduled('PreLateUpdate','ScriptRunBehaviourLateUpdate',()=>phase('LateUpdate'));
        else yield* phase('LateUpdate');
        if(S.fabric)S.fabric.tick(fabricTime);
        if(routines.size||tasks.length)yield* resume('late');
        if(S.imgui)S.imgui.frame(sequence(phases.OnGUI),invoke);
        if(S.interaction)S.interaction.late();
        if(S.cinema)S.cinema.tick();
        if(S.core2D)S.core2D.$draw();
        if(S.gizmos){
            for(const key of ['OnDrawGizmos','OnDrawGizmosSelected'])
                for(const script of sequence(phases[key])){
                    if(!script.$running||!active(script.$node)||key==='OnDrawGizmosSelected'&&!script.$node.raw.selected)continue;
                    S.gizmos.reset();invoke(script,key);
                }
            S.gizmos.reset();
        }
        if(S.doc.xr?.custom||S.doc.xr?.grabTransformer)S.interaction.before();
        if(S.host)S.host.before();
        if(S.trails)S.trails.tick();
        if(S.pixelCameras)for(const n of S.pixelCameras)if(!n.prefab)S.cameras.grid(n);
        if(S.probes)S.probes.tick();
        if(S.lightProbes)S.lightProbes.tick();
        S.terrain?.paint?.finish();
        S.terrain?.foliage?.present();
        if(S.host&&!S.doc.pipelineHooks)S.host.pipelineLights();
        if(S.doc.renderHooks)S.targets.finishFrame();
        else if(S.doc.aoSamples||S.post)S.cameras.prepareViews();
        if(S.doc.animationCull&&S.animation)S.animation.visibility();
        if(S.doc.particleCull&&S.particles)S.particles.visibility();
        if(S.scheduling)yield* scheduled('PostLateUpdate','ScriptRunDelayedDynamicFrameRate',()=>resume('end'));
        else if(routines.size||tasks.length)yield* resume('end');
        flushDestroyed();
        input.down=input.up=false;
        if(S.locomotion)S.locomotion.rebase();
        S.awaits?.phase('end');
        if(S.spatial){S.spatial.updateHands(1);S.spatial.finish()}
        if(S.rig)S.rig.draw();
        prune();
        alignScreens();
        if(S.panelData)S.panelData.update();
        if(S.toolkit){S.toolkit.refresh(true);S.toolkit.feedback()}
        if(S.ui)S.ui.refresh();
        if(S.worldText)S.worldText.refresh();
        if(S.doc.skinBuffers)S.meshes.skins.retain();
        if(S.capture?.writing)yield* S.capture.flush();
        submitDisplay();
        if(S.gizmos||S.physicsDrawing)(S.gizmos||S.physicsDrawing).present();
        if(S.playables)S.playables.flush();
        if(S.pointers)S.pointers.endFrame();
        if(S.buffers)S.buffers.endFrame();
        S.lastWork=workLimit-budget;
        if(S.host?.finish)S.host.finish();
        if(restarting&&adapter.restart)adapter.restart();
    }
    if(!(time.fixedDeltaTime>0&&time.fixedDeltaTime<=1))throw Error('Invalid fixed timestep');
    function prune(){
        if(!removed)return;
        let write=0;
        for(const node of nodes)if(!node.dead)nodes[write++]=node;
        nodes.length=write;removed=false;
    }
    function remapVisuals(n,remap){
        if(n.raw.probeAnchor&&remap[n.raw.probeAnchor])n.raw={...n.raw,probeAnchor:remap[n.raw.probeAnchor]};
        if(n.probeOverride&&remap[n.probeOverride])n.probeOverride=remap[n.probeOverride];
        if(n.raw.clip)n.raw.clip=Object.assign({},n.raw.clip,{tracks:n.raw.clip.tracks.map(t=>Object.assign({},t,{id:remap[t.id]||t.id}))});
        if(n.terrain)n.terrain.neighbors=n.terrain.neighbors.map(id=>remap[id]||id);
        if(n.spriteRig){
            n.spriteRig.bones=n.spriteRig.bones.map(id=>remap[id]||id);
            n.spriteRig.root=remap[n.spriteRig.root]||n.spriteRig.root;
            S.visual.bindSprite(n);
        }
        else if(n.skin&&!n.skin.skeleton)n.skin={bones:n.skin.bones.map(id=>remap[id]||id),root:remap[n.skin.root]||n.skin.root};
    }
    function* loadNodes(raws,prepare){
        // Reserve the complete ID range before resolving references. A
        // persistent root from the previous load can still own an authored
        // ID even when the scene itself is no longer in the loaded list.
        prune();
        requireCapacity(raws.length);
        let remap=null;
        if(raws.some(raw=>map[raw.id])){
            remap=Object.create(null);
            for(const raw of raws)remap[raw.id]=serial++;
        }
        prepare(remap);
        const created=[];
        for(const raw of raws){
            created.push(makeNode(remap?
                {...raw,id:remap[raw.id],parent:remap[raw.parent]||raw.parent}:raw,true));
            if(S.sliceDue())yield;
        }
        for(const node of created){
            if(remap)remapVisuals(node,remap);
            hydrate(node,remap);
            if(S.sliceDue())yield;
        }
        if(!pendingLoad){activateGroup(created);return}
        physics.prime(created);
        if(loadNow()>=deadline)yield;
        if(S.nav)S.nav.prepare(created);
        if(loadNow()>=deadline)yield;
        const scripts=[],sort=ordered;
        for(const n of created)if(!n.dead){
            let on;
            if(n.fx&&!n.fx.graph){
                on=activateVisuals(n);
                const warm=S.particles.enable(n,on,()=>loadNow()>=deadline);
                if(warm)yield* warm;
                activateComponents(n,on,scripts);
            }else on=activate(n,scripts);
            if(!sort){
                for(const s of scripts)yield* loadScript(s,on);
                scripts.length=0;
            }
            if(S.sliceDue())yield;
        }
        if(sort){
            scripts.sort(byOrder);
            for(const s of scripts){
                if(!s.$node.dead)yield* loadScript(s,active(s.$node));
                if(S.sliceDue())yield;
            }
        }
        if(loadNow()>=deadline)yield;
    }
    requireCapacity((S.scenes?S.scenes.initial:doc.nodes).length);
    for(const raw of S.scenes?S.scenes.initial:doc.nodes)makeNode(raw);
    loading=false;
    // A native pad already connected at boot must be visible to static
    // initializers, PlayerInput.OnEnable and the first gameplay Awake.
    if(!adapter.layoutOnly){
        S.sensors?.start();
        adapter.controllers?.tick(S.actions||S.legacy);
    }
    if(!hooks.$lazyStatics)for(const type of Object.keys(doc.init||{}))initialize(type);
    const startup=phase=>{for(const id of hooks.$startup?.[phase]||[])run(id,[])};
    // Runtime initializers may instantiate a Resources prefab. Each resulting
    // object already goes through hydrate/activate in Instantiate and must not
    // be initialized a second time with the scene's serialized defaults.
    const initialNodes=nodes.slice();
    startup('SubsystemRegistration');startup('AfterAssembliesLoaded');startup('BeforeSplashScreen');
    records.forEach((a,i)=>{
        invoke(assets[i],'$init');
        assignFields(assets[i],a.fields);
    });
    if(S.localization)S.localization.hydrate(assignFields,afterFields,decode);
    if(S.post)S.post.initialize(assets);
    for(const asset of assets)afterFields(asset);
    for(const n of initialNodes)if(!n.dead)hydrate(n);
    if(S.locomotion)S.locomotion.start();
    for(const asset of assets)invoke(asset,'OnEnable');
    // BeforeSceneLoad runs with the initial serialized object graph ready
    // but before the scene's MonoBehaviour Awake callbacks.
    startup('BeforeSceneLoad');
    if(S.features)S.features.initialize();
    if(S.rig)S.rig.modalitiesChanged(true);
    activateGroup(initialNodes.filter(n=>!n.dead));
    startup('AfterSceneLoad');
    if(S.scenes)S.scenes.start();
    alignScreens();
    if(S.toolkit)S.toolkit.refresh();
    // Initial presentation may lay out controls, but it is not a rendered
    // frame. Run registered canvas callbacks after the first LateUpdate.
    if(S.ui)S.ui.refresh(true);
    if(S.worldText)S.worldText.refresh();
    S.sounds?.allocate();
    if(adapter.sync)adapter.sync(S);
    const screen=S.spatial?(x,y,held,id)=>S.spatial.update({slot:0,x,y,held,id}):(x,y,held,id)=>{
            if(S.contacts)S.contacts.sample(0,x,y,held);
            pointer(x,y,held,id);
        };
    return Object.assign(S,{tick,pointer:screen,pause});
}
