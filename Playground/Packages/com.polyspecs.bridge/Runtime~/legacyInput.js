// Unity's Input Manager samples a frame once. A fixed step, Update and
// LateUpdate can read an edge repeatedly. Names are case sensitive and
// several bindings may feed one name.
function polyLegacyInput(M,S){
    const cfg=S.doc.inputManager,axes=new Map(),labels=Object.create(null);
    const {input,time}=S;
    const codes={
        8:'backspace',9:'tab',12:'clear',13:'return',19:'pause',27:'esc',32:'space',127:'delete',
        266:'[.]',267:'[/]',268:'[*]',269:'[-]',270:'[+]',271:'[enter]',272:'[equals]',
        273:'up',274:'down',275:'right',276:'left',277:'insert',278:'home',279:'end',
        280:'pageup',281:'pagedown',300:'numlock',301:'capslock',302:'scrolllock',
        303:'rightshift',304:'leftshift',305:'rightctrl',306:'leftctrl',307:'rightalt',308:'leftalt',
        309:'rightcommand',310:'leftcommand',311:'leftwindows',312:'rightwindows',313:'altgr',
        315:'help',316:'print',317:'sysreq',318:'break',319:'menu'
    };
    for(let n=0;n<10;n++)codes[256+n]='['+n+']';
    for(let n=1;n<=15;n++)codes[281+n]='f'+n;
    const alias=new Map(Object.entries({
        leftarrow:'left',rightarrow:'right',uparrow:'up',downarrow:'down',escape:'esc',enter:'return',
        leftcontrol:'leftctrl',rightcontrol:'rightctrl',control:'ctrl',pgup:'pageup',pgdown:'pagedown',
        leftapple:'leftcommand',rightapple:'rightcommand',leftmeta:'leftcommand',rightmeta:'rightcommand',
        keypadenter:'[enter]',keypadperiod:'[.]',keypaddivide:'[/]',keypadmultiply:'[*]',keypadminus:'[-]',
        keypadplus:'[+]',keypadequals:'[equals]','[=]':'[equals]'
    }));
    const stickKeys=new Map([['a','left'],['d','right'],['w','up'],['s','down'],
        ['left','left'],['right','right'],['up','up'],['down','down']]);
    const primary=key=>key==='space'||key==='return';
    function keyName(code){
        if(typeof code==='number'){
            if(code>=323&&code<=329)return 'mouse'+(code-323);
            if(code>=330&&code<510){
                const index=Math.floor((code-330)/20);
                return 'joystick'+(index||'')+'button'+((code-330)%20);
            }
            return codes[code]||(code>=33&&code<=126?String.fromCharCode(code).toLowerCase():'');
        }
        const name=String(code??'').toLowerCase().replace(/\s+/g,'').replace(/^(?:digit|alpha)(\d)$/,'$1').replace(/^keypad(\d)$/,'[$1]');
        return alias.get(name)||name;
    }
    const distinct=(...sets)=>[...new Set(sets.flat().map(keyName).filter(Boolean))];
    for(const source of cfg.axes){
        let group=axes.get(source.name);
        if(!group){
            group={rows:[],raw:0,value:0,held:false,down:false,up:false};
            axes.set(source.name,group);
        }
        const positive=distinct(source.positive||[]),negative=distinct(source.negative||[]);
        group.rows.push({...source,positive,negative,value:0});
        if(source.type===2&&(source.axis===0||source.axis===1)&&source.joy<=1)group.analog=true;
    }
    // Offer one control for a binding with several alternatives. Publishing
    // both Space and its joystick equivalent would fire unrelated actions.
    const direct=distinct(cfg.keys),buttons=[];
    let movement=false;
    const layoutKey=k=>k==='leftctrl'?'ctrl':k==='leftshift'?'shift':k==='leftalt'?'alt':k;
    const selectKey=keys=>keys.find(k=>k==='mouse0'||stickKeys.has(k))||keys.find(k=>!k.startsWith('joystick'))||keys[0];
    function offer(keys,label){
        const key=selectKey(keys);
        if(!key||key==='mouse0')return;
        if(stickKeys.has(key)){movement=true;return}
        const k=layoutKey(key);
        if(!buttons.includes(k))buttons.push(k);
        const title=(label||key).trim();
        if(!labels[k])labels[k]=title.length<=9?title:k;
    }
    for(const name of cfg.names){
        const group=axes.get(name);
        if(!group)continue;
        if(group.analog)movement=true;
        const positive=group.rows.flatMap(r=>r.positive),negative=group.rows.flatMap(r=>r.negative);
        offer(positive,name+(negative.length?' +':''));
        offer(negative,name+' -');
    }
    const simple=direct.length===1&&primary(direct[0])&&!cfg.pointer&&!cfg.axes.length;
    if(!simple)for(const k of direct)offer([k]);
    const profile={movement,keys:buttons,labels};
    // Inspector-assigned KeyCodes and named binds have no literal at the
    // call site. Feed actual player polls into the same per-script layout
    // detector as the Input System, without generating any synthetic input.
    const literal=new Set(direct),named=new Set(cfg.names);
    const known=new Set([...Object.values(codes),'alt','ctrl','shift']);
    function poll(k){
        if(!k||k==='mouse0'||simple&&k===direct[0])return;
        if(!known.has(k)&&!/^(?:[!-~]|mouse[1-6]|joystick[1-8]?button(?:[0-9]|1[0-9]))$/.test(k))return;
        const key=stickKeys.has(k)&&k.length>1?k+'arrow':layoutKey(k);
        S.panel.observeKey(key);
    }
    function axisKeys(group){
        // Keep alternatives together. An axis bound to both a key and a
        // gamepad needs only one on-screen control for each direction.
        if(!group.displayKeys){
            const keys=[];
            for(const side of ['positive','negative']){
                const alternatives=group.rows.flatMap(r=>r[side]);
                const key=selectKey(alternatives);
                if(key)keys.push(key);
            }
            if(group.analog&&!keys.some(k=>stickKeys.has(k))){
                for(const row of group.rows)if(row.type===2&&row.joy<=1){
                    if(row.axis===0)keys.push('a','d');
                    else if(row.axis===1)keys.push('w','s');
                }
            }
            group.displayKeys=keys;
        }
        for(const k of group.displayKeys)poll(k);
    }
    const held=new Set(),down=new Set(),up=new Set();
    const pendingDown=new Set(),pendingUp=new Set();
    const devices=new Map();
    let keyboard=new Set(),lastMouse=null,resetFrame=-1;
    const prefer=(a,b)=>Math.abs(b)>Math.abs(a)?b:a;
    function transitions(previous,current){
        for(const name of previous)if(!current.has(name))pendingUp.add(name);
        for(const name of current)if(!previous.has(name))pendingDown.add(name);
    }
    function setKeys(names){
        if(names!=null&&(!Array.isArray(names)||names.length>256))throw Error('Expected an array of key names');
        const next=new Set(distinct(names||[]));
        transitions(keyboard,next);
        keyboard=next;
    }
    function setJoystick(index,state){
        if(!Number.isInteger(index)||index<1||index>16)throw Error('Use a joystick number from 1 to 16');
        const was=devices.get(index),next=new Set();
        if(state){
            const {name='PolySpecs Gamepad',axes=[],buttons=[]}=state;
            if(!Array.isArray(axes)||axes.length>28||!axes.every(Number.isFinite)||
                !Array.isArray(buttons)||buttons.length>20||!buttons.every(id=>Number.isInteger(id)&&id>=0&&id<20))
                throw Error('Expected up to 28 joystick axes and pressed button indices 0 to 19');
            for(const button of buttons)next.add('joystick'+index+'button'+button);
            devices.set(index,{axes:axes.map(v=>M.clamp(v,-1,1)),name:String(name),buttons:next});
        }else devices.delete(index);
        transitions(was?.buttons||new Set(),next);
    }
    function setGamepad(state,index=1){
        if(!state){setJoystick(index,null);return}
        const pair=k=>[state[k]?.x??state[k]?.[0]??0,-(state[k]?.y??state[k]?.[1]??0)];
        const buttons=['buttonSouth','buttonEast','buttonWest','buttonNorth','leftShoulder','rightShoulder',
            'selectButton','startButton','leftStickButton','rightStickButton'];
        const l=state.leftTrigger??0,r=state.rightTrigger??0;
        setJoystick(index,{name:state.name,axes:[...pair('leftStick'),l-r,...pair('rightStick'),...pair('dpad'),0,l,r],
            buttons:buttons.map((k,i)=>state[k]?i:-1).filter(i=>i>=0)});
    }
    // Match Unity's XR Input legacy index table. The Input Manager
    // serializes zero-based axes and applies its own per-row inversion.
    // Preserve gamepads and the on-screen pad as independent sources.
    const paired=cfg.xrControllers?new Float32Array(20):null;
    const leftButtons=[2,3,6,8,18,16,12,13],rightButtons=[0,1,7,9,19,17,10,11];
    const buttonNames=['primarybutton','secondarybutton','menubutton','primary2daxisclick',
        'secondary2daxisclick','primary2daxistouch','primarytouch','secondarytouch'];
    let connected=false;
    function sampleControllers(next){
        paired.fill(0);
        connected=false;
        for(let side=1;side<=2;side++){
            const channels=S.controllers.get(side);
            const hand=S.spatial?.slots[side];
            const tracked=cfg.handAxes&&!!hand?.Tracked&&!hand.screenDirect;
            if(!tracked&&!channels)continue;
            connected=true;
            const offset=side-1;
            const trigger=channels?.trigger??(tracked?hand.Strength:0);
            let grip=channels?.grip;
            if(grip===undefined&&tracked){
                const out=[];
                if(S.spatial.common(side,'TryGetGraspValue',S.ref(out,0)))grip=out[0];
            }
            paired[8+offset]=trigger;
            paired[10+offset]=grip??0;
            if(channels?.triggerbutton??(tracked&&hand.Held))include(next,'joystick1button'+(14+offset));
            if(channels?.gripbutton??(grip>.7))include(next,'joystick1button'+(4+offset));
            if(!channels)continue;
            const primary=channels.primary2daxis,secondary=channels.secondary2daxis;
            if(primary){paired[3*offset]=primary.x;paired[3*offset+1]=-primary.y}
            if(secondary){paired[16+2*offset]=secondary.x;paired[17+2*offset]=-secondary.y}
            const codes=offset?rightButtons:leftButtons;
            for(let i=0;i<codes.length;i++)if(channels[buttonNames[i]])include(next,'joystick1button'+codes[i]);
        }
    }
    function names(){
        const result=[];
        if(connected)result.push('SPECS XR Controllers');
        else if(S.panel?.movement&&S.doc.display)result.push('PolySpecs Hand Pad');
        for(const [id,device] of devices){
            while(result.length<id)result.push('');
            result[id-1]=device.name;
        }
        return result;
    }
    function position(row){
        const {joy,axis}=row;
        let value=0;
        if((!joy||joy===1)&&S.doc.display&&S.panel?.movement){
            if(axis<2)value=axis===0?S.panel.axis.x:-S.panel.axis.y;
            // Same axis order as setGamepad above, including inverted Y.
            if(S.panel.dual&&(axis===3||axis===4))
                value=axis===3?S.panel.rightAxis.x:-S.panel.rightAxis.y;
        }
        if(connected&&(!joy||joy===1))value=prefer(value,paired[axis]||0);
        for(const [id,device] of devices)if(!joy||joy===id)value=prefer(value,device.axes[axis]||0);
        return Math.abs(value)<row.dead?0:value;
    }
    function advance(device,dt){
        const {row,analog}=device;
        let raw,value,pressed=false,released=false;
        if(row.type===0){
            function active(keys){
                let result=0;
                for(const k of keys){
                    // A stick driving a joystick axis must not also turn
                    // into a full keyboard deflection on that same axis.
                    if(analog&&stickKeys.has(k)&&!keyboard.has(k)&&S.doc.display&&S.panel?.movement&&
                       !(S.panel.dual&&k.length>1))continue;
                    if(down.has(k))pressed=true;
                    if(up.has(k))released=true;
                    if(held.has(k))result=1;
                }
                return result;
            }
            raw=active(row.positive)-active(row.negative);
            if(row.invert)raw=-raw;
            const from=row.snap&&raw*row.value<0?0:row.value;
            const step=Math.max(0,raw?row.sensitivity:row.gravity)*dt;
            value=Math.fround(from+M.clamp(raw-from,-step,step));
        }else{
            raw=row.type===1?device.mouse[row.axis]*row.sensitivity:position(row);
            value=raw=row.invert?-raw:raw;
        }
        row.value=value;
        const group=device.group;
        group.raw=prefer(group.raw,raw);
        group.value=prefer(group.value,value);
        group.pressed=group.pressed||pressed;
        group.released=group.released||released;
    }
    const mouse=[0,0,0],channels=[];
    for(const group of axes.values())for(const row of group.rows)channels.push({group,row,mouse,analog:group.analog});
    function include(set,k){
        set.add(k);
        if(k.startsWith('joystick')){
            set.add(k.replace(/^joystick\d+/,'joystick'));
            if(k.startsWith('joystickbutton'))set.add(k.replace('joystick','joystick1'));
        }
        if(/^(left|right)(shift|ctrl|alt)$/.test(k))set.add(k.replace(/^(left|right)/,''));
        if(['ctrl','shift','alt'].includes(k))set.add('left'+k);
    }
    function tick(){
        const next=new Set();
        down.clear();up.clear();
        const mouseState=S.screen.mouse;
        const pointer=!S.contacts||S.contacts.simulateMouse;
        for(let i=0;i<7;i++){
            const key='mouse'+i;
            if(mouseState?.mask&(1<<i)||!i&&pointer&&input.held)next.add(key);
            if(mouseState?.down&(1<<i)||!i&&pointer&&input.down)down.add(key);
            if(mouseState?.up&(1<<i)||!i&&pointer&&input.up)up.add(key);
        }
        for(const k of keyboard)include(next,k);
        if(paired)sampleControllers(next);
        for(const device of devices.values())for(const k of device.buttons)include(next,k);
        if(S.panel?.enabled&&S.doc.display){
            for(const b of S.panel.buttons)if(b.key&&b.owners)include(next,keyName(b.key));
            if(S.panel.movement)for(const k of stickKeys.keys())
                if(S.panel.absolute(k.length===1?k:k+'arrow')>=(held.has(k)?.35:.5))next.add(k);
        }
        if(simple&&!S.panel?.buttons.some(b=>b.key===direct[0])){
            if(next.has('mouse0'))next.add(direct[0]);
            if(down.has('mouse0'))down.add(direct[0]);
            if(up.has('mouse0'))up.add(direct[0]);
        }
        for(const k of held)if(!next.has(k))up.add(k);
        for(const k of next)if(!held.has(k))down.add(k);
        for(const k of pendingDown)if(!held.has(k))include(down,k);
        for(const k of pendingUp)if(!next.has(k))include(up,k);
        pendingDown.clear();pendingUp.clear();held.clear();
        for(const k of next)held.add(k);
        const width=S.screen.width||1280,height=Math.round(width/(S.doc.aspect||1.5));
        const point=input.point;
        const same=lastMouse&&lastMouse.source===input.source&&input.source!=null&&lastMouse.camera===S.doc.camera;
        mouse[0]=same?(point.x-lastMouse.x)*width:0;
        mouse[1]=same?(point.y-lastMouse.y)*height:0;
        mouse[2]=mouseState?.scroll.y||0;
        lastMouse={x:point.x,y:point.y,source:input.source,camera:S.doc.camera};
        for(const group of axes.values()){
            group.value=group.raw=0;
            group.pressed=group.released=false;
        }
        for(const channel of channels)advance(channel,time.unscaledDeltaTime);
        for(const group of axes.values()){
            const active=group.raw!==0;
            group.down=!group.held&&(active||group.pressed);
            group.up=!active&&(group.held||group.released);
            group.held=active;
        }
    }
    function reset(){
        resetFrame=time.frameCount;
        for(const channel of channels)channel.row.value=0;
    }
    function suspend(){
        connected=false;
        if(paired)paired.fill(0);
        keyboard.clear();devices.clear();held.clear();down.clear();up.clear();
        pendingDown.clear();pendingUp.clear();lastMouse=null;
        for(const group of axes.values())group.down=group.up=group.held=false;
        reset();
    }
    const button=(obj,name)=>+(name.endsWith('Down')?obj.down:name.endsWith('Up')?obj.up:obj.held);
    function read(name,a){
        if(name==='ResetInputAxes'){reset();return}
        if(name==='GetJoystickNames')return names();
        if(name==='IsJoystickPreconfigured')return +!!(a&&names().includes(a));
        const resetNow=resetFrame===time.frameCount;
        if(name==='get_anyKey'||name==='get_anyKeyDown')return +(!resetNow&&(name==='get_anyKey'?held:down).size>0);
        if(name.startsWith('GetKey')||name.startsWith('GetMouseButton')){
            const key=name.startsWith('GetKey')?keyName(a):'mouse'+a;
            if(S.panel&&S.inputReader&&(!literal.has(key)||stickKeys.has(key)))poll(key);
            return +(!resetNow&&(name.endsWith('Down')?down:name.endsWith('Up')?up:held).has(key));
        }
        const group=axes.get(a);
        if(!group)throw S.exception('Input '+a+' is not configured in the Input Manager.','UnityEngine.UnityException');
        if(S.panel&&S.inputReader&&!named.has(a))axisKeys(group);
        if(resetNow)return 0;
        if(name==='GetAxis'||name==='GetAxisRaw')return Math.fround(name==='GetAxis'?group.value:group.raw);
        return button(group,name);
    }
    const controller=({kind,pad,value})=>{
        if(kind==='reset'||kind==='sync'){
            for(const index of devices.keys())setJoystick(index,null);
            return;
        }
        if(pad.slot>16)return;
        if(kind==='disconnect')setGamepad(null,pad.slot);
        else if(kind==='connect')setGamepad({name:pad.name},pad.slot);
        else if(kind==='state')setGamepad(value,pad.slot);
    };
    return {profile,tick,suspend,read,setKeys,setGamepad,setJoystick,controller};
}
