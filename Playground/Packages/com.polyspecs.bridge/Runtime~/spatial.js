// Portable pose data. Slot 0 is touch, 1 is left, 2 is right. A frame only
// updates its own slot, including when two hands select the same interactable.
function polySpatial(M,S){
    const {v,v2,q,vec,unit,add,sub,len,scale,dot,clamp,inv,rotate,div,product}=M;
    const emptyPose=()=>({position:v(),rotation:q()});
    const pointer=Source=>({
        Source,Mode:0,Tracked:0,Down:0,Held:0,Up:0,Canceled:0,Strength:0,Viewport:v2(.5,.5),
        Ray:{origin:v(),direction:v(0,0,1)},Point:v(),Rotation:q(),Target:null,Captured:null
    });
    const slots=[0,1,2].map(pointer);
    const hands=[null,{mask:0,poses:[],estimated:0},{mask:0,poses:[],estimated:0}];
    const terrain={point:v(),normal:v(0,1),until:-1};
    const instance=()=>({running:1,leftHand:{side:1},rightHand:{side:2},
        handSubsystemConfiguration:{$struct:true,$type:'XR.Hands.Configuration.XRHandSubsystemConfiguration',xrHandDevicePoseSource:1}});
    let subsystem=instance();
    const sources=[{node:3,characteristics:33,role:1,name:'SPECS Head'},
        {node:4,characteristics:296,role:2,name:'SPECS Left Hand'},
        {node:5,characteristics:552,role:3,name:'SPECS Right Hand'}];
    const connected=source=>source.node===3||!!source.node&&tracked(source.node-3);
    const deviceEvents={};
    const processors=[],processed=[null,null,null];
    const localCache=[null,null,null];
    // Processor changes apply to XR Hands for one update only. Do not
    // mutate the SPECS source poses used by aim, direct poke or replay.
    function processor(add,instance){
        const existing=processors.findIndex(p=>p.instance===instance);
        if(!add){if(existing>=0)processors.splice(existing,1);return}
        if(!instance)throw S.exception('Processor cannot be null.','System.ArgumentException');
        const hooks=S.doc.types?.$callbacks?.[instance.$type]?.['XR.Hands.Processing.IXRHandProcessor']||
            S.doc.types?.[instance.$type];
        if(hooks?.ProcessJoints==null)throw Error('Missing IXRHandProcessor.ProcessJoints');
        const order=hooks.get_callbackOrder==null?0:S.run(hooks.get_callbackOrder,[instance]);
        processors.push({order,instance,run:hooks.ProcessJoints});
        processors.sort((a,b)=>a.order-b.order);
    }
    function setRoot(hand,target){
        const side=hand?.side;
        if(side!==1&&side!==2)throw Error('Invalid XR hand');
        const input=readHand(side);if(!input)return;
        const base=input[0];
        const rotation=product(target.rotation,inv(base.rotation)),next=[];
        for(let i=0;i<26;i++){
            const pose=input[i];
            if(pose)next[i]={position:add(target.position,rotate(rotation,sub(pose.position,base.position))),
                rotation:product(rotation,pose.rotation)};
        }
        processed[side]=next;
    }
    const handActions=S.doc.types?.$handActions;
    const commonHands=[null,null,null];
    function commonFor(side){
        if(!handActions)return side===1?subsystem.leftHand:subsystem.rightHand;
        return commonHands[side]??=S.make('XR.Hands.XRCommonHandGestures',handActions.init,[side],-1);
    }
    function updateGestures(side){
        if(!handActions)return;
        // The player owns the ten value transitions, change tests and
        // reusable event arguments. The provider only supplies samples.
        const palm=commonFor(side),result=[0],out=S.ref(result,0);
        const prior=palm.$available||0;
        if(!prior&&!slots[side].Tracked&&!tracked(side))return;
        let next=0,mask=1;
        for(const key of ['AimPose','AimActivateValue','AimActivatedState','GraspValue','GraspFirmState',
            'GripPose','PinchPose','PinchValue','PinchTouchedState','PokePose']){
            if(common(side,'TryGet'+key,out)){
                next|=mask;
                S.run(handActions['Update'+key],[palm,result[0],1]);
            }else if(prior&mask)S.run(handActions['Invalidate'+key],[palm,1]);
            mask<<=1;
        }
        palm.$available=next;
    }
    // A joint is a value at the instant GetJoint was called. Keep the
    // sampled pose and velocity with the value through later updates.
    function sampleJoint(side,index,value=readHand(side)?.[index]){
        const motion=value&&S.doc.xr?.jointMotion&&S.xrDevices?.jointMotion(side,index);
        return {$struct:true,$type:'XR.Hands.XRHandJoint',side,index,
            m_IdAndHandedness:(index+1)|(side===2?0x80000000:0),
            m_TrackingState:!value?0:2|(motion?.velocity?4:0)|(motion?.angularVelocity?8:0),
            m_Pose:value?M.copy(value):emptyPose(),m_Radius:0,m_LinearVelocity:M.copy(motion?.velocity)||v(),
            m_AngularVelocity:M.copy(motion?.angularVelocity)||v()};
    }
    const managers=new Set();
    let primary=-1,lastFlags=0,manual=null,previousManager=null;
    function setRunning(on){
        if(on&&!subsystem.running)subsystem.handSubsystemConfiguration.xrHandDevicePoseSource=1;
        manual=!!on;subsystem.running=+manual;
    }
    const provider=S.doc.types?.$handProvider?polyHandProvider(M,S,{
        emptyPose,readHand,sampleJoint,commonFor,updateHands,setRunning,
        changed(side,next){processed[side]=next},
        destroy(){
            manual=false;lastFlags=0;processors.length=0;commonHands.fill(null);
            processed.fill(null);
        },
        create(){subsystem=instance();setRunning(false);return subsystem}
    }):null;
    provider?.open(subsystem);
    function updateHands(phase){
        let managed=null;
        for(const manager of managers){
            if(manager.$node.prefab)continue;
            if(manager.$enabled&&S.active(manager.$node)){managed=true;break}
            managed=false;
        }
        if(managed!==previousManager){
            if(previousManager!==null)manual=managed===null?false:null;
            else if(managed!==null)manual=null;
            previousManager=managed;
        }
        const running=(!provider||!!provider.current)&&(manual??managed??true);
        subsystem.running=+running;
        const flags=running?(tracked(1)?3:0)|(tracked(2)?12:0):0;
        subsystem.updateSuccessFlags=flags;
        processed[1]=processed[2]=null;
        if(provider&&(running||lastFlags))provider.sample(flags);
        if(running&&!phase&&S.doc.xr?.jointMotion)S.xrDevices?.sampleAll();
        if(!running&&!lastFlags){if(!phase)S.xrDevices?.sampleAll();if(S.interaction)S.interaction.handEvents(phase,subsystem);return}
        const changed=flags^lastFlags;
        lastFlags=flags;
        for(const side of [1,2])if(changed&(side===1?3:12))
            S.broadcast(deviceEvents[running&&connected(sources[side])?'deviceConnected':'deviceDisconnected'],[sources[side]]);
        if(changed&3)S.broadcast(flags&3?subsystem.trackingAcquired:subsystem.trackingLost,[subsystem.leftHand]);
        if(changed&12)S.broadcast(flags&12?subsystem.trackingAcquired:subsystem.trackingLost,[subsystem.rightHand]);
        if(running)S.broadcast(subsystem.preprocessJoints,[subsystem,flags,phase]);
        if(running)for(const p of processors.slice()){
            if(p.instance.$dead||p.instance.$node?.dead){processor(false,p.instance);continue}
            if(processors.includes(p))S.run(p.run,[p.instance,subsystem,flags,phase]);
        }
        if(!phase)S.xrDevices?.sampleAll();
        if(running&&!phase&&handActions){updateGestures(1);updateGestures(2)}
        if(running)S.broadcast(subsystem.updatedHands,[subsystem,flags,phase]);
        if(running&&subsystem.handsUpdated)S.broadcast(subsystem.handsUpdated,[flags,phase]);
        if(S.interaction)S.interaction.handEvents(phase,subsystem);
    }
    function pose(side,joint) {
        const data=hands[side];
        if(!data||joint<0||joint>=26||!(data.mask&(1<<joint)))return null;
        return data.poses[joint];
    }
    function tracked(side){return !!pose(side,0)}
    // These arrays are read-only inside the runtime. Each submission,
    // rebase or processor root change supplies a new array. A moved tracking
    // origin changes the world snapshot even within a single update phase.
    // Only value copies may cross the public pose/accessor boundary.
    function readHand(side){
        if(!subsystem.running||!tracked(side))return null;
        if(processed[side])return processed[side];
        const raw=hands[side].poses,origin=S.map[S.doc.xr?.origin??S.doc.xr?.trackingSpace];
        if(!origin)return raw;
        const space=S.world(origin),last=localCache[side];
        if(last&&last.raw===raw&&last.space===space)return last.values;
        const values=new Array(26),inverse=inv(space.q);
        for(let i=0;i<26;i++)if(raw[i])values[i]=relativePose(raw[i],space,inverse);
        localCache[side]={raw,space,values};
        return values;
    }
    function trackingPose(side,joint) {
        return M.copy(readHand(side)?.[joint]||null);
    }
    function localPose(raw){
        const origin=S.map[S.doc.xr?.origin??S.doc.xr?.trackingSpace];
        if(!raw||!origin)return M.copy(raw);
        return relativePose(raw,S.world(origin));
    }
    function offset(rig,worldOffset){
        const parent=S.map[rig.root?.$node?.parent];
        rig.shift=parent?rotate(inv(S.world(parent).q),worldOffset):M.copy(worldOffset);
    }
    function relativePose(raw,w,inverse=inv(w.q)){
        return {position:div(rotate(inverse,sub(raw.position,w.p)),w.s),rotation:product(inverse,raw.rotation)};
    }
    // The Unity replay API accepts independent hand and pointer submissions.
    // Updating aim after the joints must not erase the just-supplied skeleton.
    const finite3=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
    const validQuat=r=>finite3(r)&&Number.isFinite(r.w)&&r.x*r.x+r.y*r.y+r.z*r.z+r.w*r.w>1e-6;
    function submitJoints(side,poses,mask,estimated){
        if(!hands[side]||poses?.length!==26)
            throw S.exception('Provide 26 poses for a left or right hand.','System.ArgumentException');
        const next=new Array(26);
        mask&=67108863;
        for(let i=0;i<26;i++)if(mask&(1<<i)){
            const p=poses[i];
            if(!finite3(p?.position)||!validQuat(p.rotation))mask&=~(1<<i);
            else next[i]={position:M.copy(p.position),rotation:M.qnorm(p.rotation)};
        }
        processed[side]=null;
        hands[side]={poses:next,mask,estimated:estimated&mask};
    }
    function lose(side){
        const hand=hands[side];
        if(hand){hand.mask=hand.estimated=0;processed[side]=null}
    }
    function submitPointer(slot,mode,viewport,ray,point,rotation,target,held,strength){
        if(!slots[slot]||!(mode>=0&&mode<4)||!Number.isFinite(viewport?.x)||!Number.isFinite(viewport?.y)||
           !finite3(ray?.origin)||!finite3(ray.direction)||dot(ray.direction,ray.direction)<1e-6||
           !finite3(point)||!validQuat(rotation)||!Number.isFinite(strength))return;
        update({slot,mode,x:viewport.x,y:viewport.y,ray:[...M.ar(ray.origin),...M.ar(ray.direction)],
            point:M.ar(point),rotation:M.ar(rotation),id:target?.$node?.id||0,held,strength},false,true);
    }
    function clear(){
        for(let i=0;i<3;i++){
            if(slots[i].Tracked||slots[i].Held)update({slot:i,cancel:true},false,true);
            slots[i]=pointer(i);lose(i);
        }
        terrain.until=-1;primary=-1;
        Object.assign(S.input,{held:false,down:false,up:false,source:null,sampled:false,target:0,point:v2()});
    }
    function update(data,replacing=false,manualPointer=false){
        const source=data.slot||0,p=slots[source];
        if(!p)return;
        if(replacing===true)S.panel?.transition(source,p.Held);
        else if(!manualPointer&&S.panel?.route(source,data))data={cancel:true};
        p.screenDirect=!!data.screenDirect;
        if(data.cancel){
            if(S.contacts)S.contacts.end(source);
            if(source)S.controllers?.set(source,null);
            // A loss and reacquisition can be delivered before the next
            // Dynamic pass. Never differentiate poses across that gap.
            if(p.Tracked)p.trackingEpoch=(p.trackingEpoch||0)+1;
            p.Canceled=1;p.Tracked=0;p.Target=null;p.Strength=0;
            if(p.Held)p.Up=1;
            p.Held=0;
            lose(source);
            if(primary===source){S.primary(p.Viewport.x,p.Viewport.y,false,0,null);primary=-1}
            if(S.input.source===source)S.input.source=null;
            return;
        }
        const [x,y]=[clamp(data.x),clamp(data.y)];
        if(!Number.isFinite(x)||!Number.isFinite(y))return;
        if(S.contacts)S.contacts.sample(source,x,y,!!data.held,source?data.strength:undefined);
        p.Tracked=1;p.Canceled=0;p.Mode=data.mode||0;
        p.Viewport=v2(x,y);p.Strength=clamp(data.strength===undefined?+data.held:data.strength);
        const ray=data.ray;
        if(ray)p.Ray={origin:v(ray[0],ray[1],ray[2]),direction:unit(v(ray[3],ray[4],ray[5]))};
        else if(S.doc.camera){
            if(S.doc.display){
                const r=S.cameras.screenRay(x,y);
                if(!r){update({slot:source,cancel:true});return}
                p.Ray=r;
            }else p.Ray=S.call('Camera','ViewportPointToRay',S.component(S.map[S.doc.camera],'Camera'),[v(x,y,0)]);
        }
        const collision=data.point||p.Ray.eventMask===0?null:
            S.physics.raycast(p.Ray,p.Ray.maxDistance,p.Ray.eventMask);
        const id=data.id||collision&&collision.transform.$node.id||0;
        p.Point=data.point?vec(data.point):collision?collision.point:add(p.Ray.origin,scale(p.Ray.direction,2));
        p.Rotation=data.rotation?M.qnorm(vec(data.rotation)):M.look(p.Ray.direction);
        p.Target=S.component(S.map[id],'GameObject');
        if(data.held&&!p.Held){
            p.Down=1;p.Captured=p.Target;
            p.panelPress=!!(S.panel&&S.actions&&S.ui?.panelPress(x,y,p.Ray));
        }
        if(!data.held&&p.Held)p.Up=1;
        p.Held=+!!data.held;
        if(source&&!manualPointer){
            processed[source]=null;
            const frame=hands[source];
            frame.mask=data.joints&&data.joints.length===182?(data.mask&67108863):0;
            frame.estimated=(data.estimated||0)&frame.mask;
            frame.poses=new Array(26);
            for(let i=0;i<26;i++)if(frame.mask&(1<<i)){
                const k=i*7,a=data.joints;
                frame.poses[i]={position:v(a[k],a[k+1],a[k+2]),rotation:M.qnorm(q(a[k+3],a[k+4],a[k+5],a[k+6]))};
            }
        }
        // Leave the release position intact until the Input System has
        // consumed it. Another hovering hand may update later this frame.
        if(primary===source||primary===-1&&!S.input.up){
            primary=data.held?source:-1;
            S.primary(x,y,data.held,id,source);
        }
    }
    function surface(hit){
        if(!hit){terrain.until=-1;return}
        terrain.point=vec(hit.slice(0,3));terrain.normal=unit(vec(hit.slice(3)));
        terrain.until=S.time.realtimeSinceStartup+.25;
    }
    function rebase(from,to){
        // Poses are sampled in the Unity world before scripts run. When
        // locomotion moves the tracking origin, carry this frame's physical
        // samples with it before the before-render callbacks.
        const delta=product(to.q,inv(from.q));
        const point=p=>add(to.p,rotate(delta,sub(p,from.p)));
        const direction=d=>rotate(delta,d);
        for(const slot of slots)if(slot.Tracked){
            slot.Ray={origin:point(slot.Ray.origin),direction:direction(slot.Ray.direction)};
            slot.Point=point(slot.Point);slot.Rotation=product(delta,slot.Rotation);
        }
        for(let i=1;i<=2;i++){
            const data=hands[i];
            if(!data.mask)continue;
            const poses=new Array(26);
            for(let j=0;j<26;j++)if(data.mask&(1<<j)){
                const raw=data.poses[j];
                poses[j]={position:point(raw.position),rotation:product(delta,raw.rotation)};
            }
            data.poses=poses;
        }
        if(terrain.until>=S.time.realtimeSinceStartup){
            terrain.point=point(terrain.point);terrain.normal=direction(terrain.normal);
        }
    }
    function finish(){
        for(const p of slots){
            p.Down=p.Up=p.Canceled=0;
            if(!p.Held){p.Captured=null;p.panelPress=false}
        }
    }
    function curl(side,digit){
        const index=[1,2,4,8,16].indexOf(digit),tip=5+index*5;
        if(index<0)return -1;
        const start=pose(side,tip-3);
        if(!start)return -1;
        let prev=start.position,length=0;
        for(let j=tip-2;j<=tip;j++){
            const joint=pose(side,j);if(!joint)return -1;
            length+=len(sub(joint.position,prev));prev=joint.position;
        }
        return length<1e-5?-1:clamp((.96-len(sub(prev,start.position))/length)/.44);
    }
    function flexion(side,digit){
        const index=[1,2,4,8,16].indexOf(digit),tip=5+index*5;
        if(index<0)return -1;
        const w=pose(side,0),base=pose(side,tip-3),end=pose(side,tip);
        if(!w||!base||!end)return -1;
        const axis=sub(base.position,w.position),f=sub(end.position,base.position);
        if(len(axis)<1e-5||len(f)<1e-5)return -1;
        return Math.max(curl(side,digit),clamp((.88-dot(unit(axis),unit(f)))/.85));
    }
    function matches(side,extended,curled,min=0,max=1,tolerance=.3,knuckles=false){
        if(!tracked(side)||extended&curled||(extended|curled)&~31||tolerance<0||tolerance>=.5)return false;
        const amount=slots[side].Strength;
        if(amount<min||amount>max)return false;
        for(let d=1;d<=16;d*=2)if((extended|curled)&d){
            const value=knuckles?flexion(side,d):curl(side,d);
            if(value<0||(extended&d?value>tolerance:value<1-tolerance))return false;
        }
        return true;
    }
    function common(side,name,out){
        const input=slots[side];
        if(name==='get_handedness')return side;
        if(name.includes('Pose')){
            let result=null;
            if(name.includes('Aim'))result=input.Tracked?localPose({position:input.Ray.origin,rotation:M.look(input.Ray.direction)}):null;
            else if(name.includes('Poke'))result=localPose(pose(side,10));
            else if(name.includes('Grip'))result=localPose(pose(side,1));
            else if(name.includes('Pinch')){
                const thumb=pose(side,5),tip=pose(side,10);
                if(tip&&thumb)result=localPose({position:scale(add(tip.position,thumb.position),.5),rotation:tip.rotation});
            }
            if(out)S.write(out,result||emptyPose());
            return +!!result;
        }
        let valid=!!input.Tracked,value;
        if(name.includes('Grasp')){
            valid=true;value=0;
            for(const digit of [2,4,8,16]){
                const amount=curl(side,digit);
                if(amount<0){valid=false;value=0;break}
                value+=.25*amount;
            }
            if(name==='TryGetGraspFirmState')value=+(value>.7);
        }else value=name.endsWith('State')?input.Held:input.Strength;
        S.write(out,valid?value:0);
        return +valid;
    }
    const jointNames=['Wrist','Palm'];
    for(const digit of ['Thumb','Index','Middle','Ring','Little'])
        for(const part of ['Metacarpal','Proximal','Intermediate','Distal','Tip'])
            if(digit!=='Thumb'||part!=='Intermediate')jointNames.push(digit+part);
    function findBones(driver,missing){
        const root=driver.root?.$node;
        if(!root)throw Error('Assign the wrist before finding hand joints');
        const matches=(node,i)=>node.name.startsWith(jointNames[i])||node.name.endsWith(jointNames[i]);
        const child=(node,i)=>node&&S.childNodes(node).find(n=>matches(n,i));
        const wrist=matches(root,0)?root:child(root,0);
        driver.refs=driver.refs||[];driver.refs.length=0;
        const record=(i,node)=>{
            if(node)driver.refs.push({xrHandJointID:i+1,jointTransform:S.component(node,'Transform')});
            else if(missing)missing.push(jointNames[i]);
        };
        record(0,wrist);if(!wrist)return;
        for(let digit=0;digit<5;digit++){
            let parent=wrist;
            for(let i=digit?5*digit+1:2;i<=5*(digit+1);i++){
                const bone=child(parent,i);record(i,bone);
                if(bone)parent=bone;
            }
        }
        record(1,child(wrist,1));
    }
    function call(type,name,x,args){
        const [a,b,c]=args;
        if(type==='XR.InputDevices'){
            if(name.startsWith('add_')||name.startsWith('remove_')){
                const key=name.split('_')[1];
                deviceEvents[key]=S.combine(deviceEvents[key],a,name.startsWith('remove_'));return;
            }
            const available=sources.filter(connected);
            if(name==='GetDeviceAtXRNode')return available.find(d=>d.node===a)||{node:0,role:0,characteristics:0,name:null};
            const list=name==='GetDevices'?a:b;
            list.length=0;
            for(const d of available)if(name==='GetDevices'||(name==='GetDevicesWithCharacteristics'?
                (d.characteristics&a)===a:d.node===a))list.push(d);
            return;
        }
        if(type==='XR.InputDevice')return name==='get_isValid'?+connected(x):x[name.slice(4)];
        if(type==='XR.Hands.Processing.IXRHandProcessor'){
            const method=S.doc.types?.$callbacks?.[x?.$type]?.[type]?.[name];
            if(method==null)throw S.exception('Hand processor contract unavailable','System.MissingMethodException');
            return S.run(method,[x,...args]);
        }
        if(type==='XR.Hands.Configuration.XRHandSubsystemConfiguration'){
            if(name==='Equals')return +(x.xrHandDevicePoseSource===a?.xrHandDevicePoseSource);
            if(name==='set_xrHandDevicePoseSource'){x.xrHandDevicePoseSource=a;return}
            return x.xrHandDevicePoseSource||0;
        }
        if(type==='PolySpecs.SpatialInput'){
            if(name==='Submit')return submitPointer(...args);
            if(name==='Cancel'){if(slots[a])update({slot:a,cancel:true},false,true);return}
            if(name==='Reset')return clear();
            if(name==='Get')return M.copy({$type:'PolySpecs.SpatialPointer',$struct:true,...(slots[a]||pointer(0))});
            if(name==='TryGetSource'){
                const item=a?.record||a;
                const linked=!!item?.valid&&Number.isInteger(item.source)&&item.source>=0&&item.source<=2;
                S.write(b,linked?item.source:0);
                return +linked;
            }
        }
        if(type==='PolySpecs.SpatialPointer'){
            const d=dot(x.Ray.direction,b),k=dot(sub(a,x.Ray.origin),b)/d;
            const valid=x.Tracked&&Math.abs(d)>1e-6&&Number.isFinite(k)&&k>=0;
            S.write(c,valid?add(x.Ray.origin,scale(x.Ray.direction,k)):v());return +!!valid;
        }
        if(type==='PolySpecs.SpecsSurface'){
            if(name==='get_Available')return +(S.time.realtimeSinceStartup<=terrain.until);
            return M.copy(name==='get_Point'?terrain.point:terrain.normal);
        }
        if(type==='PolySpecs.SpecsHands'){
            if(name==='Submit')return submitJoints(...args);
            if(name==='Lost')return lose(a);
            if(name==='IsTracked')return +tracked(a);
            if(name==='IsEstimated')return +(!!hands[a]&&b>=0&&b<26&&!!(hands[a].estimated&(1<<b)));
            if(name==='Matches')return +matches(...args);
            if(name==='Curl')return curl(a,b);
            if(name==='Flexion')return flexion(a,b);
            if(name==='TryGetPose'){const joint=pose(a,b);S.write(c,joint||emptyPose());return +!!joint}
        }
        if(type==='SubsystemManager'){
            if(provider)return provider.discover(a,name==='GetSubsystemDescriptors');
            a.length=0;a.push(subsystem);return;
        }
        if(provider&&type==='XR.Hands.XRHandSubsystemDescriptor')return provider.call(x,name,args);
        // This inspector flag stays local to the running scene. Standalone
        // builds have no Unity Analytics transport.
        if(type==='XR.Hands.Analytics.XRHandAnalyticsData'){
            if(name.startsWith('set_')){subsystem.debugActive=!!a;return}
            return +!!subsystem.debugActive;
        }
        if(type==='XR.Hands.XRHandJointIDUtility'){
            if(name==='FromIndex')return a+1;
            if(name==='ToIndex')return a-1;
            if(a<0||a>=5)throw Error('Invalid XRHandFingerID');
            return name==='GetFrontJointID'?(a===0?3:a*5+2):(a+1)*5+1;
        }
        if(type.startsWith('XR.Hands.Gestures.')&&S.handShapes)return S.handShapes.call(type,name,x,args);
        if(type==='XR.Hands.Processing.XRHandProcessingUtility'){
            if(name==='SetRootPose')return setRoot(S.get(a),b);
            if(name==='SetCorrespondingHand'){
                if(a!==subsystem||!b||!hands[b.side])throw Error('Invalid XR hand');
                if(b.side===1)a.leftHand=b;else a.rightHand=b;
                return;
            }
        }
        if(type==='XR.Hands.JointToTransformReference'){
            const key=name.slice(4);
            if(name.startsWith('set_')){x[key]=a;return}
            return x[key]??(key==='xrHandJointID'?0:null);
        }
        if(type==='XR.Hands.XRHandMeshController'){
            if(name==='get_handIsTracked')return +!!x.tracked;
            const key=({handMeshRenderer:'renderer',handTrackingEvents:'tracker',showMeshWhenTrackingIsAcquired:'show',
                hideMeshWhenTrackingIsLost:'hide'})[name.slice(4)];
            if(name.startsWith('set_')){
                x[key]=a;x.tracked=null;S.interaction.syncHandMesh(x);return;
            }
            return x[key];
        }
        if(type==='XR.Hands.XRHandSkeletonDriverUtility')return findBones(a,b);
        if(type==='XR.Hands.XRHandSkeletonDriver'){
            if(name==='get_jointTransformReferences')return x.refs;
            if(name==='set_jointTransformReferences'){x.refs=a;return}
            if(name==='FindJointsFromRoot')return findBones(x,a);
            if(name==='InitializeFromSerializedReferences'){
                x.joints=[];
                for(const ref of x.refs||[])if(ref.xrHandJointID>0&&ref.xrHandJointID<=26)
                    x.joints[ref.xrHandJointID-1]=ref.jointTransform?.$node;
                return;
            }
            if(name==='get_rootTransform')return x.root;
            if(name==='get_handTrackingEvents')return x.tracker;
            if(name==='set_rootTransform'){x.root=a;return}
            if(name==='set_handTrackingEvents'){x.tracker=a;return}
            if(name==='ApplyRootPoseOffset'){offset(x,a);return}
            if(name==='ResetRootPoseOffset'){x.shift=v();return}
        }
        if(type==='XR.Hands.XRHandJointsUpdatedEventArgs')return x.subsystem;
        if(type==='XR.Hands.XRHandTrackingEvents'){
            if(name==='set_handedness'||name==='set_updateType'){
                x.config=Object.assign({},x.config,{[name==='set_handedness'?'side':'phases']:a});
                if(name==='set_handedness')x.tracked=null;
                return;
            }
            const side=x.config.side;
            if(name==='get_subsystem')return subsystem;
            if(name==='get_handIsTracked')return +!!x.tracked;
            if(name==='get_rootPose')return trackingPose(side,0)||emptyPose();
            if(name==='get_handedness')return side;
            if(name==='get_updateType')return x.config.phases;
            return {signals:x.events,key:name.slice(4)};
        }
        if(type==='XR.Hands.XRHandSubsystem'){
            if(provider&&provider.current!==x)return provider.call(x,name,args);
            if(name==='get_handSubsystemConfiguration')return M.copy(x.handSubsystemConfiguration);
            if(name==='UpdateHandsConfiguration'){x.handSubsystemConfiguration=M.copy(a);return}
            if(name==='get_detectedHandMeshLayout')return 0;
            if(name==='RegisterProcessor'||name==='UnregisterProcessor')return processor(name==='RegisterProcessor',a);
            if(name==='get_updateSuccessFlags')return x.updateSuccessFlags||0;
            if(name==='get_leftHandCommonGestures'||name==='get_rightHandCommonGestures')
                return commonFor(name.startsWith('get_left')?1:2);
            if(provider)return provider.call(x,name,args);
            if(name==='get_leftHand'||name==='get_rightHand')return name==='get_leftHand'?x.leftHand:x.rightHand;
            const isTry=name.startsWith('Try');
            const mode=args.length>(isTry?2:1)?b:0;
            const item=a!==1&&a!==2?null:name.endsWith('CommonGestures')?commonFor(a):a===1?x.leftHand:x.rightHand;
            if(isTry){S.write(args[args.length-1],mode===0?item:null);return +(mode===0&&!!item)}
            if(mode!==0||!item)throw Error('Unavailable XR hand or extrapolation mode');
            return item;
        }
        if(type==='XR.Hands.XRCommonHandGestures')return common(x.side,name,a);
        if(type==='XR.Hands.XRHand'){
            if(name==='get_isTracked')return +(subsystem.running&&tracked(x.side));
            if(name==='get_handedness')return x.side;
            if(name==='get_rootPose')return trackingPose(x.side,0)||emptyPose();
            if(name==='GetJoint'){
                if(!(a>0&&a<=26))throw S.exception('Invalid joint index','System.IndexOutOfRangeException');
                return sampleJoint(x.side,a-1);
            }
        }
        if(type==='XR.Hands.XRHandJoint'){
            if(name==='get_id')return x.index+1;
            if(name==='get_handedness')return x.side;
            if(name==='get_trackingState'||name==='TryGetPose'){
                const value=readHand(x.side)?.[x.index];
                if(name==='get_trackingState'){
                    const motion=S.doc.xr?.jointMotion&&S.xrDevices?.jointMotion(x.side,x.index);
                    return !value?0:2|(motion?.velocity?4:0)|(motion?.angularVelocity?8:0);
                }
                // S.write owns the value copy for the caller's out parameter.
                S.write(a,value||emptyPose());
                return +!!value;
            }
            // Tracking provides no joint radius. Velocity is available only
            // between two valid poses in the same uninterrupted sequence.
            if(name==='TryGetRadius'){S.write(a,0);return 0}
            if(name==='TryGetLinearVelocity'||name==='TryGetAngularVelocity'){
                const sample=S.xrDevices?.jointMotion(x.side,x.index);
                const value=name==='TryGetLinearVelocity'?sample?.velocity:sample?.angularVelocity;
                S.write(a,value||v());return +!!value;
            }
        }
        throw Error('Unsupported spatial operation '+type+'.'+name);
    }
    return {slots,managers,setRunning,rebase,offset,pose,tracked,readHand,trackingPose,localPose,common,get subsystem(){return subsystem},provider,update,updateHands,surface,finish,curl,flexion,matches,call};
}
