// Input adapters use the same tracking-space conversion as XR Hands. A
// disconnected source differs from a tracked source whose value is zero.
// Match the float operations of the Input System axis and stick
// processors, including the radial magnitude and the final vector
// multiply. Device state, raw controller adapters and action bindings
// must agree at the thresholds as well as in the middle of the range.
function polyDeadzone(value,min,max,v2){
    const f=Math.fround;
    const axis=typeof value==='number';
    const x=f(axis?value:value.x),y=axis?0:f(value.y);
    const d=axis?Math.abs(x):f(Math.sqrt(x*x+y*y));
    const lo=f(min),hi=f(max);
    if(d<lo)return axis?0:v2();
    const scaled=d>hi?1:f(f(d-lo)/f(hi-lo));
    if(axis)return x<0?-scaled:scaled;
    if(scaled===0)return v2();
    const factor=f(scaled/d);
    return v2(f(x*factor),f(y*factor));
}

function polyActionDevices(M,S,settings,onScreen){
    const {v,v2,q,len,sub,clamp,copy}=M;
    const handLayouts=new Set(['xrhanddevice','trackeddevice','handinteraction','handinteractionposes','metaaimhand','xrcontroller','hololenshand','khrsimplecontroller']);
    const conventional=new Set(['mouse','pointer','touchscreen','keyboard','gamepad','joystick','pen','*']);
    const headLayouts=new Set(['xrhmd','handheldarinputdevice']);
    const axes=new Set(['primary2daxis','thumbstick','joystick','secondary2daxis','touchpad']);
    const controllers=S.controllers;
    let pad=null,keys=null,gaze=null,mouse=null;
    // Optional channels for local SDK adapters. These poses use Unity world
    // coordinates. An absent eye tracker deliberately leaves EyeGaze absent.
    function poseInput(data){
        if(!data)return null;
        const p=data.position,r=data.rotation;
        if(!p||!r)throw Error('Supply position and rotation for a spatial input');
        const a=[p.x??p[0],p.y??p[1],p.z??p[2],r.x??r[0],r.y??r[1],r.z??r[2],r.w??r[3]];
        if(!a.every(Number.isFinite)||Math.hypot(...a.slice(3))<.0001)throw Error('Invalid spatial input pose');
        return {position:v(a[0],a[1],a[2]),rotation:M.qnorm(q(a[3],a[4],a[5],a[6]))};
    }
    function setGaze(data){gaze=poseInput(data)}
    function setMouse(data){
        if(!data){mouse=null;S.screen.setMouse(null);return}
        const a=data.scroll,x=a?.x??a?.[0]??0,y=a?.y??a?.[1]??0;
        if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Expected a finite scroll vector');
        mouse={pose:data.position?poseInput(data):null,scroll:v2(x,y),click:+!!data.click,secondaryclick:+!!data.secondaryClick,
            tertiaryclick:+!!data.tertiaryClick};
        S.screen.setMouse(data);
    }
    function suspend(){
        pad=keys=gaze=mouse=touches=null;
        controllers.suspend();gesture=Object.create(null);
    }
    function setGamepad(state){
        if(!state){pad=null;S.legacy?.setGamepad(null);return}
        const next=Object.create(null);
        for(const name of ['buttonSouth','buttonNorth','buttonWest','buttonEast','rightShoulder','leftShoulder',
            'startButton','selectButton','leftStickButton','rightStickButton'])next[name.toLowerCase()]=+!!state[name];
        next.leftstickpress=next.leftstickbutton;next.rightstickpress=next.rightstickbutton;
        for(const key of ['leftTrigger','rightTrigger'])next[key.toLowerCase()]=Number.isFinite(state[key])?clamp(state[key]):0;
        for(const key of ['leftStick','rightStick','dpad']){
            const a=state[key],x=a?.x??a?.[0]??0,y=a?.y??a?.[1]??0;
            if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Expected a finite gamepad vector');
            next[key.toLowerCase()]=v2(clamp(x,-1,1),clamp(y,-1,1));
        }
        next.rawSticks=!!state.rawSticks;
        next.touchpadbutton=+!!state.touchpadButton;
        next.layout=typeof state.layout==='string'?state.layout:null;
        S.legacy?.setGamepad(state);
        pad=next;
    }
    function setKeys(names){
        S.legacy?.setKeys(names);
        if(!names){keys=null;return}
        if(!Array.isArray(names)||names.length>256)throw Error('Expected an array of key names');
        keys=new Set(names.map(k=>String(k).toLowerCase().replace(/^digit([0-9])$/,'$1')));
    }
    let touches=null,gesture=Object.create(null),width=S.doc.viewportWidth||1280,height=width/(S.doc.aspect||1.5);
    const setController=controllers.set;
    // Gesture controls are expressed in the same pixels as Screen and
    // Pointer. A second contact starts a new sequence, as does changing
    // which hand is pinching. Losing tracking must never manufacture a tap.
    function pixels(p){return v2(p.x*width,p.y*height)}
    function diff(a,b){return v2(a.x-b.x,a.y-b.y)}
    function center(a,b){return v2((a.x+b.x)/2,(a.y+b.y)/2)}
    function gestures(){
        const slots=S.contacts?S.contacts.gestureSlots():S.spatial?.slots||[],active=[];
        for(const p of slots)if(p.Held&&p.Tracked&&!p.Canceled)active.push(p);
        if(!S.contacts&&!active.length&&S.input.held&&!slots.some(p=>p.Canceled&&p.Up))
            active.push({Source:3,Viewport:S.input.point});
        const g=gesture=Object.create(null),now=S.time.unscaledTime;
        g.fingercount=active.length;
        if(active.length!==1&&active.length!==2){
            if(!active.length&&touches?.canTap&&now-touches.time<=settings.defaultTapTime){
                const p=slots.find(s=>s.Source===touches.id);
                if((!p&&!S.contacts||p?.Up&&!p.Canceled)&&len(sub(pixels(p?p.Viewport:S.input.point),touches.a))<=settings.tapRadius)
                    g.tapstartposition=touches.a;
            }
            touches=null;
            return;
        }
        const id=active[0].Source,id2=active[1]?.Source;
        const a=pixels(active[0].Viewport),b=active[1]&&pixels(active[1].Viewport);
        if(!touches||touches.id!==id||touches.id2!==id2)
            touches={id,id2,a,b,last:a,last2:b,time:now,canTap:!b&&!touches?.b};
        const t=touches;
        if(!b){
            if(len(sub(a,t.a))>settings.tapRadius)t.canTap=false;
            g.dragstartposition=t.a;g.dragcurrentposition=a;g.dragdelta=diff(a,t.last);
        }else{
            const d=diff(b,a),last=diff(t.last2,t.last);
            g.pinchstartposition1=g.twiststartposition1=g.twofingerdragstartposition1=t.a;
            g.pinchstartposition2=g.twiststartposition2=g.twofingerdragstartposition2=t.b;
            g.pinchgap=len(d);g.pinchgapdelta=g.pinchgap-len(last);
            g.twistdeltarotation=g.pinchgap>1e-6&&len(last)>1e-6?
                Math.atan2(last.x*d.y-last.y*d.x,last.x*d.x+last.y*d.y)*180/Math.PI:0;
            g.twofingerdragcurrentposition=center(a,b);
            g.twofingerdragdelta=diff(g.twofingerdragcurrentposition,center(t.last,t.last2));
        }
        t.last=a;t.last2=b;
    }
    function tick(w,h,needsGestures){
        if(height!==h||width!==w)touches=null;
        height=h;width=w;
        if(mouse&&S.screen.mouse)mouse.scroll=S.screen.mouse.scroll;
        if(needsGestures)gestures();
    }
    function common(side,method){
        const value={};
        if(!S.spatial||!S.spatial.common(side,method,S.ref(value,'result')))return null;
        return value.result;
    }
    const fingers={middle:15,ring:20,little:25};
    const pinchField=/^(?:(middle|ring|little)pressed|pinchstrength(middle|ring|little))$/;
    function finger(side,tip){
        const {pose}=S.spatial;
        return M.pinchStrength(pose(side,5)?.position,pose(side,tip)?.position,
            pose(side,7)?.position,pose(side,22)?.position);
    }
    function hand(side,k,layout){
        const slot=S.spatial?.slots[side],channels=controllers.get(side);
        const legacy=layout==='xrhanddevice'&&S.spatial?.subsystem.handSubsystemConfiguration?.xrHandDevicePoseSource===0;
        const base=layout==='metaaimhand'?'aim':legacy?'wrist':'grip';
        if(k==='deviceposition')k=base+'position';
        if(k==='devicerotation')k=base+'rotation';
        if(k==='trackingstate'||k==='istracked')k=base+k;
        if(k.startsWith('pointer')&&k!=='pointeractivated')k='aim'+k.slice(7);
        if(k==='thumbstick'||k==='joystick')k='primary2daxis';
        if(k==='touchpad')k='secondary2daxis';
        if(channels&&channels[k]!==undefined)return channels[k];
        if(axes.has(k))return v2();
        const match=/^(wrist|aim|poke|grip|pinch)(position|rotation|trackingstate|istracked)$/.exec(k);
        if(match){
            const grip=match[1];
            const pose=legacy&&grip==='pinch'?S.spatial.trackingPose(side,5):grip==='wrist'?S.spatial?.trackingPose(side,0):
                common(side,'TryGet'+grip[0].toUpperCase()+grip.slice(1)+'Pose');
            if(match[2]==='position')return pose?pose.position:v();
            if(match[2]==='rotation')return pose?pose.rotation:q(0,0,0,0);
            if(match[2]==='trackingstate')return pose?3:0;
            return +!!pose;
        }
        if(!slot?.Tracked)return 0;
        // A projected panel contact must not latch a hand action. The index
        // signal comes from SPECS. Separate fingertips can pinch at once,
        // and incomplete landmarks cannot imply a pressed button.
        if(layout==='metaaimhand'){
            if(k==='aimflags'){
                if(slot.screenDirect)return 3;
                let flags=3|(slot.Held?4:0);
                if(finger(side,15)>.8)flags|=8;
                if(finger(side,20)>.8)flags|=16;
                if(finger(side,25)>.8)flags|=32;
                return flags;
            }
            if(slot.screenDirect)return 0;
            if(k==='indexpressed')return +(Math.fround(slot.Strength)>Math.fround(.8));
            const field=pinchField.exec(k);
            if(field){
                const strength=Math.fround(finger(side,fingers[field[1]||field[2]])||0);
                return field[1]?+(strength>Math.fround(.8)):strength;
            }
        }
        if(slot.screenDirect&&/^(pinchvalue|pinchstrengthindex|pinchtouched|indexpressed)$/.test(k))return 0;
        switch(k){
            case 'aimflags':return 3|(slot.Held?4:0);
            case 'pointeractivatevalue':case 'pinchvalue':case 'aimactivatevalue':case 'trigger':
            case 'pinchstrengthindex':case 'select':return slot.Strength;
            case 'pinchtouched':case 'aimactivated':case 'triggerpressed':case 'indexpressed':
            case 'triggerbutton':case 'pointeractivated':case 'selectpressed':case '*':return slot.Held;
            case 'pinchready':case 'aimactivateready':return 1;
            case 'graspvalue':case 'grip':case 'squeeze':return common(side,'TryGetGraspValue')||0;
            case 'graspfirm':case 'grippressed':case 'gripbutton':case 'squeezepressed':return common(side,'TryGetGraspFirmState')||0;
            case 'graspready':return +(common(side,'TryGetGraspValue')!==null);
            default:return 0;
        }
    }
    // OpenXR exposes pose controls as both flat fields and nested
    // PoseControl paths. Normalize only the device-side lookup. Keep the
    // public binding path and the concrete control identity unchanged.
    function posePath(layout,k){
        if(layout!=='handinteractionposes'&&layout!=='handinteraction'&&layout!=='xrcontroller')return k;
        const path=/^(pointer|aim|poke|pinch|grip|device)(?:pose)?\/(position|rotation|istracked|trackingstate)(\/.*)?$/.exec(k);
        return path?path[1]+path[2]+(path[3]||''):k;
    }
    function present(layout,side,k){
        if(axes.has(k)||/^(primary|secondary|menu)/.test(k))return !!controllers.get(side)||!!S.spatial?.slots[side].Tracked;
        if(!S.spatial?.slots[side].Tracked)return false;
        if(layout==='metaaimhand'){
            const field=pinchField.exec(k);
            if(field)return !S.spatial.slots[side].screenDirect&&finger(side,fingers[field[1]||field[2]])!==null;
        }
        if(k.endsWith('position')||k.endsWith('rotation')){
            if(k.startsWith('aim')||k.startsWith('pointer')||layout==='metaaimhand')return true;
            if(k.startsWith('poke'))return !!S.spatial.pose(side,10);
            if(k.startsWith('pinch'))return !!S.spatial.pose(side,5)&&!!S.spatial.pose(side,10);
            return !!S.spatial.pose(side,k.startsWith('wrist')||layout==='xrhanddevice'&&
                S.spatial.subsystem.handSubsystemConfiguration?.xrHandDevicePoseSource===0?0:1);
        }
        return true;
    }
    function available(c){
        if(c.sourceDevice)return c.sourceDevice.added&&!c.sourceDevice.disabled;
        // A pen exists only when the game adds one. A pinch belongs to
        // the Touchscreen and must not activate a parallel Pen composite.
        if(c.device==='pen')return false;
        if(c.requiredLayout&&!S.actions?.layouts?.basedOn(S.actions.padLayout(),c.requiredLayout))return false;
        if(handLayouts.has(c.device)){
            const k=posePath(c.device,c.name).split('/')[0];
            if(c.physical&&/^(grip|trigger)(button|pressed)?$/.test(k))return controllers.get(c.side)?.[k]!==undefined;
            if(controllers.get(c.side)?.[k]!==undefined)return true;
            return c.side?present(c.device,c.side,k):present(c.device,1,k)||present(c.device,2,k);
        }
        if(c.physical){
            if(onScreen?.has(c.device))return true;
            if(c.device==='gamepad')return !!pad||!!S.panel?.driving||!!S.panel?.dual;
            if(c.device==='keyboard')return !!keys;
            if(c.device==='mouse'||c.device==='pointer')return !!mouse;
        }
        if(headLayouts.has(c.device))return !!S.map[S.doc.camera];
        if(c.device==='eyegaze')return !!gaze;
        if(c.device==='androidmouseinteraction')return !!(c.name.startsWith('aim')?mouse?.pose:mouse);
        return c.device==='touchscreengestureinputcontroller'||conventional.has(c.device);
    }
    function head(k){
        const camera=S.map[S.doc.camera],w=camera&&S.world(camera);
        const pose=w&&(S.spatial?.localPose({position:w.p,rotation:w.q})||{position:w.p,rotation:w.q});
        if(k==='trackingstate')return pose?3:0;
        if(k==='istracked')return +!!pose;
        if(k==='deviceposition'||k==='centereyeposition')return pose?pose.position:v();
        if(k==='devicerotation'||k==='centereyerotation')return pose?pose.rotation:q(0,0,0,0);
        return 0;
    }
    function channel(x,k){
        if(!x||typeof x!=='object')return 0;
        if(k==='right')return Math.max(0,x.x);
        if(k==='left')return Math.max(0,-x.x);
        if(k==='up')return Math.max(0,x.y);
        if(k==='down')return Math.max(0,-x.y);
        return /^[xyzw]$/.test(k)?x[k]||0:0;
    }
    // The extension API also accepts values already processed by a host
    // Input System. On-screen sticks and Bluetooth events supply raw axes.
    // The vector uses a radial dead zone. Each child axis has its own
    // one-dimensional processor, including the four directional buttons.
    function stick(c){
        if(c.device!=='gamepad'&&c.device!=='joystick')return null;
        const parts=/^(leftstick|rightstick|stick)(?:\/(left|right|up|down|x|y))?$/.exec(c.name);
        if(!parts)return null;
        const [,key,part]=parts;
        let raw=onScreen?.value(c.device,key),process=true;
        if(c.device==='gamepad'&&pad?.[key]&&(!raw||len(pad[key])>len(raw))){
            raw=pad[key];process=pad.rawSticks;
        }
        // Movement already passed through the hand pad dead zone.
        if(c.device==='gamepad'&&S.panel?.driving&&key==='leftstick'&&
           (!raw||Math.abs(S.panel.axis.x)>len(raw))){raw=v2(S.panel.axis.x,0);process=false}
        if(c.device==='gamepad'&&S.panel?.dual){
            const axis=key==='rightstick'?S.panel.rightAxis:S.panel.axis;
            if(!raw||len(axis)>len(raw)){raw=axis;process=false}
        }
        if(!raw)return null;
        const lo=settings.defaultDeadzoneMin,hi=settings.defaultDeadzoneMax;
        if(part){
            const x=channel(raw,part);
            return {raw:x,value:process?polyDeadzone(x,lo,hi,v2):x};
        }
        return {raw,value:process?polyDeadzone(raw,lo,hi,v2):v2(raw.x,raw.y),processed:!process};
    }
    function raw(c,delta,magnitude){
        const k=posePath(c.device,c.name.replace(/^primarytouch\//,'')),at=k.lastIndexOf('/');
        if(c.device==='eyegaze'||c.device==='androidmouseinteraction'&&k.startsWith('aim')){
            const rawPose=c.device==='eyegaze'?gaze:mouse?.pose;
            const pose=rawPose&&(S.spatial?.localPose(rawPose)||rawPose);
            const field=k.split('/');
            if(field[1]==='istracked')return +!!pose;
            if(field[1]==='trackingstate')return pose?3:0;
            if(field[1]==='position'||field[1]==='rotation'){
                const value=pose?pose[field[1]]:field[1]==='position'?v():q(0,0,0,0);
                return field[2]?channel(value,field[2]):value;
            }
            return pose?{position:pose.position,rotation:pose.rotation,isTracked:1,trackingState:3}:0;
        }
        if(at>=0)return channel(raw({device:c.device,name:k.slice(0,at),side:c.side},delta,magnitude),k.slice(at+1));
        // Driving is an explicit virtual controller. A touch HUD can
        // publish the same controls at rest, so arbitrate by actuation
        // before suppressing the implicit pointer-to-keyboard fallback.
        if(c.device==='gamepad'&&S.panel?.dual&&(k==='leftstick'||k==='rightstick'))
            return stick(c).raw;
        if(c.device==='gamepad'&&S.panel?.driving){
            const axis=S.panel.axis;
            let value=k==='leftstick'?v2(axis.x,0):
                k==='righttrigger'||k==='righttriggerbutton'?Math.max(0,axis.y):
                k==='lefttrigger'||k==='lefttriggerbutton'?Math.max(0,-axis.y):null;
            if(value!==null){
                const physical=pad?.[k]??pad?.[k+'button'],hud=onScreen?.value(c.device,k);
                if(physical!=null&&magnitude(physical)>magnitude(value))value=physical;
                if(hud!=null&&magnitude(hud)>magnitude(value))value=hud;
                return value;
            }
        }
        const assigned=S.panel?.assigned(c);
        if(assigned?.owners)return 1;
        if(onScreen?.busy()){
            // Do not also translate a stick drag into implicit WASD or
            // submit events. Still accept explicit physical controls.
            const local=onScreen.value(c.device,k);
            if(local!==undefined){
                if(c.device==='gamepad'&&pad){
                    const physical=pad[k]??pad[k+'button'];
                    if(physical!=null&&magnitude(physical)>magnitude(local))return physical;
                }else if(c.device==='keyboard'&&keys?.has(k))return 1;
                else if(c.device==='mouse'&&mouse)return mouse[k]||local;
                return local;
            }
            if(c.device==='gamepad'&&!pad||c.device==='keyboard'&&!keys||c.device==='joystick')
                return /^(leftstick|rightstick|stick|dpad)$/.test(k)?v2():0;
        }
        const p=S.input.point;
        if(handLayouts.has(c.device)){
            if(c.side)return hand(c.side,k,c.device);
            if(!present(c.device,1,k))return hand(2,k,c.device);
            if(!present(c.device,2,k))return hand(1,k,c.device);
            const l=hand(1,k,c.device),r=hand(2,k,c.device);
            return magnitude(l)>magnitude(r)?l:r;
        }
        if(headLayouts.has(c.device))return head(k);
        if(c.device==='androidmouseinteraction')return mouse?.[k]??(k==='scroll'?v2():0);
        if(c.physical&&!available(c))return 0;
        if((c.device==='mouse'||c.device==='pointer'&&c.physical)&&mouse){
            if(k==='leftbutton'||k==='click'||k==='press')return mouse.click;
            if(k==='rightbutton')return mouse.secondaryclick;
            if(k==='middlebutton')return mouse.tertiaryclick;
            if(k==='scroll')return mouse.scroll;
        }
        if(c.device==='touchscreengestureinputcontroller')
            return gesture[k]??(/position\d?$|^(drag|twofingerdrag)delta$/.test(k)?v2():0);
        if(!conventional.has(c.device))return 0;
        if(c.device==='gamepad'&&pad){
            const axis=/^(leftstick|rightstick|dpad)\/(left|right|up|down|x|y)$/.exec(k);
            if(!axis)return pad[k]??pad[k+'button']??0;
            const a=pad[axis[1]],p=axis[2];
            if(p==='x'||p==='y')return a[p];
            return Math.max(0,p==='left'?-a.x:p==='right'?a.x:p==='down'?-a.y:a.y);
        }
        if(c.device==='keyboard'&&(k==='imeselected'||k==='imeselectedobsoletekey'))
            return +(!!S.softInput?.imeSelected()||!!keys?.has('imeselected'));
        if(c.device==='keyboard'&&keys){
            // An idle external keyboard must not swallow captured pad input.
            if(S.panel?.dual&&S.panel.direction(k))return keys.has(k)?1:S.panel.absolute(k);
            if(k==='anykey')return +(keys.size>0||S.panel?.dual&&S.panel.anyHeld());
            if(k==='shift'||k==='ctrl'||k==='alt'||k==='meta')return +(keys.has(k)||keys.has('left'+k)||keys.has('right'+k));
            return +keys.has(k);
        }
        if(assigned)return 0;
        if(c.device==='*'){
            // Input System's wildcards follow control usages. A pointer
            // click has its own action and must not submit selection too.
            if(k==='submit')return +(pad?.buttonsouth||keys?.has('enter')||S.panel?.absolute('enter')||false);
            if(k==='cancel')return +(pad?.buttoneast||keys?.has('escape')||S.panel?.absolute('escape')||false);
        }
        // Until an input source has actually sampled a position, the
        // synthetic mouse's state is zero. The initial ray through the
        // centre of the panel is not a mouse movement.
        if(k==='position')return c.device==='mouse'&&!mouse&&!S.input.sampled?v2():pixels(p);
        if(k==='delta')return delta;
        if(k==='scroll'||k==='rightstick')return v2();
        if(S.panel&&S.doc.display&&['keyboard','gamepad','joystick'].includes(c.device)){
            if(k==='leftstick'||k==='dpad'||k==='stick')return copy(S.panel.axis);
            if(S.panel.direction(k)||c.device==='keyboard'&&!['space','enter','anykey'].includes(k))return S.panel.absolute(k);
            if(k==='anykey'&&(S.panel.buttons.some(b=>b.owners)||S.panel.dual&&S.panel.anyHeld()))return 1;
        }
        if(k==='leftstick'||k==='dpad'||k==='stick')return v2(p.x*2-1,p.y*2-1);
        if(['click','submit','tip','press','trigger','leftbutton','space','enter','anykey','buttonsouth','righttrigger','righttriggerbutton'].includes(k))
            return +S.input.held;
        if(k==='cancel')return S.panel?.absolute('escape')||0;
        if(k==='w'||k==='uparrow')return +(p.y>.72);
        if(k==='s'||k==='downarrow')return +(p.y<.28);
        if(k==='d'||k==='rightarrow')return +(p.x>.72);
        if(k==='a'||k==='leftarrow')return +(p.x<.28);
        return 0;
    }
    // The binding path identifies a layout. An InputControl path identifies
    // the concrete device. Keep both, so stored overrides stay portable.
    const labels=Object.create(null);
    for(const key of ['leftArrow','rightArrow','upArrow','downArrow','leftShift','rightShift','leftCtrl','rightCtrl',
        'leftAlt','rightAlt','leftMeta','rightMeta','anyKey','backspace','pageUp','pageDown',
        'leftStick','rightStick','buttonNorth','buttonSouth','buttonEast','buttonWest','leftShoulder','rightShoulder',
        'leftTrigger','rightTrigger','leftStickPress','rightStickPress','leftButton','rightButton','middleButton',
        'pinchTouched','pinchValue','primaryButton','secondaryButton','triggerPressed','gripPressed','primary2DAxis',
        'primaryTouch','trackingState','devicePosition','deviceRotation','isTracked'])
        labels[key.toLowerCase()]=key;
    const titles={dpad:'D-Pad',ctrl:'Control',leftctrl:'Left Control',rightctrl:'Right Control',
        leftstickpress:'Left Stick Press',rightstickpress:'Right Stick Press'};
    const compact={buttonsouth:'A',buttoneast:'B',buttonnorth:'Y',buttonwest:'X',leftstick:'LS',rightstick:'RS',
        leftshoulder:'LB',rightshoulder:'RB',lefttrigger:'LT',righttrigger:'RT',leftstickpress:'LS',rightstickpress:'RS',
        leftbutton:'LMB',rightbutton:'RMB',middlebutton:'MMB'};
    const face=k=>labels[k]||k;
    function describe(c){
        if(c.layout)return {name:c.name,display:c.name,short:null,path:'/'+c.name,layout:c.layout};
        const parts=c.name.split('/'),leaf=parts[parts.length-1];
        const title=c.device==='keyboard'&&S.doc.keyLayout?.[leaf];
        const name=title?title[0]:face(leaf);
        let layout=null;
        if(c.device==='keyboard')layout=leaf==='anykey'?'AnyKey':/^(shift|ctrl|alt)$/.test(leaf)?'DiscreteButton':leaf==='imeselected'?'Button':'Key';
        else if(c.device==='gamepad'){
            if(leaf==='dpad')layout='Dpad';
            else if(leaf==='leftstick'||leaf==='rightstick')layout='Stick';
            else if(leaf==='x'||leaf==='y')layout='Axis';
            else layout='Button';
        }
        if(title)return {layout,name,display:title[1],short:title[2]??null,path:'/'+c.deviceLayout+'/'+name};
        const display=parts.map(k=>Object.prototype.hasOwnProperty.call(titles,k)?titles[k]:
            face(k).replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,ch=>ch.toUpperCase())).join(' ');
        const short=parts.length>1?display:Object.prototype.hasOwnProperty.call(compact,leaf)?compact[leaf]:null;
        const side=c.side===1?'Left':c.side===2?'Right':'';
        return {layout,name,display,short,path:'/'+c.deviceLayout+side+'/'+parts.map(face).join('/')};
    }
    function candidates(){
        const result=[];
        const add=(path,kind,value)=>{if(value>0)result.push({path,kind,value})};
        if(keys)for(const key of keys){
            if(!/^[a-z0-9]+$/i.test(key))continue;
            const name=key.replace(/^digit([0-9])$/,'$1').replace(/(left|up|right|down)arrow$/,'$1Arrow')
                .replace(/^(left|right)(shift|ctrl|alt|meta)$/,(_,a,b)=>a+b[0].toUpperCase()+b.slice(1));
            add('<Keyboard>/'+name,'Button',1);
        }
        if(pad){
            for(const key of ['buttonSouth','buttonNorth','buttonWest','buttonEast','rightShoulder','leftShoulder',
                'startButton','selectButton','leftStickButton','rightStickButton','leftTrigger','rightTrigger'])
                add('<Gamepad>/'+key.replace(/StickButton$/,'StickPress').replace(/^(start|select)Button$/,'$1'),'Button',pad[key.toLowerCase()]);
            for(const key of ['leftStick','rightStick','dpad']){
                const a=pad[key.toLowerCase()];
                add('<Gamepad>/'+key,'Vector2',len(a));
                if(key==='dpad')for(const [side,n] of [['left',-a.x],['right',a.x],['up',a.y],['down',-a.y]])
                    add('<Gamepad>/dpad/'+side,'Button',n);
            }
        }
        if(mouse){
            add('<Mouse>/leftButton','Button',mouse.click);
            add('<Mouse>/rightButton','Button',mouse.secondaryclick);
            add('<Mouse>/middleButton','Button',mouse.tertiaryclick);
        }
        for(const side of [1,2]){
            const suffix=side===1?'{LeftHand}':'{RightHand}';
            // A PolyScreen ray survives the physical-to-panel projection.
            // Its skeleton stays in stage space. Never turn a direct poke
            // into a new pinch binding or require a wrist pose on a panel.
            const slot=S.spatial?.slots[side];
            if(slot?.Tracked&&!slot.screenDirect&&(slot.Mode===1||S.spatial.tracked(side)))
                add('<HandInteraction>'+suffix+'/pinchTouched','Button',+!!slot.Held);
            const d=controllers.get(side);
            if(d){
                for(const key of ['triggerPressed','gripPressed','primaryButton','secondaryButton'])
                    add('<XRController>'+suffix+'/'+key,'Button',+!!d[key.toLowerCase()]);
                if(d.primary2daxis)add('<XRController>'+suffix+'/primary2DAxis','Vector2',len(d.primary2daxis));
            }
        }
        return result;
    }
    return {gamepadLayout:()=>pad?.layout,trackedLayout:layout=>handLayouts.has(layout),raw,stick,available,tick,suspend,candidates,describe,hasGamepad:()=>!!pad||!!S.panel?.driving||!!S.panel?.dual||!!onScreen?.has('gamepad'),hasKeys:()=>!!keys||!!onScreen?.has('keyboard'),hasMouse:()=>!!mouse||!!onScreen?.has('mouse'),setController,setGamepad,setKeys,setMouse,setGaze,gaze:()=>gaze};
}
