// Input adapters use the same tracking-space conversion as XR Hands. A
// disconnected source differs from a tracked source whose value is zero.
function polyActionDevices(M,S,settings){
    const {v,v2,q,len,sub,clamp,copy}=M;
    const handLayouts=new Set(['xrhanddevice','trackeddevice','handinteraction','metaaimhand','xrcontroller','hololenshand','khrsimplecontroller']);
    const conventional=new Set(['mouse','pointer','touchscreen','keyboard','gamepad','joystick','pen','*']);
    const headLayouts=new Set(['xrhmd','handheldarinputdevice']);
    const axes=new Set(['primary2daxis','thumbstick','joystick','secondary2daxis','touchpad']);
    const injected=[null,null,null];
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
        if(!data){mouse=null;return}
        const a=data.scroll,x=a?.x??a?.[0]??0,y=a?.y??a?.[1]??0;
        if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Expected a finite scroll vector');
        mouse={pose:data.position?poseInput(data):null,scroll:v2(x,y),click:+!!data.click,secondaryclick:+!!data.secondaryClick,
            tertiaryclick:+!!data.tertiaryClick};
    }
    function suspend(){
        pad=keys=gaze=mouse=touches=null;
        injected[1]=injected[2]=null;gesture=Object.create(null);
    }
    function setGamepad(state){
        if(!state){pad=null;return}
        const next=Object.create(null);
        for(const name of ['buttonSouth','buttonNorth','buttonWest','buttonEast','rightShoulder','leftShoulder',
            'startButton','selectButton','leftStickButton','rightStickButton'])next[name.toLowerCase()]=+!!state[name];
        for(const key of ['leftTrigger','rightTrigger'])next[key.toLowerCase()]=Number.isFinite(state[key])?clamp(state[key]):0;
        for(const key of ['leftStick','rightStick','dpad']){
            const a=state[key],x=a?.x??a?.[0]??0,y=a?.y??a?.[1]??0;
            if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Expected a finite gamepad vector');
            next[key.toLowerCase()]=v2(clamp(x,-1,1),clamp(y,-1,1));
        }
        pad=next;
    }
    function setKeys(names){
        if(!names){keys=null;return}
        if(!Array.isArray(names)||names.length>256)throw Error('Expected an array of key names');
        keys=new Set(names.map(k=>String(k).toLowerCase()));
    }
    let touches=null,gesture=Object.create(null),width=1280,height=width/(S.doc.aspect||1.5);
    function setController(side,state){
        if(side!==1&&side!==2)throw Error('Use 1 (left) or 2 (right) for controller channels');
        if(!state){injected[side]=null;return}
        const channels=Object.create(null);
        for(const key of ['primary2DAxis','secondary2DAxis']){
            const a=state[key];
            if(!a)continue;
            const x=a.x??a[0],y=a.y??a[1];
            if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Expected a finite controller axis');
            const d=Math.max(1,Math.hypot(x,y));
            channels[key.toLowerCase()]=v2(x/d,y/d);
        }
        for(const key of ['primaryButton','secondaryButton','menuButton','primary2DAxisClick','secondary2DAxisClick',
            'primary2DAxisTouch','secondary2DAxisTouch','primaryTouch','secondaryTouch'])
            channels[key.toLowerCase()]=+!!state[key];
        for(const key of ['trigger','grip']){
            const button=key+'Button',flag=key+'button';
            if(Number.isFinite(state[key]))channels[key]=clamp(state[key]);
            if(state[button]!==undefined||channels[key]!==undefined){
                channels[flag]=+(state[button]!==undefined?!!state[button]:channels[key]>=settings.defaultButtonPressPoint);
                channels[key+'pressed']=channels[flag];
                if(channels[key]===undefined)channels[key]=channels[flag];
            }
        }
        injected[side]=channels;
    }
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
        if(needsGestures)gestures();
        for(let i=1;i<=2;i++)if(S.spatial?.slots[i].Canceled)injected[i]=null;
    }
    function common(side,method){
        const value={};
        if(!S.spatial||!S.spatial.common(side,method,S.ref(value,'result')))return null;
        return value.result;
    }
    function hand(side,k,layout){
        const slot=S.spatial?.slots[side],channels=injected[side];
        const legacy=layout==='xrhanddevice'&&S.spatial?.subsystem.handSubsystemConfiguration?.xrHandDevicePoseSource===0;
        const base=layout==='metaaimhand'?'aim':legacy?'wrist':'grip';
        if(k==='deviceposition')k=base+'position';
        if(k==='devicerotation')k=base+'rotation';
        if(k==='trackingstate'||k==='istracked')k=base+k;
        if(k==='pointerposition')k='aimposition';
        if(k==='pointerrotation')k='aimrotation';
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
    function present(layout,side,k){
        if(axes.has(k)||/^(primary|secondary|menu)/.test(k))return !!injected[side]||!!S.spatial?.slots[side].Tracked;
        if(!S.spatial?.slots[side].Tracked)return false;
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
        if(handLayouts.has(c.device)){
            const k=c.name.split('/')[0];
            if(c.physical&&/^(grip|trigger)(button|pressed)?$/.test(k))return injected[c.side]?.[k]!==undefined;
            if(injected[c.side]?.[k]!==undefined)return true;
            return c.side?present(c.device,c.side,k):present(c.device,1,k)||present(c.device,2,k);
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
    function raw(c,delta,magnitude){
        const k=c.name.replace(/^primarytouch\//,''),at=k.lastIndexOf('/');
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
        if(c.device==='mouse'&&mouse){
            if(k==='leftbutton'||k==='click'||k==='press')return mouse.click;
            if(k==='rightbutton')return mouse.secondaryclick;
            if(k==='middlebutton')return mouse.tertiaryclick;
            if(k==='scroll')return mouse.scroll;
        }
        if(c.device==='touchscreengestureinputcontroller')
            return gesture[k]??(/position\d?$|^(drag|twofingerdrag)delta$/.test(k)?v2():0);
        if(!conventional.has(c.device))return 0;
        if(c.device==='gamepad'&&pad)return pad[k]??0;
        if(c.device==='keyboard'&&keys)return k==='anykey'?+(keys.size>0):+keys.has(k);
        if(c.device==='*'){
            if(k==='submit')return +(S.input.held||pad?.buttonsouth||keys?.has('enter')||keys?.has('space')||false);
            if(k==='cancel')return +(pad?.buttoneast||keys?.has('escape')||S.panel?.absolute('escape')||false);
        }
        if(k==='position')return pixels(p);
        if(k==='delta')return delta;
        if(k==='scroll'||k==='rightstick')return v2();
        if(S.panel&&S.doc.display&&['keyboard','gamepad','joystick'].includes(c.device)){
            if(k==='leftstick'||k==='dpad'||k==='stick')return copy(S.panel.axis);
            if(S.panel.direction(k)||c.device==='keyboard'&&!['space','enter','anykey'].includes(k))return S.panel.absolute(k);
            if(k==='anykey'&&S.panel.buttons.some(b=>b.owners))return 1;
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
    return {raw,available,tick,suspend,hasGamepad:()=>!!pad,hasKeys:()=>!!keys,hasMouse:()=>!!mouse,setController,setGamepad,setKeys,setMouse,setGaze,gaze:()=>gaze};
}
