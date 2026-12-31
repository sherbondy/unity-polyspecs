// Unity uses value handles. Copies refer to the same graph, node or output.
// Keep allocation, traversal and delayed destruction local to one scene.
function polyPlayables(M,S){
    const P='Playables.',A='Animations.',play=P+'Playable',output=P+'PlayableOutput',graph=P+'PlayableGraph',
        script=P+'ScriptPlayable`1',scriptOut=P+'ScriptPlayableOutput',animOut=A+'AnimationPlayableOutput';
    const graphs=new Set(),retiring=new Set(),behaviours=S.doc.types?.$playables||{};
    const handles=type=>type.startsWith(P)||type===A+'AnimationPlayableExtensions'||type===A+'IAnimationJobPlayable'||type.startsWith(A)&&(type.endsWith('Playable')||type===animOut)||!!audio?.handles(type);
    const fail=message=>{throw S.exception('Playables: '+message)};
    const limit=(n,max=4096)=>Number.isInteger(n)&&n>=0&&n<=max?n:fail('invalid port count '+n);
    const port=(list,k)=>Number.isInteger(k)&&k>=0&&k<list.length?k:fail('port '+k+' outside '+list.length);
    const finite=n=>Number.isFinite(n)?n:fail('non-finite value');
    let serial=0,portTotal=0;
    const float=value=>finite(Math.fround(finite(value)));
    function reserve(delta){
        if(portTotal+delta>131072)fail('port budget exceeded');
        portTotal+=delta;
    }
    function handle(type,entry=null){return {$type:type,$handle:entry}}
    const raw=h=>h?.$handle||null;
    function requireHandle(h,kind){
        const item=raw(h);
        if(!item?.valid||item.kind!==kind)fail('invalid '+kind+' handle');
        return item;
    }
    const graphOf=h=>requireHandle(h,'graph');
    const playable=h=>requireHandle(h,'playable');
    const destination=h=>requireHandle(h,'output');
    const ref=(tag,props)=>({id:++serial,kind:tag,valid:true,...props});
    const roots=g=>Array.from(g.nodes).filter(n=>!n.targets.some(Boolean));
    const audio=S.doc.voices?.playables?polyAudioPlayables(M,S,{handle,graphOf,playable,destination,node,seek,finite,fail}):null;
    // An Animator has an implicit controller playable. Its lifetime and
    // clock belong to the Animator, outside the manually scheduled graphs.
    // A state machine owns one layer mixer and two reusable state
    // slots per layer. Expose the same leaf clips and weights as the
    // active transition, including empty and interrupted pose inputs.
    function controllerTree(n){
        const c=n.controller,g=n.g;
        const connectChild=(parent,index,type,count=0,weight=1)=>{
            const child=node(g,A+type+'Playable',count);
            child.machineOwner=n;
            connect(child,0,parent,index);
            parent.weights[index]=weight;
            return child;
        };
        resize(n,1,true);
        const layers=connectChild(n,0,'AnimationLayerMixer',c.layers.length);
        layers.layers=true;layers.additive=new Set();
        const rows=[];
        function size(m){
            if(typeof m==='number')return 1;
            let width=0;
            for(const branch of m?.children||[])width+=size(branch.motion);
            return width;
        }
        for(const l of c.layers){
            if(l.layer.additive)layers.additive.add(l.index);
            let width=1;
            for(const state of l.layer.states)width=Math.max(width,size(state.motion));
            const mix=connectChild(layers,l.index,'AnimationMixer',3,l.weight);
            const slots=[];
            for(let k=0;k<2;k++){
                const stage=connectChild(mix,k,'AnimationMixer',width+1,k===0?1:0);
                const clips=[];
                for(let i=0;i<width;i++){
                    const leaf=connectChild(stage,i,'AnimationClip',0,0);
                    leaf.clip=null;leaf.foot=true;leaf.ik=false;
                    clips.push(leaf);
                }
                connectChild(stage,width,'AnimationPose',0,0);
                slots.push({stage,clips});
            }
            connectChild(mix,2,'AnimationPose',0,0);
            rows.push({mix,slots});
        }
        n.tree={layers,rows};
        syncController(n);
    }
    function syncController(n){
        if(!n.valid||!n.tree||!n.controller)return;
        const {controller:c,tree:{layers,rows}}=n;
        if(!layers.valid)return;
        for(let i=0;i<rows.length;i++){
            const {mix,slots}=rows[i],l=c.layers[i];
            if(!l||!mix.valid)continue;
            layers.weights[i]=l.weight;
            // During a fade the previous state stays live until its
            // final sampled frame. Retain that sample for graph queries.
            const t=l.blend?M.clamp(l.blend.progress||0):0;
            const active=l.blend?0:slots[1].entry===l.current?1:0;
            mix.weights[0]=l.blend?.frozen?0:active?0:1-t;
            mix.weights[1]=active?1:t;
            mix.weights[2]=l.blend?.frozen?1-t:0;
            for(let k=0;k<2;k++){
                const slot=slots[k],item=k===active?l.current:l.blend?.target;
                if(!slot.stage.valid||!item)continue;
                slot.entry=item;
                const frame=S.animation.sample(c,item);
                for(let j=0;j<slot.clips.length;j++){
                    const leaf=slot.clips[j],piece=frame.clips[j];
                    if(!leaf.valid)continue;
                    slot.stage.weights[j]=piece?.weight||0;
                    if(!piece){leaf.clip=null;continue}
                    const original=c.asset?.base?.clips?.[piece.index];
                    leaf.clip=original?c.asset.changes.get(original)||original:c.asset?.clips?.[piece.index]||null;
                    leaf.previous=leaf.time;
                    leaf.time=(item.t*piece.speed+piece.offset+frame.phase)*piece.clip.time;
                }
                slot.stage.weights[slot.clips.length]=Math.max(0,1-frame.influence);
            }
        }
    }
    function animatorGraph(c){
        if(!c?.asset||c.$dead)return handle(graph);
        return handle(graph,raw(bindController(c)).g);
    }
    function utility(name,args){
        const [target,source,result]=args;
        if(!target)throw S.exception('animator','System.ArgumentNullException');
        let id,label='AnimationClip';
        switch(name){
            case 'Play':break;
            case 'PlayClip':id='AnimationClip';break;
            case 'PlayAnimatorController':id='AnimatorController';label='AnimatorController';break;
            case 'PlayMixer':id='AnimationMixer';label='Mixer';break;
            case 'PlayLayerMixer':id='AnimationLayerMixer';label='Mixer';break;
            default:return fail('unknown animation utility '+name);
        }
        const h=id?createGraph():result,g=graphOf(h);
        let o;
        try{
            const input=id?call(A+id+'Playable','Create',null,[h,source]):source;
            o=outlet(g,animOut,label,target);
            outputExtension('SetSourcePlayable',[handle(animOut,o),input,0]);
            g.fixed=target.mode===1;
            g.mode=target.mode===2?2:1;
            graphCall('Play',h,[]);
            if(id){S.write(result,h);return input}
        }catch(error){
            if(o)release(o);
            if(id)destroy(g);
            throw error;
        }
    }
    function bindController(c){
        const type=A+'AnimatorControllerPlayable';
        if(c.nodeHandle)return handle(type,c.nodeHandle);
        if(raw(c.implicit)?.valid)return c.implicit;
        const g=createGraph(c.config.name,true).$handle;
        const n=node(g,type);
        n.controller=c;g.owner=n;g.playing=true;g.mode=c.mode===2?2:1;
        c.implicit=handle(type,n);
        const o=outlet(g,animOut,c.config.name,c);
        o.source=n;o.order=65535;
        controllerTree(n);
        return c.implicit;
    }
    function unbindController(p){
        const n=raw(p);
        if(!n?.valid||n.g.owner!==n)return;
        if(n.controller)n.controller.implicit=null;
        n.controller=null;
        for(const node of Array.from(n.g.nodes))remove(node);
        for(const output of Array.from(n.g.outputs))release(output);
        n.g.valid=false;n.g.playing=false;
    }
    function createGraph(name,implicit=false){
        if(!implicit&&graphs.size+retiring.size>=256)fail('graph limit exceeded');
        const g=ref('graph',{name:name||'',nodes:new Set(),outputs:new Set(),mode:0,playing:false,evaluating:false,frame:0,resolver:null});
        if(!implicit)graphs.add(g);
        return handle(graph,g);
    }
    function clone(o){
        if(!o)return null;
        const target=Object.create(null);
        for(const k of Object.keys(o))target[k]=M.copy(o[k]);
        return target;
    }
    // Each asset can be rebound to different concrete ScriptPlayable<T>
    // instances. Resolve the compiler-checked paths once per clip and type.
    // Re-walk nested fields when sampling in case a callback replaced them.
    const parameterCache=new WeakMap();
    function parameters(n,clip){
        n.animated=null;
        if(!clip||!n.instance||!n.methods?.$parameters)return;
        const data=clip.$clipData;
        if(!data?.parameters?.length)return;
        let memo=parameterCache.get(data);
        if(!memo||memo.revision!==data.revision){
            memo={revision:data.revision,types:new Map()};
            parameterCache.set(data,memo);
        }
        let fields=memo.types.get(n.methods);
        if(!fields){
            fields=[];
            const targets=n.methods.$parameters;
            for(const [name,value] of data.parameters){
                if(!Object.prototype.hasOwnProperty.call(targets,name))continue;
                const keys=name.split('.');
                if(keys.some(k=>!k||k==='__proto__'||k[0]==='$'))continue;
                fields.push({keys,kind:targets[name],curve:value.$curve?S.curves.decode(value):value});
            }
            memo.types.set(n.methods,fields);
        }
        if(fields.length)n.animated={fields,clip,revision:data.revision};
    }
    function sampleParameters(n){
        const {clip,revision}=n.animated;
        if(revision!==clip.$clipData.revision){
            parameters(n,clip);
            if(!n.animated)return;
        }
        for(const lane of n.animated.fields){
            const keys=lane.keys,last=keys.length-1;
            let target=n.instance;
            for(let i=0;i<last;i++){
                if(!Object.prototype.hasOwnProperty.call(target,keys[i])){target=null;break}
                target=target[keys[i]];
                if(!target||typeof target!=='object'||target.$node||target.$asset){target=null;break}
            }
            if(!target)continue;
            const y=S.curves.evaluate(lane.curve,n.time);
            target[keys[last]]=lane.kind==='b'?+(y>.5):lane.kind==='i'?Math.trunc(y)|0:y;
        }
    }
    function callback(n,method,...args){
        const id=n.methods?.[method];
        if(id!=null)return S.run(id,[n.instance,handle(play,n),...args]);
    }
    function node(g,type,count=0,key=null,template=null){
        if(g.nodes.size>=4096)fail('playable limit exceeded');
        if(type===script&&!behaviours[key]&&key!==P+'PlayableBehaviour')fail('unregistered behaviour '+key);
        reserve(limit(count)+1);
        const n=ref('playable',{g,type,key,inputs:Array(count).fill(null),weights:Array(count).fill(0),
            targets:[null],time:0,previous:0,speed:1,duration:Number.MAX_VALUE,seek:false,propagate:false,done:false,
            state:1,traversal:0,started:false,running:false,frame:null});
        g.nodes.add(n);
        if(type===script){
            n.methods=behaviours[key];
            try{
                if(template)n.instance=n.methods?.Clone!=null?S.run(n.methods.Clone,[template]):clone(template);
                else n.instance=n.methods?S.make(key,n.methods.$init,[]):{$type:key};
                if(!n.instance)fail('behaviour clone returned null');
                callback(n,'OnPlayableCreate');
            }catch(e){
                n.methods=null;remove(n);throw e;
            }
        }
        return n;
    }
    function outlet(g,type,name,target){
        if(g.outputs.size>=4096)fail('output limit exceeded');
        const o=ref('output',{g,type,name:name||'',target,source:null,port:0,weight:1,user:null,reference:null,receivers:[]});
        if(type===animOut){o.stream=0;o.order=100}
        g.outputs.add(o);
        return o;
    }
    function disconnect(dst,index){
        port(dst.inputs,index);
        const edge=dst.inputs[index];
        if(!edge)return;
        edge.src.targets[edge.from]=null;
        dst.inputs[index]=null;
        dst.weights[index]=1;
    }
    function connect(src,from,dst,to){
        if(src.g!==dst.g)fail('different graphs');
        port(src.targets,from);port(dst.inputs,to);
        if(dst.inputs[to]||src.targets[from])return false;
        // Cycles cannot be evaluated. Check only the affected upstream branch.
        const seen=new Set(),list=[src];
        while(list.length){
            const p=list.pop();
            if(p===dst)return false;
            if(seen.has(p))continue;
            seen.add(p);
            for(const e of p.inputs)if(e)list.push(e.src);
        }
        src.targets[from]=dst.inputs[to]={src,from,dst,to};
        return true;
    }
    function resize(n,count,input){
        limit(count);
        const ports=input?n.inputs:n.targets;
        reserve(count-ports.length);
        while(ports.length>count){
            const edge=ports[ports.length-1];
            // Shrinking the input array removes its contribution. Unity
            // keeps the source port occupied until its owner is destroyed
            // or its outputs are resized. Explicit Disconnect frees both.
            if(edge){
                if(input)(n.retained||(n.retained=new Set())).add(edge);
                else if(edge.dst.inputs[edge.to]===edge)disconnect(edge.dst,edge.to);
                else edge.dst.retained?.delete(edge);
            }
            ports.pop();
            if(input)n.weights.pop();
        }
        while(ports.length<count){ports.push(null);if(input)n.weights.push(0)}
        if(!input)for(const o of n.g.outputs)if(o.source===n&&o.port>=count)o.source=null;
    }
    function release(o){
        if(!o.valid)return;
        audio?.release(o);
        o.g.outputs.delete(o);o.valid=false;o.source=null;
        if(o.type===animOut)o.binding=null;
    }
    function stopCallbacks(n,stopFrame=null){
        if(n.running){
            n.running=false;
            const frame={...n.frame,deltaTime:0};
            if(stopFrame==null)frame.effectivePlayState=0;
            else{frame.frameId=stopFrame;frame.evaluationType=1}
            callback(n,'OnBehaviourPause',frame);
        }
        if(n.started){n.started=false;callback(n,'OnGraphStop')}
    }
    function remove(n,tree=false){
        if(!n.valid||n.removing)return;
        n.removing=true;
        audio?.release(n);
        const children=tree?n.inputs.filter(Boolean).map(e=>e.src):[];
        if(n.tree){
            n.tree=null;
            for(const p of n.g.nodes)if(p.machineOwner===n)remove(p);
        }
        for(let i=0;i<n.inputs.length;i++)disconnect(n,i);
        resize(n,0,true);resize(n,0,false);
        if(n.retained){
            for(const edge of n.retained)if(edge.src.targets[edge.from]===edge)edge.src.targets[edge.from]=null;
            n.retained.clear();
        }
        if(n.controller)S.animation.listeners?.release(n.controller);
        n.controller?.asset?.bound?.delete(n.controller);
        try{stopCallbacks(n);callback(n,'OnPlayableDestroy')}
        finally{n.g.nodes.delete(n);n.valid=false}
        return children;
    }
    function removeTree(n){
        const pending=[n];
        while(pending.length){
            const children=remove(pending.pop(),true);
            if(!children)continue;
            for(let i=children.length-1;i>=0;i--){
                const child=children[i];
                if(child.valid&&!child.targets.some(Boolean))pending.push(child);
            }
        }
    }
    function destroy(g){
        if(!g.valid)return;
        audio?.stop(g);
        g.valid=false;g.playing=false;
        graphs.delete(g);retiring.add(g);
    }
    function flush(){
        for(const g of Array.from(retiring)){
            for(const n of g.nodes)stopCallbacks(n);
            for(const n of Array.from(g.nodes))remove(n);
            for(const o of Array.from(g.outputs))release(o);
            retiring.delete(g);
        }
    }
    function seek(n,value){
        const todo=[n],visited=new Set();
        while(todo.length){
            const p=todo.pop();
            if(visited.has(p))continue;
            visited.add(p);
            if(!p.seek)p.previous=p.time;
            p.time=value;p.seek=true;
            if(p.propagate)for(const e of p.inputs)if(e)todo.push(e.src);
        }
    }
    function evaluate(g,seconds,manual=true){
        if(g.evaluating)fail('recursive evaluation');
        // Stop is drained by the player loop even after a synchronous
        // Evaluate. Only Play before that boundary cancels the queued stop.
        const dt=float(seconds),frameId=g.frame+=2;
        g.evaluating=true;
        const rate=!manual&&g.mode===1?S.time.timeScale:1;
        const visited=new Set(),post=[],completed=[],outputs=Array.from(g.outputs);
        function prepare(o,n,weight,parentWeight,parentSpeed,live,depth){
            if(!n.valid||visited.has(n))return;
            if(depth>256)fail('graph depth exceeded');
            visited.add(n);
            const playing=live&&n.state===1,speed=parentSpeed*n.speed,seeking=n.seek;
            if(playing){
                if(!n.seek){
                    if(n.type===audio?.clip)audio.advance(n,dt*speed);
                    else{
                        n.previous=n.time;n.time+=dt*speed;
                        if(n.time>=n.duration){n.time=n.duration;completed.push(n)}
                    }
                }
                n.seek=false;
            }
            const frame={$type:P+'FrameData',frameId,deltaTime:dt,weight,effectiveWeight:Math.fround(parentWeight*weight),
                effectiveParentDelay:0,effectiveSpeed:Math.fround(speed),effectiveParentSpeed:Math.fround(parentSpeed),
                seekOccurred:+seeking,timeHeld:0,timeLooped:0,output:handle(output,o),evaluationType:manual?0:1,
                effectivePlayState:playing?1:0};
            n.frame=frame;
            if(n.instance){
                if(playing&&n.animated)sampleParameters(n);
                if(!n.started){n.started=true;callback(n,'OnGraphStart')}
                if(n.running!==playing){
                    n.running=playing;
                    callback(n,playing?'OnBehaviourPlay':'OnBehaviourPause',frame);
                }
                if(playing&&n.valid)callback(n,'PrepareFrame',frame);
            }
            // PrepareFrame may rewire the inputs or change their weights.
            for(let i=0;i<n.inputs.length;i++){
                const edge=n.inputs[i];
                if(edge&&(n.traversal===0||i===o.port))
                    prepare(o,edge.src,n.weights[i],frame.effectiveWeight,speed,playing,depth+1);
            }
            if(n.instance&&playing)post.push([o,n,frame]);
        }
        try{
            for(const o of outputs)if(o.valid&&o.source)prepare(o,o.source,1,1,rate,true,0);
            for(const [o,n,frame] of post)if(n.valid&&o.valid&&g.valid)
                callback(n,'ProcessFrame',{...frame,evaluationType:1},o.user);
            // Output indices describe creation order. Stream evaluation
            // has an independent, stable order with a rest pose per target.
            if(outputs.length===1){
                const o=outputs[0];
                if(o.valid&&o.source&&o.type===animOut&&g.valid)S.clipPlayer.evaluate(o);
            }else if(outputs.length){
                const stack=outputs.filter(o=>o.type===animOut&&o.valid&&o.source&&o.target);
                if(stack.length){
                    const streams=new Map();
                    if(!g.defaults)g.defaults=new WeakMap();
                    stack.sort((a,b)=>a.order-b.order);
                    for(const o of stack)if(o.valid&&o.target&&g.valid){
                        let stream=streams.get(o.target);
                        if(!stream){
                            let defaults=g.defaults.get(o.target);
                            if(!defaults)g.defaults.set(o.target,defaults=Object.create(null));
                            stream={defaults,values:Object.create(null)};
                            streams.set(o.target,stream);
                        }
                        S.clipPlayer.evaluate(o,stream);
                    }
                }
            }
            if(audio){
                for(const o of outputs)if(o.valid&&o.type===audio.output)audio.evaluate(o,manual);
                for(const n of visited)if(n.type===audio.clip){n.restart=false;n.timelineStep=false}
            }
            if(g.queued?.length){
                const batch=g.queued;
                g.queued=null;
                for(const item of batch)if(g.valid)send(...item);
            }
            // IsDone changes after the callbacks for the boundary frame.
            for(const n of completed)if(n.valid&&n.time>=n.duration)n.done=true;
        }finally{g.evaluating=false}
    }
    function tick(fixed=false){
        for(const g of Array.from(graphs)){
            if(!!g.fixed!==fixed)continue;
            if(!g.valid||g.director)continue;
            // Manual mode opts out of clock advancement. It still receives
            // queued graph-stop and behaviour-pause callbacks this frame.
            if(g.playing){
                if(g.mode!==3)evaluate(g,fixed?S.time.fixedUnscaledDeltaTime:S.time.unscaledDeltaTime,false);
            }
            else if(g.stopping){
                g.stopping=false;
                // The player loop schedules a pause on the next playback
                // traversal. It keeps the last effective play state and
                // consumes one frame ID, with no evaluate/process pair.
                const stopFrame=g.frame+2;
                g.frame++;
                for(const n of g.nodes)stopCallbacks(n,stopFrame);
            }
        }
        // Unity retires handles destroyed during Update before LateUpdate.
        if(!fixed)flush();
    }
    function graphCall(op,h,args,generic){
        const [a,b,c,d]=args;
        if(op==='Create')return createGraph(a);
        if(op==='IsValid')return !!raw(h)?.valid;
        const g=graphOf(h);
        switch(op){
            case 'Destroy':return destroy(g);
            case 'Play':g.playing=true;g.stopping=false;return;
            case 'Stop':audio?.stop(g);g.stopping=g.playing||g.stopping;g.playing=false;return;
            case 'IsPlaying':return g.playing;
            case 'IsDone':return !!g.outputs.size&&Array.from(g.outputs).every(o=>!o.source||o.source.done);
            case 'Evaluate':return g.director?S.directors.advance(g.director,a??0,true):evaluate(g,a??0);
            case 'GetTimeUpdateMode':return g.mode;
            case 'SetTimeUpdateMode':g.mode=a;return;
            case 'GetResolver':return g.resolver;
            case 'SetResolver':g.resolver=a;return;
            case 'GetPlayableCount':return g.nodes.size;
            case 'GetRootPlayableCount':return roots(g).length;
            case 'GetRootPlayable':{const list=roots(g);return handle(play,list[port(list,a)])}
            case 'GetOutputCount':return g.outputs.size;
            case 'GetOutputCountByType':return Array.from(g.outputs).filter(o=>o.type===generic).length;
            case 'GetOutput':case 'GetOutputByType':{
                const list=Array.from(g.outputs).filter(o=>op==='GetOutput'||o.type===generic);
                return handle(output,list[port(list,a)]);
            }
            case 'Connect':{
                const origin=playable(a),dest=playable(c);
                if(origin.g!==g||dest.g!==g)fail('different graphs');
                return connect(origin,b,dest,d);
            }
            case 'Disconnect':case 'DestroyPlayable':case 'DestroySubgraph':{
                const n=playable(a);
                if(n.g!==g)fail('different graphs');
                if(op==='Disconnect')return disconnect(n,b);
                if(op==='DestroySubgraph')removeTree(n);else remove(n);
                return;
            }
            case 'DestroyOutput':{
                const o=destination(a);
                if(o.g!==g)fail('different graphs');
                return release(o);
            }
        }
        fail('unknown graph method '+op);
    }
    function extension(op,args){
        const [h,a,b,c,d]=args;
        if(op==='IsNull')return raw(h)===null;
        if(op==='IsValid')return !!raw(h)?.valid;
        const n=playable(h);
        switch(op){
            case 'GetGraph':return handle(graph,n.g);
            case 'Destroy':remove(n);return;
            case 'SetPlayState':n.state=a;return;
            case 'GetPlayState':return n.state;
            case 'Play':n.state=1;return;
            case 'Pause':n.state=0;return;
            case 'SetSpeed':n.speed=finite(a);return;
            case 'GetSpeed':return n.speed;
            // Unity 6.7 no longer schedules a delayed PrepareData phase.
            case 'SetLeadTime':n.lead=float(a);return;
            case 'GetLeadTime':return n.lead??0;
            case 'SetDuration':n.duration=finite(a);if(n.time>n.duration)n.done=true;return;
            case 'GetDuration':return n.duration;
            case 'SetTime':return seek(n,finite(a));
            case 'GetTime':return n.time;
            case 'GetPreviousTime':return n.previous;
            case 'SetDone':n.done=!!a;return;
            case 'IsDone':return n.done;
            case 'SetPropagateSetTime':n.propagate=!!a;return;
            case 'GetPropagateSetTime':return n.propagate;
            case 'CanChangeInputs':case 'CanSetWeights':return n.type!==A+'AnimationClipPlayable';
            case 'CanDestroy':return true;
            case 'GetInputCount':return n.inputs.length;
            case 'GetOutputCount':return n.targets.length;
            case 'SetInputCount':return resize(n,a,true);
            case 'SetOutputCount':return resize(n,a,false);
            case 'GetInput':return handle(play,n.inputs[port(n.inputs,a)]?.src);
            case 'GetOutput':return handle(play,n.targets[port(n.targets,a)]?.dst);
            case 'GetInputWeight':return n.weights[port(n.inputs,a)];
            case 'SetInputWeight':{
                const index=typeof a==='number'?a:n.inputs.findIndex(e=>e&&e.src===raw(a));
                n.weights[port(n.inputs,index)]=Math.max(0,float(b));
                return;
            }
            case 'ConnectInput':{
                const weight=Math.max(0,float(d??0));
                if(!connect(playable(b),c,n,a))fail('input already connected or cyclic');
                n.weights[a]=weight;
                return;
            }
            case 'DisconnectInput':return disconnect(n,a);
            case 'AddInput':{
                const i=n.inputs.length;
                const src=playable(a),weight=Math.max(0,float(c??0));
                if(src.g!==n.g)fail('different graphs');
                port(src.targets,b);
                resize(n,i+1,true);
                if(!connect(src,b,n,i)){resize(n,i,true);fail('input already connected or cyclic')}
                n.weights[i]=weight;
                return i;
            }
            case 'GetTraversalMode':return n.traversal;
            case 'SetTraversalMode':n.traversal=a;return;
        }
        fail('unknown extension '+op);
    }
    const listener=P+'INotificationReceiver',message=P+'INotification';
    function deliver(receiver,origin,event,context){
        if(!receiver||receiver.$dead||receiver.$node?.dead)return;
        if(receiver.$type==='Timeline.SignalReceiver')return S.directors.react(receiver,event);
        const id=S.serviceMethod(listener,receiver,'OnNotify');
        if(id==null)fail('missing notification receiver');
        return S.run(id,[receiver,origin,event,context]);
    }
    function send(o,origin,event,context){
        if(!o.valid||!event)return;
        // Capture one dispatch list. Mutations made from a callback must
        // not splice an unrelated listener out of this iteration.
        for(const receiver of o.receivers.slice())deliver(receiver,origin,event,context);
    }
    function outputExtension(op,args){
        const [h,a,b]=args;
        if(op==='IsOutputNull')return raw(h)===null;
        if(op==='IsOutputValid')return !!raw(h)?.valid;
        const o=destination(h);
        switch(op){
            case 'AddNotificationReceiver':
                if(!a)fail('null receiver');
                if(!o.receivers.includes(a))o.receivers.push(a);
                return;
            case 'GetNotificationReceivers':return o.receivers.slice();
            case 'RemoveNotificationReceiver':{
                const i=o.receivers.indexOf(a);
                if(i>=0)o.receivers.splice(i,1);
                return;
            }
            case 'PushNotification':{
                if(!b)fail('null notification');
                const q=o.g.queued||(o.g.queued=[]);
                if(q.length>=65536)fail('too many pending notifications');
                q.push([o,a,b,args[3]??null]);
                return;
            }
            case 'SetReferenceObject':o.reference=a;return;
            case 'GetReferenceObject':return o.reference;
            case 'SetUserData':o.user=a;return;
            case 'GetUserData':return o.user;
            case 'SetSourcePlayable':
                if(!raw(a)){audio?.release(o);o.source=null;return}
                if(playable(a).g!==o.g)fail('different graphs');
                if(o.source!==raw(a)){audio?.release(o);o.binding=null}
                o.source=raw(a);o.port=b??0;return;
            case 'GetSourcePlayable':return handle(play,o.source);
            case 'GetSourceInputPort':case 'GetSourceOutputPort':return o.port;
            case 'SetSourceInputPort':case 'SetSourceOutputPort':o.port=a;return;
            case 'GetWeight':return o.weight;
            case 'SetWeight':o.weight=float(a);return;
        }
        fail('unknown output method '+op);
    }
    function call(type,name,x,args,generic){
        const [a,b,c]=args;
        if(type===A+'AnimationPlayableExtensions'&&name==='SetAnimatedProperties')return parameters(playable(a),b);
        if(type===listener)return deliver(x,a,b,c);
        if(type===message){
            if(x.$type==='Timeline.SignalEmitter')return {$type:'PropertyName',$struct:true,name:x.asset?.name||''};
            return S.run(S.serviceMethod(message,x,name),[x]);
        }
        if(type===P+'AnimationPlayableUtilities')return utility(name,args);
        if(type===graph)return graphCall(name,x,args,generic);
        if(type===P+'PlayableExtensions')return extension(name,args);
        if(type===P+'PlayableOutputExtensions')return outputExtension(name,args);
        if(type===P+'FrameData'&&name.startsWith('get_'))return x[name.slice(4)];
        if(type===P+'PlayableBehaviour'){
            // Explicit calls to the engine base methods have no user body.
            // Overrides are dispatched by the registry at evaluation time.
            if(name==='Clone')return clone(x);
            return;
        }
        const isOutput=type===output||type===scriptOut||type===animOut||type===audio?.output;
        switch(name){
            case 'get_Null':return handle(type);
            case 'GetHandle':return handle(isOutput?output+'Handle':play+'Handle',raw(x));
            case 'Equals':return raw(x)===raw(a)&&!!a;
            case 'GetHashCode':return raw(x)?.id||0;
            case 'op_Equality':return raw(a)===raw(b);
            case 'op_Inequality':return raw(a)!==raw(b);
            case 'op_Implicit':return handle(isOutput?output:play,raw(a));
            case 'op_Explicit':{
                const n=raw(a);
                if(n&&(n.type!==type||type===script&&n.key!==generic))fail('invalid cast to '+type);
                return handle(type,n);
            }
            case 'Create':{
                if(!isOutput&&audio?.handles(type))return audio.call(type,name,x,args);
                const g=graphOf(a);
                if(isOutput)return handle(type,outlet(g,type,b,c));
                if(type===play)return handle(type,node(g,type,b));
                if(type===A+'AnimatorControllerPlayable'){
                    const machine=S.clipPlayer.createMachine(b),n=node(g,type);
                    n.controller=machine;machine.nodeHandle=n;controllerTree(n);
                    return handle(type,n);
                }
                if(type===A+'AnimationScriptPlayable'){
                    const job=S.animationJobs.create(generic,b);
                    const n=node(g,type,c);
                    n.job=job;
                    return handle(type,n);
                }
                if(type===A+'AnimationClipPlayable'){
                    const n=node(g,type);
                    n.clip=b;n.foot=true;n.ik=false;
                    return handle(type,n);
                }
                if(type===A+'AnimationMixerPlayable'||type===A+'AnimationLayerMixerPlayable'){
                    const n=node(g,type,b);
                    n.layers=type===A+'AnimationLayerMixerPlayable';
                    n.additive=new Set();n.single=c!==false&&c!==0;
                    return handle(type,n);
                }
                if(type===script)return handle(type,node(g,type,args.length===3?c:b,generic,args.length===3?b:null));
                break;
            }
            case 'GetPlayableType':{const n=playable(x);return n.key||n.type}
            case 'IsPlayableOfType':return (raw(x)?.key||raw(x)?.type)===generic;
            case 'GetPlayableOutputType':return destination(x).type;
            case 'IsPlayableOutputOfType':return raw(x)?.type===generic;
            case 'GetJobData':case 'SetJobData':case 'GetProcessInputs':case 'SetProcessInputs':
                return S.animationJobs.access(playable(x).job,generic,name,a);
            case 'GetBehaviour':return playable(x).instance;
            case 'GetAnimationStreamSource':return destination(x).stream;
            case 'SetAnimationStreamSource':destination(x).stream=a;return;
            case 'GetSortingOrder':return destination(x).order;
            case 'SetSortingOrder':destination(x).order=a&65535;return;
            case 'GetTarget':return destination(x).target;
            case 'SetTarget':{const o=destination(x);if(o.target!==a){audio?.release(o);o.binding=null}o.target=a;return}
            case 'GetClip':case 'SetClip':case 'GetLooped':case 'SetLooped':case 'GetStartDelay':case 'GetPauseDelay':
            case 'Seek':case 'IsChannelPlaying':case 'GetEvaluateOnSeek':case 'SetEvaluateOnSeek':
                if(audio?.handles(type))return audio.call(type,name,x,args);
                break;
            case 'GetAnimationClip':return playable(x).clip;
            case 'SetApplyFootIK':playable(x).foot=!!a;return;
            case 'GetApplyFootIK':return playable(x).foot;
            case 'SetApplyPlayableIK':playable(x).ik=!!a;return;
            case 'GetApplyPlayableIK':return playable(x).ik;
            case 'SetLayerMaskFromAvatarMask':{
                const n=playable(x);port(n.inputs,a);
                if(!b?.paths)fail('avatar mask required');
                if(!n.masks)n.masks=new Map();
                n.masks.set(a,S.clipPlayer.excludedPaths(b));
                return;
            }
            case 'IsLayerAdditive':return playable(x).additive.has(a);
            case 'SetLayerAdditive':{
                const n=playable(x);port(n.inputs,a);
                if(b)n.additive.add(a);else n.additive.delete(a);
                return;
            }
        }
        if(type===A+'AnimatorControllerPlayable'){
            const m=name==='GetParameterCount'?'get_parameterCount':name==='GetLayerCount'?'get_layerCount':name;
            return S.animation.call('Animator',m,playable(x).controller,args);
        }
        fail(type+'.'+name);
    }
    function bound(animator){
        for(const g of graphs)if(g.valid)
            for(const o of g.outputs)if(o.valid&&o.type===animOut&&o.target===animator)return true;
        return false;
    }
    return {audio,parameters,send,bound,handles,call,tick,flush,animatorGraph,syncController,bindController,unbindController,createGraph,node,outlet,handle,raw,connect,seek,destroy,evaluate,stopCallbacks};
}
