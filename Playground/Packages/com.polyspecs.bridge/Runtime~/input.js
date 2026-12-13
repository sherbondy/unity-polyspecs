// Runtime subset of Unity's Input System. Control paths are data. Each action
// and reference resolves to a single object to share subscriptions and state.
function polyActions(M,S){
    const {v,v2,q,ar,sub,len,scale,copy,clamp}=M;
    const actions=[],devices=Object.create(null),controls=Object.create(null);
    const tracked=[false,false,false];
    let lastPoint=null,delta=v2(),handsAvailable=false,deviceChange=null;
    const width=1280;
    let height=width/(S.doc.aspect||1.5);
    const frame=()=>S.time.frameCount;
    const clock=()=>S.time.unscaledTime;
    const lower=x=>String(x||'').toLowerCase();
    function control(path){
        const key=lower(path);
        if(!controls[key]){
            const match=key.match(/^<([^>]+)>(?:\{([^}]+)\})?\/(.+)$/);
            const device=match&&match[1],side=!match||!match[2]?0:match[2]==='lefthand'?1:2;
            const name=match?match[3]:'';
            controls[key]={path,name,device,side,pressed:false,down:-1,up:-1};
        }
        return controls[key];
    }
    function device(type,side=0){
        const key='<'+type+'>'+(side?(side===1?'{LeftHand}':'{RightHand}'):'');
        return devices[key]||(devices[key]={path:key,side,device:lower(type),layout:type,name:type+(side===1?'Left':side===2?'Right':'')});
    }
    function common(side,method){
        const value={};
        if(!S.spatial||!S.spatial.common(side,method,S.ref(value,'result')))return null;
        return value.result;
    }
    function handValue(side,k,isHand){
        const legacy=isHand&&S.spatial?.subsystem.handSubsystemConfiguration?.xrHandDevicePoseSource===0;
        if(k==='deviceposition')k=legacy?'wristposition':'gripposition';
        if(k==='devicerotation')k=legacy?'wristrotation':'griprotation';
        if(k==='trackingstate')k='griptrackingstate';
        if(k==='istracked')k='gripistracked';
        if(k==='pointerposition')k='aimposition';
        if(k==='pointerrotation')k='aimrotation';
        const match=/^(wrist|aim|poke|grip|pinch)(position|rotation|trackingstate|istracked)$/.exec(k);
        if(match){
            const grip=match[1];
            const pose=legacy&&grip==='pinch'?S.spatial.trackingPose(side,5):grip==='wrist'?S.spatial&&S.spatial.trackingPose(side,0):
                common(side,'TryGet'+grip[0].toUpperCase()+grip.slice(1)+'Pose');
            if(match[2]==='position')return pose?pose.position:v();
            if(match[2]==='rotation')return pose?pose.rotation:q();
            if(match[2]==='trackingstate')return pose?3:0;
            return +!!pose;
        }
        const slot=S.spatial&&S.spatial.slots[side];
        if(!slot||!slot.Tracked)return 0;
        switch(k){
            case 'pinchvalue':case 'aimactivatevalue':case 'trigger':case 'pinchstrengthindex':case 'select':return slot.Strength;
            case 'pinchtouched':case 'aimactivated':case 'triggerpressed':case 'indexpressed':case 'selectpressed':return slot.Held;
            case 'pinchready':case 'aimactivateready':return 1;
            case 'graspvalue':case 'grip':return common(side,'TryGetGraspValue')||0;
            case 'graspfirm':case 'grippressed':return common(side,'TryGetGraspFirmState')||0;
            case 'graspready':return +(common(side,'TryGetGraspValue')!==null);
            default:return 0;
        }
    }
    function magnitude(value){
        return typeof value==='number'?Math.abs(value):!value?0:value.w!==undefined?1:len(value);
    }
    // Inspect enabled actions, including PlayerInput map switches. Exclude
    // navigation maps and pointer-backed actions from the auxiliary keys.
    let profileCache=null;
    function profile(){
        if(profileCache)return profileCache;
        let movement=false;
        const keys=new Set();
        for(const action of actions){
            if(!action.enabled||/^(ui|menu|navigation|system)$/i.test(action.map?.name||''))continue;
            const paths=action.bindings.filter(b=>b.path).map(b=>control(b.path));
            if(paths.some(c=>c.device==='gamepad'&&(c.name==='leftstick'||c.name==='dpad'||c.name.startsWith('leftstick/')))||
                paths.some(c=>c.device==='keyboard'&&S.panel.direction(c.name))&&
                (action.bindings.some(b=>/^2dvector|^1daxis/i.test(b.composite||''))||/move|walk|steer|locomot|horizontal|vertical/i.test(action.name)))
                movement=true;
            if(paths.some(c=>['press','primarytouch/press','space','enter','buttonsouth','leftbutton','righttrigger'].includes(c.name)))continue;
            const extra=paths.find(c=>c.device==='keyboard'&&/^[a-z0-9]$/.test(c.name)&&!S.panel.direction(c.name));
            if(extra)keys.add(extra.name);
        }
        return profileCache={movement,keys:Array.from(keys).sort().join('').slice(0,6)};
    }
    function raw(c){
        const k=c.name,p=S.input.point;
        if(['xrhanddevice','trackeddevice','handinteraction','metaaimhand','xrcontroller'].includes(c.device)){
            const hand=c.device==='xrhanddevice';
            if(c.side)return handValue(c.side,k,hand);
            const l=handValue(1,k,hand),r=handValue(2,k,hand);
            return magnitude(l)>magnitude(r)?l:r;
        }
        if(!['pointer','mouse','touchscreen','keyboard','gamepad'].includes(c.device))return 0;
        const key=k.replace(/^primarytouch\//,'');
        if(key==='position')return v2(p.x*width,p.y*height);
        if(key==='delta')return delta;
        if(key==='scroll')return v2();
        if(S.panel&&S.doc.display&&(c.device==='keyboard'||c.device==='gamepad')){
            if(key==='leftstick'||key==='dpad')return copy(S.panel.axis);
            if(S.panel.direction(key)||c.device==='keyboard'&&!['space','enter','anykey'].includes(key))return S.panel.absolute(key);
            if(key==='anykey'&&S.panel.buttons.some(b=>b.owners))return 1;
        }
        if(key==='leftstick'||key==='dpad')return v2(p.x*2-1,p.y*2-1);
        if(['press','leftbutton','space','enter','anykey','buttonsouth','righttrigger','righttriggerbutton'].includes(key))return +S.input.held;
        if(key==='w'||key==='uparrow')return +(p.y>.72);
        if(key==='s'||key==='downarrow')return +(p.y<.28);
        if(key==='d'||key==='rightarrow')return +(p.x>.72);
        if(key==='a'||key==='leftarrow')return +(p.x<.28);
        return 0;
    }
    function read(c){
        if(c.stamp!==frame()){
            c.stamp=frame();
            const value=raw(c),on=magnitude(value)>=(c.pressed?.375:.5);
            if(on!==c.pressed){
                c.pressed=on;
                c[on?'down':'up']=frame();
            }
            if(['press','leftbutton','primarytouch/press','space','enter','anykey','buttonsouth'].includes(c.name)){
                if(S.input.down)c.down=frame();
                if(S.input.up)c.up=frame();
            }
            c.value=value;
        }
        return copy(c.value);
    }
    function sample(a){
        let best=-1,value=0,used=null,interaction=null;
        const bindings=a.bindings;
        for(let i=0;i<bindings.length;i++){
            const b=bindings[i];
            let candidate,source=null;
            if(b.composite){
                const digits=Object.create(null);
                while(i+1<bindings.length&&bindings[i+1].part){
                    const part=bindings[++i];
                    const ctl=control(part.path),value=magnitude(read(ctl));
                    digits[lower(part.part)]=Math.max(digits[lower(part.part)]||0,value);
                    if(value)source=ctl;
                }
                if(lower(b.composite).startsWith('1daxis'))candidate=(digits.positive||0)-(digits.negative||0);
                else if(lower(b.composite).startsWith('2dvector')){
                    const x=(digits.right||0)-(digits.left||0),y=(digits.up||0)-(digits.down||0);
                    const d=Math.max(1,Math.sqrt(x*x+y*y));candidate=v2(x/d,y/d);
                }else continue;
            }else{
                source=control(b.path);
                candidate=read(source);
            }
            let size=magnitude(candidate);
            if(source&&source.side&&source.name.endsWith('rotation')&&!tracked[source.side])size=0;
            if(size>best){best=size;value=candidate;used=source;interaction=b.interaction}
        }
        return {strength:Math.max(0,best),value,used,interaction:lower(interaction)};
    }
    function equals(a,b){
        if(a===b)return true;
        if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
        const left=ar(a),right=ar(b);return left.length===right.length&&left.every((x,i)=>x===right[i]);
    }
    function blank(value){
        if(value&&typeof value==='object')return value.w!==undefined?q(0,0,0,0):value.z!==undefined?v():v2();
        return 0;
    }
    function fire(a,phase,action,value){
        a.phase=phase;
        if(phase===3)a.performedFrame=frame();
        const ctx={action:a,control:a.activeControl,phase,value,duration:clock()-a.start,time:clock()};
        S.broadcast(a[action],[ctx]);
    }
    function cancel(a){
        if(a.phase===3)a.completedFrame=frame();
        const started=a.phase===2||a.phase===3;
        a.pressed=false;a.activeControl=null;a.value=blank(a.value);
        if(started)fire(a,4,'canceled',a.value);
        a.phase=a.enabled?1:0;
    }
    function step(a){
        if(!a.enabled)return;
        const sampleData=sample(a);
        const {strength,value,used,interaction}=sampleData;
        const next=strength>=(a.pressed?.375:.5),press=!a.pressed&&next,release=a.pressed&&!next;
        if(press)a.pressFrame=frame();
        if(release)a.releaseFrame=frame();
        const changed=!equals(value,a.value);
        a.pressed=next;
        a.activeControl=used;
        a.value=value;
        if(a.kind===2){
            if(changed){a.start=clock();fire(a,3,'performed',value);a.phase=a.enabled?1:0}
            return;
        }
        const hold=interaction.startsWith('hold'),tap=interaction.startsWith('tap');
        const match=interaction.match(/duration=([\d.]+)/);
        const duration=match?Number(match[1]):hold?.4:.2;
        if(a.kind===1||hold||tap){
            if(press){
                a.start=clock();fire(a,2,'started',value);
                if(a.enabled&&!hold&&!tap)fire(a,3,'performed',value);
            }else if(next&&a.phase===2&&hold&&clock()-a.start>=duration)fire(a,3,'performed',value);
            else if(release){
                if(tap&&a.phase===2&&clock()-a.start<=duration){
                    fire(a,3,'performed',value);
                    a.phase=a.enabled?1:0;
                }else cancel(a);
            }else if(!next&&used&&used.down===frame()&&used.up===frame()){
                // A tap may begin and end between consecutive ticks.
                a.pressFrame=a.releaseFrame=frame();
                a.start=clock();fire(a,2,'started',1);
                if(a.enabled&&!hold)fire(a,3,'performed',1);
                cancel(a);
            }
        }else if(strength>1e-6){
            const waiting=a.phase===1;
            if(waiting){a.start=clock();fire(a,2,'started',value)}
            if(a.enabled&&(changed||waiting))fire(a,3,'performed',value);
        }else if(a.phase!==1)cancel(a);
    }
    function create(a){
        if(actions.length>=4096)throw Error('Too many Input Actions');
        Object.assign(a,{phase:0,value:0,enabled:false,pressed:false,activeControl:null});
        actions.push(a);return a;
    }
    const library=S.doc.input.map(def=>Object.assign({},def));
    const at=i=>library[i]||null;
    for(const a of library){
        switch(a.type){
            case 'asset':a.maps=a.maps.map(at);break;
            case 'map':a.actions=a.actions.map(at);break;
            case 'action':a.map=at(a.map);create(a);break;
            case 'property':a.reference=at(a.reference);a.action=at(a.action);break;
            case 'reference':a.action=at(a.action);break;
        }
    }
    function findMap(asset,key,required=false){
        key=lower(key);
        const item=asset.maps.find(m=>lower(m.name)===key||m.guid===key);
        if(required&&!item)throw Error('Missing action map '+key);
        return item||null;
    }
    function find(x,key,required=false){
        const names=lower(key).split('/');
        const maps=x.maps||[x],name=names.pop();
        for(const m of maps){
            if(names.length&&lower(m.name)!==names[0])continue;
            const item=m.actions.find(a=>lower(a.name)===name||a.guid===name);
            if(item)return item;
        }
        if(required)throw Error('Missing Input Action '+key);
        return null;
    }
    function enable(x,on){
        if(!x||x.enabled===on)return;
        profileCache=null;
        x.enabled=on;
        if(x.maps||x.actions){
            for(const c of x.maps||x.actions)enable(c,on);
        }else if(on){x.phase=1;x.pressed=false}
        else cancel(x);
    }
    function attach(n,raw){
        if(raw.player){
            const p=n.player=S.attach(n,'InputSystem.PlayerInput');
            p.$enabled=raw.player.enabled;p.asset=at(raw.player.asset);
            p.current=raw.player.defaultMap?findMap(p.asset,raw.player.defaultMap):null;
        }
    }
    function active(n){
        const on=S.active(n);
        if(n.player)enable(n.player.current,on&&n.player.$enabled);
        for(const id of n.raw.enableActions||[])enable(at(id),on);
    }
    function tick(){
        const pos=S.input.point;
        const nextHeight=width/(S.doc.aspect||1.5);
        if(nextHeight!==height){lastPoint=null;height=nextHeight}
        delta=lastPoint?v2((pos.x-lastPoint.x)*width,(pos.y-lastPoint.y)*height):v2();
        lastPoint=copy(pos);
        if(S.spatial){
            tracked[1]=S.spatial.tracked(1);tracked[2]=S.spatial.tracked(2);
            if(!handsAvailable&&(tracked[1]||tracked[2])){
                handsAvailable=true;
                for(const side of [1,2])S.broadcast(deviceChange,[device('XRHandDevice',side),0]);
            }
        }
        for(const k of Object.keys(controls))read(controls[k]);
        for(const a of actions.slice())step(a);
    }
    function typed(value,generic){
        if(generic==='Vector2')return value&&value.x!==undefined?v2(value.x,value.y):v2();
        if(generic==='Vector3')return value&&value.x!==undefined?v(value.x,value.y,value.z):v();
        if(generic==='Quaternion')return value&&value.w!==undefined?copy(value):q(0,0,0,0);
        return copy(value);
    }
    // Unity's optimized control flag is a managed performance hint. Track
    // requested flag values locally. The Lens input source remains native.
    const settings={$type:'InputSystem.InputSettings',flags:Object.create(null)};
    function call(type,name,x,args,generic){
        const [a,b,c]=args;
        const k=name.slice(4);
        if(type==='InputSystem.InputSystem'){
            if(name==='get_settings')return settings;
            if(name==='get_devices'){
                const all=[device('Touchscreen')];
                if(S.spatial)all.push(device('XRHMD'));
                if(handsAvailable)all.push(device('XRHandDevice',1),device('XRHandDevice',2));
                return all;
            }
            deviceChange=S.combine(deviceChange,a,name.startsWith('remove_'));return;
        }
        if(type==='InputSystem.Utilities.ReadOnlyArray`1'){
            if(name==='get_Count')return x.length;
            if(name==='get_Item')return S.at(x,a);
            if(name==='ToArray')return x.slice();
            return {$enumerator:true,values:x,index:-1};
        }
        if(type==='InputSystem.Utilities.ReadOnlyArray`1+Enumerator'){
            if(name==='MoveNext')return +(++x.index<x.values.length);
            if(name==='get_Current')return S.at(x.values,x.index);
            if(name==='Reset')x.index=-1;
            return;
        }
        if(name==='get_layout')return x.layout||x.name;
        if(type==='InputSystem.InputSettings'){
            const flag=String(a).toUpperCase();
            if(name==='SetInternalFeatureFlag'){settings.flags[flag]=!!b;return}
            if(name==='IsFeatureEnabled')return +!!settings.flags[flag];
        }
        if(type==='XR.Hands.XRHandDevice'&&(!x||name==='get_leftHand'||name==='get_rightHand'))
            return handsAvailable?device('XRHandDevice',name==='get_leftHand'?1:2):null;
        if(type==='InputSystem.InputActionReference'||type==='InputSystem.InputActionProperty'){
            if(name==='.ctor')return {type:'property',action:a&&a.type==='reference'?a.action:a,reference:a&&a.type==='reference'?a:null};
            if(name==='op_Implicit')return a&&a.action||null;
            if(name==='Create')return {type:'reference',action:a};
            return x[k]||null;
        }
        if(type==='InputSystem.InputAction+CallbackContext'){
            if(name==='ReadValueAsButton')return +(magnitude(x.value)>=.5);
            if(name.startsWith('ReadValue'))return typed(x.value,generic);
            if(name==='get_started')return +(x.phase===2);
            if(name==='get_performed')return +(x.phase===3);
            if(name==='get_canceled')return +(x.phase===4);
            return x[k];
        }
        if(type==='InputSystem.InputActionSetupExtensions'){
            if(name==='AddBinding'){
                if(typeof b!=='string')throw Error('Use a string control path for AddBinding');
                profileCache=null;
                a.bindings.push({path:b,interaction:c});
                return {action:a};
            }
        }
        if(type==='InputSystem.PlayerInput'){
            if(name==='get_actions')return x.asset;
            if(name==='get_currentActionMap')return x.current;
            if(name==='SwitchCurrentActionMap'){
                const map=findMap(x.asset,a,true);
                enable(x.current,false);x.current=map;
                enable(map,true);return;
            }
            if(name==='ActivateInput'||name==='DeactivateInput'){enable(x.current,name==='ActivateInput');return}
        }
        if(name==='.ctor'&&type==='InputSystem.InputAction'){
            if(args[4])throw Error('Custom Input Action processors need Unity');
            return create({name:a,type:'action',kind:b||0,bindings:c?[{path:c,interaction:args[3]}]:[]});
        }
        if(name==='get_current')return device(type.slice(12));
        if(name==='get_primaryTouch')return device('Touchscreen');
        if(name==='get_name')return x.name;
        if(name==='get_path')return x.path;
        if(name==='get_device')return device(x.device,x.side);
        if(x&&x.path){
            if(name==='ReadValue'||name==='ReadValueAsObject'||name==='ReadUnprocessedValue')return read(x);
            if(name==='get_isPressed'){read(x);return +x.pressed}
            if(name==='get_wasPressedThisFrame'){read(x);return +(x.down===frame())}
            if(name==='get_wasReleasedThisFrame'){read(x);return +(x.up===frame())}
            if(name.startsWith('get_'))return control(x.path+'/'+(k.endsWith('Key')?k.slice(0,-3):k));
        }
        if(name==='FindAction'||name==='get_Item')return find(x,a,name==='get_Item'||b);
        if(name==='FindActionMap')return findMap(x,a,b);
        if(name==='Enable'||name==='Disable'){enable(x,name==='Enable');return}
        if(name==='Dispose'){enable(x,false);const i=actions.indexOf(x);if(i!==-1)actions.splice(i,1);return}
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const key=name.split('_')[1];
            x[key]=S.combine(x[key],a,name.startsWith('remove_'));return;
        }
        switch(name){
            case 'get_enabled':return +!!x.enabled;
            case 'get_type':return x.kind;
            case 'get_phase':return x.phase;
            case 'get_actionMap':return x.map||null;
            case 'get_activeControl':return x.activeControl;
            case 'IsInProgress':return +(x.phase===2||x.phase===3);
            case 'IsPressed':return +x.pressed;
            case 'WasPressedThisFrame':return +(x.pressFrame===frame());
            case 'WasReleasedThisFrame':return +(x.releaseFrame===frame());
            case 'WasCompletedThisFrame':return +(x.completedFrame===frame());
            case 'WasPerformedThisFrame':case 'get_triggered':return +(x.performedFrame===frame());
            case 'ReadValue':case 'ReadValueAsObject':return typed(x.value,generic);
        }
        throw Error('Unsupported Input System operation '+type+'.'+name);
    }
    return {tick,at,activate:active,attach,call,profile};
}
