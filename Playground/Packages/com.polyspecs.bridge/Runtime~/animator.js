// Generic rig, baked Humanoid and sprite animation. State machines operate on authored
// channels only. The Unity editor resolves paths and callback method IDs.
function polyAnimation(M,S){
    const {vec,copy,v,q,color,angles,euler,qnorm,slerp,mix,clamp,mul,sub,add,scale,product,inv}=M;
    const humans=(S.doc.humanoid||S.doc.genericMotion)&&typeof polyHumanMotion!=='undefined'?polyHumanMotion(M,S):null;
    const history=S.doc.animationHistory?polyAnimationHistory(M,S,{rest,assign,tween,reveal,recordedPose}):null;
    const listeners=S.doc.stateBehaviours?polyStateBehaviours(S,hash,high):null;
    const cues=S.doc.animationEvents?polyAnimationEvents(S):null;
    const legacy=typeof polyLegacyAnimation==='function'
        ?polyLegacyAnimation(M,S,{bindClip,poseAt,assign,relative,contribute,tween,events,hasEvents,rest,reference}):null;
    const space=typeof polyBlendSpace==='function'?polyBlendSpace():null;
    const hashCache=Object.create(null);
    function hash(text){
        if(!text)return 0;
        if(hashCache[text]!==undefined)return hashCache[text];
        let crc=-1;
        function byte(b){
            crc^=b;
            for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
        }
        for(let i=0;i<text.length;i++){
            let cp=text.charCodeAt(i);
            if(cp>=0xd800&&cp<0xdc00&&i+1<text.length){
                const lo=text.charCodeAt(i+1);
                if(lo>=0xdc00&&lo<0xe000){cp=65536+((cp-0xd800)<<10)+lo-0xdc00;i++}
                else cp=0xfffd;
            }else if(cp>=0xd800&&cp<0xe000)cp=0xfffd;
            if(cp<=127)byte(cp);
            else{
                if(cp<=2047)byte(192|(cp>>6));
                else{
                    if(cp<=65535)byte(224|(cp>>12));
                    else{byte(240|(cp>>18));byte(128|((cp>>12)&63))}
                    byte(128|((cp>>6)&63));
                }
                byte(128|(cp&63));
            }
        }
        return hashCache[text]=~crc;
    }
    const mode=v=>v==='Fixed'||v==='AnimatePhysics'?1:v==='UnscaledTime'?2:0;
    function attach(n,data){
        const c=n.animator=S.attach(n,data.legacy?'Animation':'Animator');
        if(humans)humans.attach(c,data);
        c.avatar=data.avatarRef!=null?S.muscles?.avatars[data.avatarRef]||null:null;
        c.hasTransformHierarchy=!data.optimized;c.hasRootMotion=!!data.hasRootMotion;
        c.leftFeetBottomHeight=data.feet?.[0]||0;c.rightFeetBottomHeight=data.feet?.[1]||0;
        c.config=data;c.$enabled=data.enabled!==false;c.speed=data.speed===undefined?1:data.speed;
        c.culling=data.culling||0;c.rendered=false;
        c.keepOnHide=!!data.keepOnHide;c.writeOnHide=!!data.writeOnHide;
        c.hierarchy=S.active(n);
        c.mode=mode(data.mode);c.physics=!!data.physics;c.fireEvents=1;c.playing=!data.legacy||!!data.play;
        if(data.legacy&&data.clipRefs){
            const clips=data.clipRefs.map(S.clipPlayer.asset);
            c.asset={name:data.name,clips};
            c.config={...data,clips:clips.map(a=>a.$clipData)};
            return;
        }
        if(data.controller){
            c.asset=S.clipPlayer.control(data.controller);
            c.config=S.clipPlayer.machine(c.asset);
            c.machineBase=c.asset.base||c.asset;
            c.asset.bound?.add(c);
            return;
        }
        c.asset=data.unbound?null:{$type:'RuntimeAnimatorController',name:data.name,config:data,clips:data.clips.map(a=>({
            $type:'AnimationClip',$asset:true,name:a.name,length:a.time,isLooping:!!a.loop,humanMotion:a.human!=null,legacy:!!a.legacy,wrapMode:a.wrapMode||0,frameRate:a.frameRate||60,$clipData:a
        }))};
    }
    function addAnimator(n,classic=false){
        if(n.animator)throw S.exception('An Animator already exists on '+n.name);
        const data={unbound:true,enabled:true,speed:1,mode:'Normal',parameters:[],layers:[],clips:[]};
        if(classic){
            data.unbound=false;data.legacy=true;data.name=n.name;data.auto=true;
            data.layers=[{states:[],initial:-1}];
        }
        attach(n,data);
        prepare(n.animator,null);
        S.animated.add(n);
        return n.animator;
    }
    function detach(c){
        const n=c.$node;
        if(c.listeners)listeners.release(c);
        if(c.implicit)S.playables.unbindController(c.implicit);
        c.asset?.bound?.delete(c);
        if(n.animator===c){
            delete n.animator;delete n.components[c.$type];
            if(c.config.legacy)for(const h of c.states)h.$dead=true;
            S.animated.delete(n);
        }
        c.$enabled=false;c.$dead=true;
    }
    const lightKeys={planarColor:'color',planarIntensity:'intensity',planarInner:'pointLightInnerRadius',
        planarShadow:'shadowIntensity',planarSoftness:'shadowSoftness',planarOuter:'pointLightOuterRadius',planarFalloff:'falloffIntensity',planarEnabled:'$enabled'};
    const lamps={lampColor:'color',lampPower:'intensity',lampRange:'range',lampAngle:'angle',lampInner:'inner',lampKelvin:'temperature',lampEnabled:'enabled'};
    const lenses={cineSize:'OrthographicSize',cineFov:'FieldOfView',cineDutch:'Dutch'};
    // Keep each serialized subproperty independent. A clip that keys Y
    // must not restore X when UI layout or a script changes it mid-blend.
    function propertyChannel(n,key){
        const [kind,a,b,d]=key.split(':');
        if(kind==='panel')return S.toolkit?.clips?.channel(n,key.slice(6));
        if(kind==='block')return value=>S.visual.animation(n,a,b,d,value);
        if(kind==='rect')return value=>{
            if(!S.layout||!n.ui||!n.rect)return 0;
            const pos=S.layout.rect(n,'get_'+a,[]);
            if(value===undefined)return pos[b];
            if(pos[b]!==value){
                pos[b]=value;
                S.layout.rect(n,'set_'+a,[pos]);
                S.layout.reapply(n);
            }
        };
        if(kind==='canvas')return value=>{
            if(value===undefined)return n.ui?.group?.alpha??1;
            if(n.ui?.group)n.ui.group.alpha=clamp(value);
        };
        if(kind==='collider'){
            const [member,axis]=d.split('.');
            return value=>{
                const target=S.component(n,b);
                if(!target?.shape||target.$dead)return 0;
                const current=S.call(b,'get_'+member,target,[]);
                const scalar=axis?current[axis]:current;
                if(value===undefined)return scalar;
                if(a==='d')value=Math.round(value);
                if(value===scalar)return;
                // Always round-trip the current vector. Unkeyed axes
                // can be animated independently or written by scripts.
                if(axis){current[axis]=value;value=current}
                S.call(b,'set_'+member,target,[value]);
            };
        }
        if(kind==='field'){
            const path=d.split('.'),leaf=path.pop();
            return value=>{
                let obj=S.component(n,b);
                for(const segment of path){
                    if(!obj||!Object.prototype.hasOwnProperty.call(obj,segment))return 0;
                    obj=obj[segment];
                }
                if(!obj||!Object.prototype.hasOwnProperty.call(obj,leaf))return 0;
                if(value===undefined)return +obj[leaf]||0;
                obj[leaf]=a==='b'?value!==0:a==='i'?Math.round(value)|0:value;
            };
        }
        if(kind==='ps')return value=>{
            const c=n.fx?.cfg;
            if(!c)return 0;
            const raw=c[a],min=b==='min';
            if(a==='tint'){
                const paint=Array.isArray(raw)?!min&&raw:raw?.[min?'a':'b'];
                if(!Array.isArray(paint))return 0;
                const index='rgba'.indexOf(d);
                if(value===undefined)return paint[index];
                paint[index]=value;
            }else if(Array.isArray(raw)){
                if(value===undefined)return raw[min?0:1];
                raw[min?0:1]=value;
            }else if(!min&&raw!=null){
                if(value===undefined)return typeof raw==='number'?raw:raw.factor;
                if(typeof raw==='number')c[a]=value;
                else raw.factor=value;
            }else return 0;
        };
        return null;
    }
    function rest(n,key){
        if(lamps[key])return copy(n.light?.[lamps[key]]??(key==='lampColor'?color():0));
        if(key.startsWith('tint:')||key.startsWith('scalar:')){
            const part=n.parts?.[0],name=key.slice(key.indexOf(':')+1);
            const base=part?S.visual.property(part,name):null;
            return copy(base??(key.startsWith('tint:')?color(0,0,0,1):0));
        }
        if(lightKeys[key])return copy(n.light2D?.[lightKeys[key]]??(key==='planarColor'?color():0));
        if(lenses[key])return n.cameraRig?.virtual?.Lens[lenses[key]]||0;
        if(key==='color')return copy(n.label?n.label.color:n.parts&&n.parts.length?n.parts[0].color:color());
        if(key==='ikSolverWeight'||key==='ikManagerWeight')return n[key.slice(0,-6)]?.weight||0;
        if(key==='ikFlip')return +!!n.ikSolver?.flip;
        if(key.startsWith('cw:'))return n.components['Animations.'+key.slice(3)]?.weight||0;
        if(key==='groupOrder')return n.group?.order||0;
        if(key==='groupEnabled')return +!!n.group?.$enabled;
        if(key==='groupRoot')return +!!n.group?.root;
        if(key.startsWith('blend:'))return n.morph?.weights[+key.slice(6)]||0;
        if(key==='imageSprite')return n.ui?.sprite??-1;
        if(key==='imageFill')return n.ui?.fill??1;
        if(key==='sprite')return n.sprite?n.sprite.index:-1;
        if(key==='active'||key==='visible'||key==='flipX'||key==='flipY')return +!!n[key];
        return copy(n[key]);
    }
    function assign(prop,value){
        const n=prop.n,k=prop.key;
        if(n.dead)return;
        if(prop.channel){prop.channel(value);return}
        if(k.startsWith('blend:')){S.morphs?.set(n,+k.slice(6),value);return}
        if(k==='order'){n.order=Math.round(value);return}
        if(k==='ikFlip'){if(n.ikSolver)n.ikSolver.flip=!!value;return}
        if(k.startsWith('cw:')){const c=n.components['Animations.'+k.slice(3)];if(c)c.weight=clamp(value);return}
        if(k==='groupOrder'){if(n.group)n.group.order=Math.round(value);return}
        if(k==='groupEnabled'){if(n.group)n.group.$enabled=!!value;return}
        if(k==='groupRoot'){if(n.group)n.group.root=!!value;return}
        if(lamps[k]){
            if(n.light)n.light[lamps[k]]=k==='lampEnabled'?!!value:copy(value);
            return;
        }
        if(k.startsWith('tint:')||k.startsWith('scalar:')){
            const name=k.slice(k.indexOf(':')+1);
            if(n.parts)for(const p of n.parts)S.visual.property(p,name,value);
            return;
        }
        if(lightKeys[k]){
            if(n.light2D)n.light2D[lightKeys[k]]=k==='planarEnabled'?!!value:copy(value);
            return;
        }
        if(lenses[k]){
            if(n.cameraRig?.virtual)n.cameraRig.virtual.Lens[lenses[k]]=value;
            return;
        }
        if(k==='active'){if(n.active!==!!value)S.enable(n,!!value);return}
        if(k==='ikSolverWeight'||k==='ikManagerWeight'){const solver=n[k.slice(0,-6)];if(solver)solver.weight=value;return}
        if(k==='spriteHash'){if(n.spriteHash!==value&&n.resolver?.$enabled)S.libraries.resolve(n,value);return}
        if(k==='imageSprite'){S.ui?.pictures?.assign(n,S.visual.sprites[value]);return}
        if(k==='imageFill'){if(n.ui)n.ui.fill=clamp(value);return}
        if(k==='sprite'){if(n.parts)S.visual.sprite(n,value);return}
        if(k==='color'){
            if(n.label)n.label.color=copy(value);
            else if(n.parts&&n.parts.length)n.parts[0].color=copy(value);
        }else if(k==='p'||k==='s'||k==='q')n[k]=copy(value);
        else n[k]=!!value;
    }
    function sampleValue(track,t,seconds){
        const keys=track.values;
        if(track.curve)return S.curves.evaluate(track.curve,seconds);
        if(track.times){
            const times=track.times;
            let low=0,high=times.length;
            // Both the clip clock and authored key times are Singles in
            // Unity. Decimal JSON and JS doubles otherwise leave a sprite
            // on the preceding key at a shared sample boundary.
            const clock=Math.fround(seconds);
            while(low+1<high){const mid=(low+high)>>1;if(Math.fround(times[mid])<=clock)low=mid;else high=mid}
            let sample=keys[low];
            if(track.tangents&&high<keys.length&&seconds>times[low]){
                const span=times[high]-times[low],f=clamp((seconds-times[low])/span);
                const m0=track.tangents[low*2+1]*span,m1=track.tangents[high*2]*span;
                const f2=f*f,f3=f2*f;
                sample=(2*f3-3*f2+1)*sample+(f3-2*f2+f)*m0+(-2*f3+3*f2)*keys[high]+(f3-f2)*m1;
            }
            return sample;
        }
        if(keys.length===1)return keys[0];
        const pos=clamp(t)*(keys.length-1),index=Math.floor(pos);
        return mix(keys[index],keys[Math.min(index+1,keys.length-1)],pos-index);
    }
    function sampleRange(track,window,seconds){
        const {start,stop,frame,duration,prior}=window;
        const read=x=>prior?sampleRange(track,prior,x):sampleValue(track,duration>0?x/duration:0,x);
        const pos=Math.max(0,seconds)+start;
        if(pos<=stop||!frame)return read(Math.min(pos,stop));
        const u=clamp((pos-stop)/frame);
        if(u>=1)return read(start);
        const a=read(stop);
        if(track.times&&!track.tangents)return a;
        const b=read(start);
        return mix(a,b,u*u*(3-2*u));
    }
    function poseAt(clip,t,excluded,flags=0,baseline=false,seconds=t*Math.fround(clip.time)){
        const pose=Object.create(null);
        for(const channel of clip.groups){
            const p=channel.prop;
            if(p.parameter==null&&excluded[p.n.id])continue;
            if(channel.extracted&&!baseline&&(clip.rig.rootMotion||clip.rig.trackRoot)){
                pose[p.id]=humans.key(channel.extracted,t,p.key==='q');
                continue;
            }
            if(channel.human){pose[p.id]=humans.pose(clip,channel,t,flags);continue}
            let value=channel.euler?angles(p.rest):copy(p.rest);
            for(const track of channel.tracks){
                const sample=baseline&&track.reference!=null?track.reference:
                    track.window?sampleRange(track,track.window,seconds):sampleValue(track,t,seconds);
                if(track.axis)value[track.axis]=sample;
                else value=sample;
            }
            if(channel.euler)value=euler(value);
            else if(p.key==='q')value=qnorm(value);
            if(channel.loopCorrection&&!baseline){
                // Loop Pose is relative to the motion basis. Apply the
                // residual in joint space; pre-multiplication swings the
                // entire chain through its parent's coordinate system.
                if(t>0)value=contribute(p,value,channel.loopCorrection,clamp(t));
            }
            pose[p.id]=value;
        }
        return pose;
    }
    function prepare(c,remap,keep=false){
        if(history)c.history=null;
        if(!keep&&c.implicit)S.playables.unbindController(c.implicit);
        const d=c.config;
        const local=id=>remap&&remap[id]||id;
        c.remap=remap;
        c.parameters=Object.create(null);c.keys=Object.create(null);c.props=Object.create(null);c.controlled=null;
        for(const p of d.parameters){c.parameters[p.name]=p.value;c.keys[p.hash]=p.name}
        if(c.motion)humans.prepare(c);
        c.clips=d.clips.map(raw=>bindClip(raw,c,local));
        if(d.legacy)return legacy.prepare(c,d);
        c.layers=d.layers.map((layer,i)=>{
            const props=Object.create(null),excluded=Object.create(null);
            for(const id of layer.excluded||[]){
                const key=typeof id==='string'?(c.$node?.poseRig?.paths[id]||S.find(id,c.$node))?.id:local(id);
                if(key!=null)excluded[key]=true;
            }
            if(c.human&&layer.bodyMask)humans.mask(c.human,c.$node,layer.bodyMask,id=>excluded[id]=true);
            function collect(motion){
                if(typeof motion==='number'){
                    const clip=c.clips[motion];
                    if(clip)for(const g of clip.groups)if(g.prop.parameter!=null||!excluded[g.prop.n.id])props[g.prop.id]=g.prop;
                }else if(motion)for(const child of motion.children)collect(child.motion);
            }
            for(const state of layer.states)collect(state.motion);
            return {layer,index:i,excluded,props:Object.values(props),weight:layer.weight,
                current:layer.states[layer.initial]?entry(layer.states[layer.initial],layer.initial):null,blend:null};
        });
        c.pendingLayers=c.hiddenPose=null;
        c.deferTransforms=!c.human&&c.layers.every(l=>
            l.props.every(p=>p.key==='p'||p.key==='q'||p.key==='s'));
        if(listeners)listeners.prepare(c,keep);
    }
    // A curve contains no instance-specific state. A separate binding is
    // needed for the target transform, but all instances of the controller
    // can read the same immutable channel samples.
    const curveCache=new WeakMap();
    function bindClip(raw,c,local=id=>id){
        const groups=Object.create(null);
        for(const track of raw.tracks){
            const target=track.path!=null?c.$node&&(c.$node.poseRig?.paths[track.path]||S.find(track.path,c.$node)):S.map[local(track.id)];
            const n=target?.socket&&!/^(p|q|s|euler)\./.test(track.key)?target.socket:target;
            if(!n)continue;
            // These are controller inputs, not Transform properties. An unbound
            // clip or a clip with an unknown parameter has no such output.
            if(track.key.startsWith('param:')){
                const name=track.key.slice(6),decl=c.config?.parameters.find(p=>p.name===name);
                if(!decl||!c.$node)continue;
                (c.controlled||(c.controlled=new Set())).add(name);
                if(decl.type!=='Float')continue;
                const id=c.$node.id+'_'+track.key;
                const prop=c.props[id]||(c.props[id]={id,n:c.$node,key:track.key,parameter:name,rest:decl.value});
                groups[id]={prop,tracks:[track]};
                continue;
            }
            if(track.key.includes(':')){
                const id=n.id+'_'+track.key;
                let prop=c.props[id];
                const channel=prop?.channel||propertyChannel(n,track.key);
                if(channel){
                    // Capture collider defaults as soon as the Animator
                    // binds. SampleAnimation can change them before the
                    // first state update. Child scripts, by contrast, may
                    // still be waiting for their serialized fields.
                    if(!prop)prop=c.props[id]={id,n,channel,key:track.key,
                        baseline:track.key.startsWith('collider:')?channel():undefined,
                        discrete:/^(?:field:[bi]|collider:d):/.test(track.key)||track.key.startsWith('panel:')&&track.key.endsWith('.unit'),
                        get rest(){return this.baseline??(this.baseline=channel())},
                        set rest(value){this.baseline=value}};
                    groups[id]={prop,tracks:[track]};
                    continue;
                }
            }
            let [kind,axis]=track.key.split('.');
            if(track.key.startsWith('blendName:')){
                const index=n.morph?.mesh.names?.indexOf(track.key.slice(10))??-1;
                if(index<0)continue;
                kind='blend:'+index;axis=undefined;
            }
            const key=kind==='e'?'q':kind;
            const id=n.id+'_'+key;
            const prop=c.props[id]||(c.props[id]={id,n,key,rest:rest(n,key)});
            const group=groups[id]||(groups[id]={prop,euler:kind==='e',tracks:[]});
            let sample=curveCache.get(track);
            if(!sample){
                sample={axis,window:track.window,curve:track.curve,times:track.times,values:track.values,tangents:track.tangents,reference:track.reference};
                curveCache.set(track,sample);
            }
            group.tracks.push(sample);
        }
        if(raw.loopPose){
            const channels=Object.values(groups).filter(g=>['p','q','s'].includes(g.prop.key)&&g.prop.n);
            const sample={groups:channels,time:raw.time};
            const a=poseAt(sample,0,{}),b=poseAt(sample,1,{});
            for(const group of channels){
                const {key,id}=group.prop;
                group.loopCorrection=key==='q'?qnorm(product(inv(b[id]),a[id])):sub(a[id],b[id]);
            }
        }
        const rig=c.$node?.animator;
        const variant=S.doc.motionBases?.[raw.motionRoot?.id]?.[rig?.config?.avatarRef];
        if(variant){
            for(const item of variant.channels){
                const n=c.$node.poseRig?.paths[item.path]||S.find(item.path,c.$node);
                if(!n)continue;
                for(const key of ['p','q']){
                    if(!item[key])continue;
                    const id=n.id+'_'+key;
                    const prop=c.props[id]||(c.props[id]={id,n,key,rest:rest(n,key)});
                    const channel=groups[id]||(groups[id]={prop,tracks:[]});
                    channel.extracted=item[key];
                }
            }
        }
        const human=raw.human!=null&&humans?humans.bind(c,raw,groups):null;
        return {groups:Object.values(groups),revision:raw.revision,time:raw.time,loop:raw.loop,events:raw.events||[],eventTrack:cues?.timeline(raw),human,rig,motionRoot:variant?{...raw.motionRoot,p:variant.p,q:variant.q}:raw.motionRoot};
    }
    function entry(state,id,t=0){return {state,id,t,first:true}}
    function key(c,id){return typeof id==='number'?c.keys[id]:id}
    function get(c,id){return c.parameters[key(c,id)]||0}
    function set(c,id,value){const k=key(c,id);if(k!==undefined&&k in c.parameters&&!c.controlled?.has(k))c.parameters[k]=value}
    function motion(c,data,out,weight=1,speed=1,offset=0,mirror=0){
        if(!weight)return;
        if(typeof data==='number'){
            if(c.clips[data])out.push({clip:c.clips[data],index:data,weight,speed,offset,mirror});
            return;
        }
        const children=data.children,count=children.length;
        if(!count)return;
        const x=get(c,data.x),y=get(c,data.y),weights=new Array(count).fill(0);
        if(data.type==='Simple1D'){
            if(count===1||x<=children[0].threshold)weights[0]=1;
            else if(x>=children[count-1].threshold)weights[count-1]=1;
            else for(let i=1;i<count;i++)if(x<=children[i].threshold){
                const lo=children[i-1].threshold,hi=children[i].threshold;
                weights[i]=hi===lo?1:clamp((x-lo)/(hi-lo));weights[i-1]=1-weights[i];break;
            }
        }else if(data.type==='Direct'){
            let total=0;
            for(let i=0;i<count;i++){
                weights[i]=Math.max(0,get(c,children[i].direct));
                total+=weights[i];
            }
            // Normalize Blend Values caps a sum above one. Below one
            // Unity fills the remaining influence with the default pose.
            if(data.normalize&&total>1)for(let i=0;i<count;i++)weights[i]/=total;
        }else space(data,x,y,weights);
        for(let i=0;i<count;i++){
            const child=children[i];
            if(weights[i])motion(c,child.motion,out,weight*weights[i],speed*child.speed,offset+child.offset,mirror^(child.mirror?2:0));
        }
    }
    function sample(c,item){
        const state=item.state,clips=[];
        motion(c,state.motion,clips);
        const influence=clips.length?clips.reduce((sum,x)=>sum+x.weight,0):0;
        const length=influence>0?clips.reduce((total,x)=>total+x.clip.time*x.weight/Math.max(1e-7,Math.abs(x.speed)),0)/Math.min(1,influence)||1:1;
        const loop=state.loop!==undefined?state.loop:clips.some(x=>x.clip.loop);
        const mult=state.speedParam?get(c,state.speedParam):1;
        const phase=state.cycleParam?get(c,state.cycleParam):state.cycle||0;
        const speed=state.speed*mult;
        return {state,clips,length,loop,speed,mult,phase,influence:Math.abs(influence-1)<1e-7?1:influence};
    }
    function high(c,s,data=sample(c,s)){
        const state=s.state;
        return {$type:'AnimatorStateInfo',$struct:true,nameHash:hash(state.name),name:state.name,full:state.full,tag:state.tag||'',shortNameHash:hash(state.name),fullPathHash:hash(state.full),tagHash:hash(state.tag),
            normalizedTime:s.t,length:data.length/Math.abs(c.speed*data.speed),speed:state.speed,speedMultiplier:data.mult,loop:+data.loop};
    }
    // A clip contributes a delta from its own reference, never a delta from
    // the previous frame. Resolve each child before blending a motion tree.
    function reference(clip,flags){
        const poses=clip.baselines||(clip.baselines=[]);
        return poses[flags]||(poses[flags]=poseAt(clip,0,{},flags,true));
    }
    function relative(prop,value,base){
        if(prop.key==='q')return qnorm(product(inv(base),value));
        if(prop.key==='p'||prop.key==='s')return sub(value,base);
        if(value?.r!=null)return color(value.r-base.r,value.g-base.g,value.b-base.b,value.a-base.a);
        if(continuous(prop))return value-base;
        return value;
    }
    function contribute(prop,base,d,weight){
        if(prop.key==='q'){
            // Unity scales the imaginary part, then composes and renormalizes.
            return qnorm(product(base,q(d.x*weight,d.y*weight,d.z*weight,d.w)));
        }
        if(prop.key==='p'||prop.key==='s')return add(base,scale(d,weight));
        if(d?.r!=null)return color(base.r+weight*d.r,base.g+weight*d.g,base.b+weight*d.b,base.a+weight*d.a);
        if(continuous(prop))return base+weight*d;
        return tween(prop,base,d,weight);
    }
    function continuous(prop){
        if(prop.channel)return !prop.discrete;
        return prop.parameter!=null||prop.key.startsWith('blend:')||prop.key==='imageFill'||prop.key.startsWith('cw:')||
            prop.key==='ikSolverWeight'||prop.key==='ikManagerWeight'||lenses[prop.key]||
            prop.key.startsWith('scalar:')||lamps[prop.key]&&prop.key!=='lampColor'&&prop.key!=='lampEnabled'||
            lightKeys[prop.key]&&prop.key!=='planarColor'&&prop.key!=='planarEnabled';
    }
    function tween(prop,a,b,t){
        if(a===undefined||t>=1)return b;
        if(b===undefined||t<=0)return a;
        if(continuous(prop))return mix(a,b,t);
        if(prop.key==='q')return slerp(a,b,t,true);
        if(prop.key==='p'||prop.key==='s')return add(a,scale(sub(b,a),t));
        if(prop.key==='color'||prop.key==='planarColor'||prop.key==='lampColor'||prop.key.startsWith('tint:'))return M.tint('Lerp',[a,b,t]);
        return t<.5?a:b;
    }
    function hasEvents(k){
        return k.eventTrack?(k.eventTrack.values??k.eventTrack.authored).length:k.events.length;
    }
    function events(c,k,from,to,loop,first,exit=Infinity,context=null){
        // A cut on a loop seam owns the outgoing end but not the next
        // zero. Accept the same single-precision crossing as transition().
        if(exit!==Infinity)to=exit;
        if(!c.fireEvents||!hasEvents(k)||k.time<=0)return;
        if(!Number.isFinite(from)||!Number.isFinite(to))throw S.exception('Invalid animation time');
        // The duration and each event time are Unity floats. A short JSON
        // spelling such as 0.4 may parse below its binary32 event time.
        // Compare both on the same clock, including after a script edit.
        const duration=Math.fround(k.time);
        const markAt=evt=>Math.fround(evt.time)/duration;
        const rows=k.eventTrack?cues.read(k.eventTrack):k.events;
        function fire(evt){
            if(evt.method!=null){
                // A bound call in a previously compiled clip.
                const receiver=S.component(c.$node,evt.type);
                if(receiver&&!receiver.$dead)S.run(evt.method,[receiver,...evt.args]);
            }else cues.deliver(c,evt,context);
        }
        const start=loop?Math.floor(from):0;
        const last=loop?Math.min(Math.floor(to),Math.ceil(exit)-1):0;
        if(!Number.isSafeInteger(start)||!Number.isSafeInteger(last))
            throw S.exception('Animation time outside the integer loop range');
        if(to<from){
            for(let cycle=start;cycle>=last;cycle--){
                if(cycle!==start)S.step(rows.length);
                for(let i=rows.length-1;i>=0;i--){
                    const evt=rows[i],mark=cycle+markAt(evt);
                    if(mark<to-1e-8||mark>from+1e-8||!first&&mark>=from-1e-8)continue;
                    fire(evt);
                }
            }
            return;
        }
        for(let cycle=start;cycle<=last;cycle++){
            if(cycle!==start)S.step(rows.length);
            for(const evt of rows){
                const mark=cycle+markAt(evt);
                if(mark>to+1e-8||mark<from-1e-8||!first&&mark<=from+1e-8)continue;
                fire(evt);
            }
        }
    }
    const phaseFloat=new Float32Array(1),phaseBits=new Uint32Array(phaseFloat.buffer);
    // For normalized Animator states the 6.7 player samples at the
    // first representable phase that reaches the Single clip time.
    // Rounding a phase up unconditionally would switch adjacent sprites
    // early. Direct SampleAnimation and Playable times are already seconds.
    function stateSeconds(duration,normalized){
        duration=Math.fround(duration);
        const phase=Math.fround(normalized),seconds=phase*duration;
        if(Math.fround(seconds)<=seconds||!(phase>=0&&phase<1))return Math.fround(seconds);
        phaseFloat[0]=phase;
        phaseBits[0]++;
        return Math.fround(phaseFloat[0]*duration);
    }
    function blendClip(l,pose,k,normalized,flags,weight,write){
        const seconds=stateSeconds(k.clip.time,normalized);
        const frame=poseAt(k.clip,normalized,l.excluded,flags,false,seconds);
        const base=l.layer.additive?reference(k.clip,flags):null;
        for(const p of l.props){
            let a=pose[p.id],b=frame[p.id];
            if(base&&b!==undefined)b=relative(p,b,base[p.id]);
            if(b===undefined&&write)b=base?relative(p,p.rest,p.rest):p.rest;
            if(b!==undefined)pose[p.id]=tween(p,a,b,weight);
        }
    }
    function defaults(l,pose,write,influence){
        if(!write&&influence===1)return;
        for(const p of l.props){
            const a=pose[p.id];
            if(a===undefined){
                if(write)pose[p.id]=l.layer.additive?relative(p,p.rest,p.rest):p.rest;
                continue;
            }
            if(influence===1)continue;
            if(influence<1){
                const base=l.layer.additive?relative(p,p.rest,p.rest):p.rest;
                pose[p.id]=tween(p,base,a,influence);
            }else if(p.key==='p'||p.key==='s')pose[p.id]=scale(a,influence);
            else if(a?.r!=null)pose[p.id]=color(a.r*influence,a.g*influence,a.b*influence,a.a*influence);
            else if(continuous(p))pose[p.id]=a*influence;
        }
    }
    function resolvePose(l,sample){
        const pose=sample.pose=Object.create(null);
        for(const k of sample.data.clips)blendClip(l,pose,k,k.sampleTime,k.flags,k.share,sample.write);
        defaults(l,pose,sample.write,sample.data.influence);
    }
    // Offscreen controllers still run transitions, root motion, events and
    // callbacks every step. A transform-only rig can retain the final clip
    // times and weights until a camera asks for its pose. Never resample
    // controller parameters or repeat gameplay when revealing a rig.
    function reveal(c){
        const layers=c.pendingLayers;
        if(!layers)return;
        c.pendingLayers=null;
        const lower=c.layers.length>1?Object.create(null):null;
        for(const {l,a,b,fraction,weight} of layers){
            if(!a.pose)resolvePose(l,a);
            if(b&&!b.pose)resolvePose(l,b);
            applyLayer(c,l,a,b,fraction,c.hiddenPose,lower,weight);
        }
    }
    // Playback interpolates the controller clocks and weights before
    // sampling the clips. Interpolating two already blended poses loses
    // the curvature of a cross-fade, even when both clips are linear.
    function recordedPose(c){
        const result=Object.create(null),lower=c.layers.length>1?Object.create(null):null;
        for(const l of c.layers){
            if(!l.current)continue;
            const sampleAt=entry=>advance(c,l,entry,0,false,true);
            const transition=l.blend;
            const a=transition?.frozen?{pose:transition.frozen}:sampleAt(l.current);
            const b=transition?sampleAt(transition.target):null;
            applyLayer(c,l,a,b,clamp(transition?.progress||0),result,lower,l.weight);
        }
        return result;
    }
    function advance(c,l,item,dt,defer,replay=false){
        const data=sample(c,item),state=item.state;
        let from=item.t;
        const pose=defer?null:Object.create(null);
        const seek=item.seek,lead=seek&&item===l.blend?.target?dt:0;
        if(seek){dt=0;item.seek=false}
        const rate=Math.fround(Math.fround(dt)*Math.fround(data.speed));
        if(!replay)item.t=state.timeParam?get(c,state.timeParam):Math.fround(from+Math.fround(rate/Math.fround(data.length)));
        const t=item.t+data.phase;
        let sum=0,delta=null;
        for(const k of data.clips){
            const u=t*(k.speed<0?-1:1)+k.offset;
            const normalized=data.loop?u-Math.floor(u):clamp(u);
            const flags=(state.poseFlags||0)^k.mirror^(state.mirrorParam&&get(c,state.mirrorParam)?2:0);
            sum+=k.weight;
            if(defer){
                k.sampleTime=normalized;k.flags=flags;k.share=k.weight/sum;
            }else blendClip(l,pose,k,normalized,flags,k.weight/sum,state.write);
            if(c.motion&&!replay){
                if(S.doc.motionTargets)k.flags=flags;
                // A scripted transition seeks the target pose. Its contribution
                // to root motion still has a previous sample one tick earlier.
                const prior=lead&&k.clip.human?from-lead*data.speed/data.length:from;
                const start=(prior+data.phase)*(k.speed<0?-1:1)+k.offset;
                delta=humans.blend(delta,humans.step(k.clip,flags,start,u,data.loop),k.weight/sum);
            }
        }
        if(!defer)defaults(l,pose,state.write,data.influence);
        if(!replay&&c.fireEvents&&data.clips.some(k=>hasEvents(k.clip))){
            const tr=item===l.current&&!l.blend?transition(c,l,{from,to:item.t,data}):null;
            // An immediate cut on entry skips the unseen source pose.
            const cut=tr&&tr.duration<=1e-7&&tr.threshold>0?tr.threshold:Infinity;
            if(!item.first||cut===Infinity){
                let stateInfo=null;
                const base=c.asset?.base||c.asset;
                const blend=l.blend;
                const delta=blend?.initial??dt;
                const fraction=blend?clamp(Math.fround(blend.progress+Math.fround(Math.abs(delta)/blend.duration))):0;
                for(const k of data.clips){
                    if(!hasEvents(k.clip))continue;
                    const original=base?.clips[k.index];
                    const asset=c.asset?.changes?.get(original)||original;
                    const weight=k.weight*(blend?.target===item?fraction:1-fraction);
                    const source=cues&&({
                        state:stateInfo||(stateInfo=high(c,item,data)),
                        info:cues.clipInfo(asset,weight)
                    });
                    const direction=k.speed<0?-1:1;
                    const start=(from+data.phase)*direction+k.offset;
                    const stop=t*direction+k.offset;
                    const exit=cut===Infinity?cut:(cut+data.phase)*direction+k.offset;
                    events(c,k.clip,start,stop,data.loop,item.first,exit,source);
                }
            }
        }
        item.first=false;
        return {pose,from,to:item.t,data,delta,write:state.write,owner:item,seek};
    }
    function condition(c,op){
        const [name,mode,threshold]=op,value=get(c,name);
        switch(mode){
            case 'If':return !!value;
            case 'IfNot':return !value;
            case 'Greater':return value>threshold;
            case 'Less':return value<threshold;
            case 'Equals':return value===threshold;
            case 'NotEqual':return value!==threshold;
            default:return false;
        }
    }
    function stateIndex(layer,name){
        const id=typeof name==='string'?hash(name):name;
        return layer.states.findIndex(state=>hash(state.full)===id||hash(state.name)===id);
    }
    function transitionInfo(layer){
        const blend=layer?.blend;
        const tr=blend?.source;
        // Unity hashes the Entry path of an Any State transition, but
        // exposes AnyState in its short name. Scripted fades have no name.
        const any=!!tr&&layer.layer.any.includes(tr);
        const target=blend?.target.state,from=blend?.origin?.state||layer?.current?.state;
        const short=tr&&!blend.explicit?(any?'AnyState':from.name)+' -> '+target.name:'';
        const full=tr&&!blend.explicit?(any?'Entry':from.full)+' -> '+target.full:'';
        return {$type:'AnimatorTransitionInfo',$struct:true,
            duration:tr?.duration||0,durationUnit:tr?.fixed?0:1,normalizedTime:blend?.progress||0,
            anyState:+(any||!!blend?.explicit),fullPathHash:hash(full),nameHash:hash(short),userNameHash:hash(tr?.name)};
    }
    function fade(l,newId,duration,offset=0,transition=0,initial=0,explicit=false,source=null){
        const state=l.layer.states[newId];if(!state)return;
        const target=entry(state,newId,offset);target.seek=explicit;
        if(duration<=1e-7||!l.current){l.current=target;l.blend=null}
        else l.blend={target,duration,progress:clamp(transition),initial,explicit,source};
    }
    // Entry and exit edges contribute conditions, but the initiating
    // transition owns the blend. Don't consume a trigger until the entire
    // path has resolved to a state. An entry/exit cycle is not a valid path.
    function route(c,l,tr){
        const branches=l.layer.branches,seen=new Set(),messages=[],guards=[];
        let edge=tr;
        while(edge&&edge.to==null){
            const enter=edge.enter!=null,id=enter?edge.enter:edge.leave;
            const branch=branches?.[id],key=id*2+(enter?1:0);
            if(!branch||seen.has(key))return null;
            seen.add(key);messages.push([id,enter]);
            const choices=enter?branch.entry:branch.exits;
            edge=choices?.find(t=>t.conditions.every(test=>condition(c,test)));
            if(edge)guards.push(...edge.conditions);
            else if(enter)edge={to:branch.initial};
            else if(branch.parent<0)edge={enter:0};
            else return null;
        }
        return l.layer.states[edge?.to]?{id:edge.to,messages,guards}:null;
    }
    function transition(c,l,previous,next=null){
        const active=l.blend?.source;
        const any=l.layer.any;
        const order=active?.interrupt;
        if(next&&(!order||order==='None'))return null;
        const stop=active&&active.ordered!==false;
        // Any State has first refusal. A match with the current edge ends
        // ordered lookup even when its old condition has already cleared.
        function scan(edges,state,span,isAny){
            const {from,to,data}=span;
            for(const tr of edges){
                const same=active===tr;
                if(same&&(!isAny||!tr.self)){
                    if(stop)return false;
                    continue;
                }
                let overshoot=0,threshold=-1;
                if(tr.exit>=0){
                    threshold=tr.exit>=1?tr.exit:tr.exit+Math.max(0,Math.floor(to-tr.exit+1e-7));
                    // An exit at phase zero crosses at the next cycle
                    // boundary. Entering a state at zero is not a crossing.
                    if(from>=threshold-1e-7||to<threshold-1e-7)continue;
                    overshoot=Math.max(0,(to-threshold)*data.length/Math.max(1e-6,data.speed));
                }
                if(!tr.conditions.every(test=>condition(c,test))){
                    if(same&&stop)return false;
                    continue;
                }
                const path=tr.to==null?route(c,l,tr):null;
                const id=path?.id??tr.to;
                if(id==null||isAny&&!tr.self&&(id===state.id||id===l.blend?.target.id)){
                    if(same&&stop)return false;
                    continue;
                }
                return {tr,path,state,threshold,overshoot,duration:tr.fixed?tr.duration:tr.duration*data.length};
            }
            return null;
        }
        const global=scan(any,l.current,previous,true);
        if(global!==null)return global;
        const source=()=>scan(l.current.state.transitions,l.current,previous,false);
        if(!next)return source();
        const target=l.blend.target,destination=()=>scan(target.state.transitions,target,next,false);
        switch(order){
            case 'Source':return source();
            case 'Destination':return destination();
            case 'SourceThenDestination':return source()??destination();
            case 'DestinationThenSource':return destination()??source();
            default:return null;
        }
    }
    function beginTransition(c,l,candidate){
        const {tr,path,overshoot,duration}=candidate;
        l.route=path?.messages;
        for(const [name] of path?tr.conditions.concat(path.guards):tr.conditions)
            if(c.config.parameters.some(x=>x.name===name&&x.type==='Trigger'))set(c,name,0);
        fade(l,path?.id??tr.to,duration,tr.offset,0,overshoot,false,tr);
    }
    // A cascade of interruptions still holds one local pose per layer.
    // Cache the result before applying additive or layer weights. Retaining
    // the sampled states here would replay old events and moving roots.
    function snapshot(c,l,a,b,fraction){
        if(!a.pose)resolvePose(l,a);
        if(!b.pose)resolvePose(l,b);
        const pose=Object.create(null);
        for(const p of l.props){
            const av=a.pose[p.id],bv=b.pose[p.id];
            if(av===undefined&&bv===undefined)continue;
            const basis=l.layer.additive?relative(p,p.rest,p.rest):p.parameter!=null?c.parameters[p.parameter]:p.channel?p.channel():rest(p.n,p.key);
            const start=av??basis;
            pose[p.id]=tween(p,start,bv??(p.parameter!=null||l.layer.additive?basis:start),fraction);
        }
        return pose;
    }
    function applyLayer(c,l,a,b,fraction,out,lower,weight){
        for(const p of l.props){
            const previous=()=>p.parameter!=null?c.parameters[p.parameter]:out?(out[p.id]??p.rest):p.channel?p.channel():rest(p.n,p.key);
            const prior=()=>lower&&l.index?(lower[p.id]??p.rest):previous();
            const unkeyed=()=>l.layer.additive?relative(p,p.rest,p.rest):previous();
            const mixed=l.retargeted?.[p.id];
            let value=mixed??a.pose[p.id];
            if(b&&mixed===undefined){
                let next=b.pose[p.id];
                if(value===undefined)value=unkeyed();
                if(next===undefined)next=p.parameter!=null||l.layer.additive?unkeyed():value;
                value=tween(p,value,next,fraction);
            }
            if(value===undefined)continue;
            if(weight<=0){
                if(!lower||!l.index||lower[p.id]!==undefined)continue;
                value=p.rest;
            }else if(l.layer.additive)value=contribute(p,prior(),value,weight);
            else if(weight<1)value=tween(p,prior(),value,weight);
            if(lower)lower[p.id]=value;
            // Parameter values belong to this machine, even when its output is
            // mixed by a PlayableGraph or transform writes are culled.
            if(p.parameter!=null)c.parameters[p.parameter]=Math.fround(value);
            else if(out)out[p.id]=value;
            else {
                assign(p,value);
                if(c.physics&&(p.key==='p'||p.key==='q'))p.n.animatedPhysics=c;
            }
        }
    }
    function layerStep(c,l,dt,out,lower,pending){
        if(!l.current)return;
        if(c.listeners){l.messages=null;l.route=null}
        const departing=l.current;
        if(history)l.fadeEnd=null;
        if(l.request){
            const request=l.request;l.request=null;
            fade(l,...request);
            l.current.requested=true;
            if(c.listeners&&l.current!==departing){
                const old=sample(c,departing);
                departing.t=Math.fround(departing.t+Math.fround(dt*old.speed/old.length));
            }
        }
        l.restored=l.interruptedEnd;
        l.retired=l.restored?.length||0;
        l.interruptedEnd=null;
        if(l.current.seek&&l.current.first)l.retired=sample(c,l.current).clips.length;
        const source=l.current,active=l.blend;
        // A stored source pose no longer plays a clip. Advancing that
        // state would fire animation events and apply root motion twice.
        let a=active?.frozen?{pose:active.frozen,from:source.t,to:source.t,data:sample(c,source),delta:null,write:source.state.write}:
            advance(c,l,source,dt,pending);
        if(l.current!==source)return;
        if(!l.blend){
            const start=transition(c,l,a);
            if(start){
                beginTransition(c,l,start);
                // An instantaneous transition still carries the portion
                // of the frame after the exit into its destination.
                if(l.current!==source)a=advance(c,l,l.current,start.overshoot,pending);
            }
        }
        let b=null,fraction=0,interrupted=null;
        if(l.blend){
            const blend=l.blend;
            const delta=blend.initial==null?dt:blend.initial;blend.initial=null;
            b=advance(c,l,blend.target,delta,pending);
            blend.progress=Math.fround(blend.progress+Math.fround(Math.abs(delta)/blend.duration));
            fraction=clamp(blend.progress);
            const replacement=active===blend&&l.blend===blend&&transition(c,l,a,b);
            if(replacement){
                interrupted=blend.target;
                const pose=replacement.duration>1e-7?blend.lastPose||snapshot(c,l,a,b,fraction):null;
                beginTransition(c,l,replacement);
                if(l.blend){
                    const incoming=l.blend;
                    incoming.frozen=a.pose=pose;
                    incoming.origin=replacement.state;
                    const elapsed=incoming.initial;incoming.initial=null;
                    b=advance(c,l,incoming.target,elapsed,pending);
                    incoming.progress=Math.fround(Math.abs(elapsed)/incoming.duration);
                    fraction=clamp(incoming.progress);
                }else{
                    a=advance(c,l,l.current,replacement.overshoot,pending);
                    b=null;fraction=0;
                }
            }
            if(fraction>=1&&l.blend){
                // Retirement drops the outgoing clock. The recorder needs
                // both clocks at this edge for seeks either side of it.
                if(history&&c.history?.mode===2)l.fadeEnd={
                    id:source.id,t:source.t,next:l.blend.target.id,progress:l.blend.progress
                };
                if(l.blend.frozen)l.interruptedEnd=a.data.clips;
                else l.retired=a.data.clips.length;
                l.current=l.blend.target;l.blend=null;
            }else if(l.blend?.source?.interrupt){
                // The interruption source is the last evaluated pose of this
                // layer, before the clock advance that accepts the new edge.
                l.blend.lastPose=snapshot(c,l,a,b,fraction);
            }
        }
        if(c.listeners)listeners.frame(c,l,departing,l.blend?.target||(l.current!==departing?l.current:null),l.route,dt,interrupted);
        if(c.motion)humans.layer(c,l,a,b,fraction);
        if(pending)pending.push({l,a,b,fraction,weight:l.weight});
        else applyLayer(c,l,a,b,fraction,out,lower,l.weight);
    }
    function update(c,dt,out,culled=false,frame=false){
        if(!c.playing||!c.$enabled)return;
        if(history&&history.playback(c,out,culled))return;
        const sink=culled?Object.create(null):out;
        if(c.config.legacy)return legacy.update(c,dt,sink);
        const lower=c.layers.length>1?Object.create(null):null;
        const pending=culled&&c.deferTransforms&&!out?[]:null;
        for(const l of c.layers)layerStep(c,l,dt*c.speed,sink,lower,pending);
        if(!out){c.hiddenPose=culled?sink:null;c.pendingLayers=pending}
        if(c.implicit){
            const n=S.playables.raw(c.implicit);
            if(n?.valid){
                for(const part of n.g.nodes){part.previous=part.time;part.time+=dt}
                S.playables.syncController(n);
            }
        }else if(c.nodeHandle)S.playables.syncController(c.nodeHandle);
        if(c.listeners)listeners.flush(c);
        if(c.motion&&!out&&c.layers.length){
            if(!frame||!S.directors?.deferMotion(c,dt,culled))humans.commit(c,dt,culled);
        }
        else if(c.listeners)listeners.flush(c,'OnStateMove');
        if(!out&&!culled&&c.$node?.poseRig)S.syncSockets(c.$node);
        if(history)history.capture(c,dt,out,culled);
    }
    // A visibility result belongs to the previous render. Use each
    // camera's actual culling planes and layer mask. Never key on the
    // physical compositor or on the presence of a particular rig.
    function visibility(){
        const cameras=S.cameras.enabled();
        const planes=cameras.map(camera=>S.targets.planesFor(camera));
        // Each renderer belongs to its innermost animation component.
        // Traverse today's rig rather than visiting the entire level and
        // walking the parent chain of every static renderer. Read live
        // children so reparented, spawned and destroyed nodes take effect
        // immediately. No script callbacks during the traversal.
        function seen(n){
            if(n.dead||n.prefab||!S.active(n))return false;
            if(n.kind&&!n.ui&&S.visible.has(n)){
                for(let i=0;i<cameras.length;i++)if(S.targets.canSee(n,cameras[i],planes[i]))return true;
            }
            const children=S.childrenForRead(n);
            if(children)for(const child of children)if(!child.animator&&seen(child))return true;
            return false;
        }
        for(const n of S.animated)if(n.animator)n.animator.rendered=false;
        for(const n of S.animated){
            const c=n.animator;
            if(c?.$enabled&&seen(n)){
                // The camera can see an animator which was culled when
                // animation evaluated. Publish its pending pose once, without
                // advancing time or replaying any events and root motion.
                if(c.hiddenPose){
                    reveal(c);
                    for(const id in c.hiddenPose){
                        const prop=c.props[id];
                        if(prop&&!prop.n.dead)assign(prop,c.hiddenPose[id]);
                    }
                    c.hiddenPose=null;
                    if(c.human)humans.solve(c);
                    if(c.$node.poseRig)S.syncSockets(c.$node);
                }
                c.rendered=true;
            }
        }
    }
    function tick(fixed){
        if(!fixed&&humans)S.directors?.reserveMotion();
        for(const n of S.animated){
            const c=n.animator;
            if(!c||(c.mode===1)!==fixed||!S.active(n))continue;
            if(c.culling===2&&!c.rendered)continue;
            update(c,c.mode===2?S.time.unscaledDeltaTime:S.time.deltaTime,null,c.culling===1&&!c.rendered,!fixed);
        }
    }
    function invoke(c,name,args){
        const [a,b,d,e,f]=args;
        const layer=name.startsWith('CrossFade')?d:b;
        const index=layer===undefined||layer<0?c.layers.findIndex(l=>a===0||stateIndex(l.layer,a)>=0):layer;
        const l=c.layers[index];
        if(!l)return false;
        const state=a===0?l.current?.id:stateIndex(l.layer,a);
        if(state==null||state<0)return false;
        const timing=sample(c,entry(l.layer.states[state],state));
        const fixed=name.endsWith('InFixedTime');
        const isFade=name.startsWith('CrossFade');
        let t=isFade?e:d;
        if(!Number.isFinite(t))t=l.current?.id===state?l.current.t:0;
        else if(fixed)t=t*Math.abs(c.speed*timing.speed)/Math.max(timing.length,.00001);
        const span=isFade?b*(fixed||!l.current?1:sample(c,l.current).length):0;
        // Animator.Play is a request. The old state stays observable
        // until the controller evaluates, including during a callback.
        const request=[state,span,t,f||0,null,true,isFade?{duration:b,fixed}:null];
        l.request=request;
        c.playing=true;
        return true;
    }
    function writeDefaults(c){
        for(const p of Object.values(c.props))if(p.parameter==null&&!p.n.dead)assign(p,p.rest);
        if(c.$node?.poseRig)S.syncSockets(c.$node);
    }
    // Disabling just the component pauses its clock. Hiding the object
    // (including through an ancestor) also affects parameters and defaults.
    function active(c,on){
        if(c.hierarchy===on)return;
        c.hierarchy=on;
        if(!c.layers||c.config.legacy||c.$dead)return;
        if(!on){
            if(c.writeOnHide)writeDefaults(c);
            if(!c.keepOnHide){
                prepare(c,c.remap);
                c.rebindOnShow=true;
            }
        }else if(c.rebindOnShow){
            prepare(c,c.remap);
            c.rebindOnShow=false;
        }
    }
    function call(type,name,c,args,generic){
        const [a,b,d,e]=args;
        if(type==='AnimationEvent'||type==='AnimationEventInfo')return cues.signal(name,c,a);
        if(type==='AnimationClip'&&(name==='get_events'||name==='set_events'||name==='AddEvent'))return cues.change(c,name,a);
        if(name==='StringToHash')return hash(a);
        if(type==='Animator'){
            if(name==='GetBehaviour'||name==='GetBehaviours')
                return listeners?listeners.lookup(c,name,args,generic):name==='GetBehaviour'?null:[];
            if(name==='get_playableGraph')return S.playables.animatorGraph(c);
            if(name==='get_hasBoundPlayables')return +!!(c.asset||S.playables?.bound(c));
            if(name==='get_hasTransformHierarchy'||name==='get_hasRootMotion')return +c[name.slice(4)];
            if(name==='get_avatar'||name==='get_leftFeetBottomHeight'||name==='get_rightFeetBottomHeight')return c[name.slice(4)];
        }
        if(type==='AnimatorClipInfo')return c[name.slice(4)];
        if(type==='AnimatorControllerParameter'){
            if(name==='.ctor')return {$type:type,name:'',nameHash:0,type:0,defaultFloat:0,defaultInt:0,defaultBool:0};
            if(name==='Equals')return +(a?.$type===type&&c.type===a.type&&c.name===a.name&&
                c.defaultFloat===a.defaultFloat&&c.defaultInt===a.defaultInt&&!!c.defaultBool===!!a.defaultBool);
            if(name==='GetHashCode')return S.boxes.hash(c.name);
            if(name.startsWith('set_')){
                c[name.slice(4)]=name==='set_defaultBool'?+!!a:name==='set_defaultFloat'?Math.fround(a):a|0;
                return;
            }
            return c[name.slice(4)];
        }
        if(name==='GetParameter'||name==='get_parameters'){
            const parameter=p=>({$type:'AnimatorControllerParameter',name:p.name,nameHash:p.hash,
                type:{Float:1,Int:3,Bool:4,Trigger:9}[p.type],defaultInt:p.type==='Int'?p.value:0,
                defaultBool:p.type==='Bool'?p.value:0,defaultFloat:p.type==='Float'?p.value:0});
            if(name==='get_parameters')return c.config.parameters.map(parameter);
            if(!c.config.parameters[a])throw S.exception('Animator parameter index out of range');
            return parameter(c.config.parameters[a]);
        }
        if(name.includes('AnimatorClipInfo')){
            const layer=c.layers[a],next=name.startsWith('GetNext');
            const state=next?layer?.blend?.target:layer?.current;
            const fraction=layer?.blend?.progress||0;
            const frozen=!next&&(layer?.blend?.frozen||layer?.interruptedEnd);
            const clips=state&&!frozen?sample(c,state).clips:[];
            // Get*ClipInfoCount reports graph slots. At a seek or blend
            // boundary those slots can outlive the contributing clip list.
            // An interrupted source is a pose without a live mixer input.
            if(name.endsWith('Count')){
                if(next&&layer?.blend?.frozen)return 0;
                return clips.length+(next&&!state?layer?.retired||0:0);
            }
            const retired=next&&!state?layer?.restored:null;
            const arr=b||[];arr.length=0;
            for(const entry of retired||clips){
                const base=c.asset?.base||c.asset;
                const original=base?.clips[entry.index];
                const clip=c.asset?.changes?.get(original)||original;
                arr.push({$type:'AnimatorClipInfo',$struct:true,clip,weight:entry.weight*(next?fraction:1-fraction)});
            }
            if(b)arr.$version=(arr.$version||0)+1;
            return arr;
        }
        if(type==='AnimatorTransitionInfo'){
            if(name==='IsName')return +(hash(a)===(c.nameHash||0)||hash(a)===(c.fullPathHash||0));
            if(name==='IsUserName')return +(hash(a)===(c.userNameHash||0));
            return c[name.slice(4)]||0;
        }
        if(type==='AnimatorStateInfo'){
            if(name==='IsName')return +(c.name===a||c.full===a&&!!a);
            if(name==='IsTag')return +(c.tag===a);
            return c[name.slice(4)]||0;
        }
        if(type==='RuntimeAnimatorController')return c.clips.slice();
        if(type==='AnimationClip'||type==='Motion'){
            if(name==='get_averageDuration')return c.averageDuration??c.length;
            if(name==='get_averageSpeed')return vec(c.averageSpeed||[0,0,0]);
            if(name.startsWith('get_has'))return +!!c[name.slice(4)];
            if(name==='get_humanMotion'||name==='get_isHumanMotion')return +!!c.humanMotion;
            if(name==='get_isLooping'||name==='get_empty'||name==='get_legacy')return +!!c[name.slice(4)];
            return c[name.slice(4)]??0;
        }
        if(type==='AnimationState')return legacy.stateCall(c,name,args);
        if(name==='get_cullingMode')return c.culling;
        if(name==='set_cullingMode'){c.culling=a;return}
        if(name==='get_animatePhysics')return +c.physics;
        if(name==='set_animatePhysics'){c.physics=!!a;return}
        if(name==='get_updateMode')return c.mode;
        if(name==='set_updateMode'){c.mode=a;return}
        if(type==='Animation')return legacy.call(c,name,args);
        switch(name){
            case 'StartRecording':case 'StopRecording':case 'StartPlayback':case 'StopPlayback':
            case 'get_playbackTime':case 'set_playbackTime':case 'get_recorderMode':
            case 'get_recorderStartTime':case 'set_recorderStartTime':case 'get_recorderStopTime':case 'set_recorderStopTime':
                return history.call(c,name,a);
            case 'get_layerCount':return c.layers.length;
            case 'get_parameterCount':return c.config.parameters.length;
            case 'get_runtimeAnimatorController':return c.asset;
            case 'get_speed':return c.speed;
            case 'set_speed':c.speed=a;return;
            case 'get_fireEvents':return +!!c.fireEvents;
            case 'set_fireEvents':c.fireEvents=!!a;return;
            case 'get_isInitialized':return +(!!c.layers&&c.hierarchy!==false);
            case 'WriteDefaultValues':return writeDefaults(c);
            case 'get_writeDefaultValuesOnDisable':return +!!c.writeOnHide;
            case 'set_writeDefaultValuesOnDisable':c.writeOnHide=!!a;return;
            case 'get_keepAnimatorStateOnDisable':case 'get_keepAnimatorControllerStateOnDisable':return +!!c.keepOnHide;
            case 'set_keepAnimatorStateOnDisable':case 'set_keepAnimatorControllerStateOnDisable':c.keepOnHide=!!a;return;
            case 'GetLayerIndex':return c.layers.findIndex(l=>l.layer.name===a);
            case 'GetLayerName':return c.layers[a]?.layer.name||'';
            case 'GetLayerWeight':return c.layers[a]?.weight||0;
            case 'SetLayerWeight':if(a>0&&c.layers[a])c.layers[a].weight=clamp(b);return;
            case 'IsParameterControlledByCurve':return +!!c.controlled?.has(key(c,a));
            case 'GetFloat':case 'GetBool':case 'GetInteger':return get(c,a);
            case 'SetFloat':return set(c,a,d>0?mix(get(c,a),b,1-Math.exp(-e/d)):b);
            case 'SetBool':return set(c,a,+!!b);
            case 'SetInteger':return set(c,a,b|0);
            case 'SetTrigger':case 'ResetTrigger':return set(c,a,+(name==='SetTrigger'));
            case 'HasState':return +(!!c.layers[a]&&stateIndex(c.layers[a].layer,b)>=0);
            case 'Play':case 'PlayInFixedTime':case 'CrossFade':case 'CrossFadeInFixedTime':invoke(c,name,args);return;
            case 'GetAnimatorTransitionInfo':return transitionInfo(c.layers[a]);
            case 'IsInTransition':return +!!c.layers[a]?.blend;
            case 'GetCurrentAnimatorStateInfo':case 'GetNextAnimatorStateInfo':{
                const item=name==='GetCurrentAnimatorStateInfo'?c.layers[a]?.current:c.layers[a]?.blend?.target;
                return item?high(c,item):{};
            }
            case 'Rebind':
                if(a!==0)writeDefaults(c);
                prepare(c,c.remap);return;
            case 'Update':update(c,a);return;
            default:if(type==='Animator'&&humans)return humans.call(c,name,args);
                throw Error(type+'.'+name);
        }
    }
    return {active,listeners,attach,prepare,update,tick,sample,visibility,call,hash,bindClip,poseAt,reference,relative,contribute,continuous,tween,assign,rest,propertyChannel,events,hasEvents,cues,addAnimator,detach,humans};
}
