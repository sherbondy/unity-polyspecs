// Convert a physical pointer in the stage's centimeter space into Unity's
// bottom-left viewport. The virtual camera can move independently of the panel.
function polyScreenMapping(aspect,distance=112,span=0,poke=true){
    const width=span||Math.min(60,52*aspect)*Math.min(1,distance/112),height=width/aspect;
    const pointers=[{},{},{}];
    function map(ray,extend=false){
        if(!ray||ray.length!==6||ray[5]<=1e-6)return null;
        const t=(distance-ray[2])/ray[5];
        if(t<=0)return null;
        const x=.5+(ray[0]+ray[3]*t)/width,y=.5+(ray[1]+ray[4]*t)/height;
        if(!Number.isFinite(x+y)||!extend&&(x<0||x>1||y<0||y>1))return null;
        return {x,y};
    }
    // The display is measured in stage centimetres. Its game camera may
    // use arbitrary units, so crossing is evaluated before ray remapping.
    function pointer(data,extend=false){
        const slot=data.slot||0,p=pointers[slot];
        if(!p)return null;
        if(data.cancel){pointers[slot]={};return null}
        const held=!!data.held;
        if(p.suppress){p.suppress=held;return null}
        function cancel(){
            pointers[slot]={suppress:held};return null;
        }
        const down=p.pressed;
        const j=data.joints;
        if(slot&&poke&&!p.far&&j?.length===182&&((data.mask&~data.estimated)&(1<<10))&&
            Number.isFinite(j[70]+j[71]+j[72])){
            const x=.5+j[70]/width,y=.5+j[71]/height,gap=distance-j[72];
            const inside=x>=0&&x<=1&&y>=0&&y<=1;
            if(inside&&gap>=1.25)p.armed=true;
            if(!inside)p.armed=false;
            // Losing the fingertip, going around the edge or entering
            // from the back never synthesizes a successful button release.
            if(down&&(!inside||gap< -5))return cancel();
            if(inside&&(down||gap>=-2&&gap<=3.5)){
                const pressed=down?gap<1.65:!!p.armed&&gap<=.55;
                p.pressed=pressed;
                if(pressed)p.armed=false;
                if(down&&!pressed&&held)p.suppress=true;
                return {x,y,direct:true,gap,held:pressed,strength:Math.max(0,Math.min(1,(3.5-gap)/3))};
            }
        }else p.armed=false;
        if(down)return cancel();
        const hit=map(data.ray,extend);
        if(!hit)return cancel();
        p.far=held;
        return {...hit,held,strength:data.strength};
    }
    // Surface controls sit below the game display. Let the input router
    // consume them before any camera lookup (they have no viewport).
    function mapped(data,pad){
        const hit=pointer(data,!!pad);
        if(!hit||!pad)return hit;
        return hit.x>=0&&hit.x<=1&&hit.y>=0&&hit.y<=1||pad.buttonAt(hit.x,hit.y)||pad.captured(data.slot||0)?hit:null;
    }
    return {width,height,distance,map,pointer,mapped};
}

// A separate capture per hand lets movement and a game pointer coexist.
// This adapter writes virtual controls only. Gameplay scripts still read
// normal action maps, keyboard composites and the legacy Input API.
function polyScreenPad(M,S){
    const cfg=S.doc.panelInput,states=[{},{},{}],keys=Object.create(null);
    // Capture belongs to a stick, not a hand. A hand can cross the other
    // or leave the panel without swapping targets or synthesizing a tap.
    const sticks=[0,1].map(index=>({index,axis:M.v2(),anchor:null,owner:-1}));
    const pad={buttons:[],enabled:false,states,sticks,
        get axis(){return sticks[0].axis},
        get stick(){return sticks[0].anchor},
        get rightAxis(){return sticks[1].axis}};
    const frame=()=>S.time.frameCount;
    const movement=new Set(['w','a','s','d','leftarrow','rightarrow','uparrow','downarrow']);
    let layout='',screen=null;
    function buttonAt(x,y){
        if(!screen||y>0)return null;
        const px=(x-.5)*screen.width,py=y*screen.height;
        for(const b of pad.buttons)if(Math.hypot(px-b.x,py-b.y)<=b.r+.35)return b;
        return null;
    }
    function release(slot){
        const st=states[slot];
        if(st.lane){
            st.lane.owner=-1;st.lane.anchor=null;st.lane.axis=M.v2();
            st.lane=null;
        }
        if(st.button)st.button.owners&=~(1<<slot);
        st.held=false;st.button=st.hover=null;st.consumed=false;
    }
    function route(slot,data){
        const st=states[slot];
        // Never convert an existing grip into a fresh gameplay click when
        // an animation or map change disables the captured control.
        if(st.suppress){st.suppress=!!data.held&&!data.cancel;return true}
        if(!pad.enabled||!S.doc.display)return false;
        if(data.cancel||!Number.isFinite(data.x+data.y)){release(slot);return false}
        const {x,y,held}=data,hit=buttonAt(x,y);
        const isLeft=slot===1&&pad.movement&&!pad.dual;
        const inside=x>=0&&x<=1&&y>=0&&y<=1;
        if(!held){
            const consumed=st.consumed||!!hit||isLeft||!inside;
            release(slot);st.hover=hit;
            return consumed;
        }
        if(!st.held){
            st.held=true;
            st.consumed=!!hit||isLeft||!inside;
            const lane=hit?.stick?sticks[hit.index]:isLeft&&inside?sticks[0]:null;
            if(lane&&lane.owner<0){
                st.lane=lane;lane.owner=slot;
                lane.anchor={x:(x-.5)*screen.width,y:(y-.5)*screen.height,r:Math.min(4.5,screen.width*.18)};
            }else if(hit&&!hit.stick){
                st.button=hit;hit.owners|=1<<slot;
            }
        }
        st.hover=hit;
        if(st.lane){
            const anchor=st.lane.anchor,dx=(x-.5)*screen.width-anchor.x,dy=(y-.5)*screen.height-anchor.y;
            const d=Math.hypot(dx,dy),amount=M.clamp((d/anchor.r-.13)/.87);
            if(pad.driving){
                // Steering must remain independent of the throttle. A
                // radial clamp reduces steering lock at full acceleration.
                const lane=x=>Math.sign(x)*M.clamp((Math.abs(x)/anchor.r-.13)/.87);
                st.lane.axis=M.v2(lane(dx),lane(dy));
            }else st.lane.axis=d>0?M.v2(amount*dx/d,amount*dy/d):M.v2();
        }
        return st.consumed;
    }
    // Input System paths and legacy KeyCode names use different
    // spellings. A dedicated control is independent of the game pointer.
    const keyboard={
        enter:'return',escape:'esc',leftcontrol:'leftctrl',rightcontrol:'rightctrl',
        numpadperiod:'keypadperiod',numpaddivide:'keypaddivide',numpadmultiply:'keypadmultiply',
        numpadminus:'keypadminus',numpadplus:'keypadplus',numpadenter:'keypadenter',numpadequals:'keypadequals',
        backquote:'`',quote:"'",semicolon:';',comma:',',period:'.',slash:'/',backslash:'\\',
        leftbracket:'[',rightbracket:']',minus:'-',equals:'=',leftmeta:'leftcommand',rightmeta:'rightcommand'
    };
    for(let i=0;i<10;i++){keyboard['digit'+i]=String(i);keyboard['numpad'+i]='keypad'+i}
    const mouse={leftbutton:'mouse0',rightbutton:'mouse1',middlebutton:'mouse2',backbutton:'mouse3',forwardbutton:'mouse4'};
    const keyFor=c=>c.device==='mouse'?mouse[c.name]:c.device==='keyboard'?keyboard[c.name]||c.name:
        c.device==='gamepad'?'pad/'+c.name:null;
    const separate={owners:0};
    function assigned(c){
        if(!S.doc.display||c.physical)return null;
        const k=keyFor(c);
        if(!k)return null;
        const b=pad.buttons.find(b=>b.key===k)||
            (k.startsWith('left')&&['leftshift','leftctrl','leftalt'].includes(k)?pad.buttons.find(b=>b.key===k.slice(4)):null);
        if(b)return b;
        // Direct device state still wins in actionDevices. Only suppress the
        // synthetic fallback when the screen press already has a binding.
        if((pad.pointer||S.spatial?.slots[S.input.source]?.panelPress)&&
            ['space','return','anykey','pad/buttonsouth','pad/righttrigger','pad/righttriggerbutton'].includes(k))return separate;
        return null;
    }
    function absolute(key){
        if(!pad.enabled||!S.doc.display)return 0;
        const mapped=({leftshift:'shift',rightshift:'shift',leftctrl:'ctrl',rightctrl:'ctrl',
            leftalt:'alt',rightalt:'alt',escape:'esc'})[key]||key;
        const button=pad.buttons.find(b=>b.key===key)||pad.buttons.find(b=>b.key===mapped);
        if(button?.owners)return 1;
        const axis=pad.dual&&key.endsWith('arrow')?pad.rightAxis:pad.axis;
        switch(key){
            case 'w':case 'uparrow':case 'leftstick/up':case 'dpad/up':return Math.max(0,axis.y);
            case 's':case 'downarrow':case 'leftstick/down':case 'dpad/down':return Math.max(0,-axis.y);
            case 'a':case 'leftarrow':case 'leftstick/left':case 'dpad/left':return Math.max(0,-axis.x);
            case 'd':case 'rightarrow':case 'leftstick/right':case 'dpad/right':return Math.max(0,axis.x);
        }
        return 0;
    }
    const codes={9:'tab',13:'return',27:'esc',32:'space',273:'uparrow',274:'downarrow',275:'rightarrow',276:'leftarrow',
        303:'shift',304:'shift',305:'ctrl',306:'ctrl',307:'alt',308:'alt'};
    for(let i=1;i<=15;i++)codes[281+i]='f'+i;
    function keyName(code){
        if(typeof code==='string'){
            const key=code.toLowerCase().replace(/ +/g,'');
            if(key==='left'||key==='right'||key==='up'||key==='down')return key+'arrow';
            return keyboard[key]||key;
        }
        return codes[code]||(code>=48&&code<=57||code>=97&&code<=122?String.fromCharCode(code):'');
    }
    function legacy(code,method){
        const name=keyName(code),key=keys[name];
        // Use the game pointer as Submit only when the layout has no
        // dedicated button. Keep the release edge if a map just hid it.
        if((name==='space'||name==='return')&&!pad.buttons.some(b=>b.key===name)&&key?.up!==frame())
            return +(method.endsWith('Down')?S.input.down:method.endsWith('Up')?S.input.up:S.input.held);
        return +!!(key&&(method.endsWith('Down')?key.down===frame():method.endsWith('Up')?key.up===frame():key.held));
    }
    // A direct Keyboard.current[key] poll has no action map to inspect.
    // Learn from explicit player reads only. Never infer bindings from
    // enumerating devices, controls or internal action evaluations.
    // Separate the two layouts only when distinct consumers poll the
    // same axis. One action bound to either key set remains a single stick.
    function groups(keys){
        const pair=(a,b)=>keys.has(a)&&keys.has(b);
        const wasd=+pair('a','d')|(+pair('s','w')<<1);
        const arrows=+pair('leftarrow','rightarrow')|(+pair('downarrow','uparrow')<<1);
        return (wasd&~arrows)|((arrows&~wasd)<<2);
    }
    function split(mask){return !!(mask&(mask>>2))}
    const readers=new Map();
    let learned=false,polledMove=false,polledGroups=0,polledExtras=[];
    function observe(c){
        if(!S.doc.display||S.doc.pointerOnly||cfg.mode==='PointerOnly'||
           !c||c.device!=='keyboard'||c.sourceDevice||c.physical)return;
        const key=keyFor(c);
        if(!key||key==='anykey'||key.startsWith('imeselected'))return;
        observeKey(key);
    }
    function observeKey(key){
        if(!key||!S.doc.display||S.doc.pointerOnly||cfg.mode==='PointerOnly')return;
        const source=S.inputReader||null;
        if(source&&(source.$running===false||source.$retiring||source.$dead))return;
        let seen=readers.get(source);
        if(!seen)readers.set(source,seen=new Set());
        if(seen.size>16||seen.has(key))return;
        seen.add(key);learned=true;
    }
    function forget(source){if(readers.delete(source))learned=true}
    // A scene replacement invalidates every UI target. Preserve an
    // already-captured movement axis for the new scene's first Update so
    // its scripts can poll their keys. Never carry a submit button or tap.
    let changed=false,area='';
    function transition(slot,held){
        changed=true;
        const st=states[slot];
        if(st.lane)return;
        st.suppress=!!(st.suppress||st.held||held);
        release(slot);
    }
    function rebuild(){
        const on=S.doc.display&&!S.doc.pointerOnly&&cfg.mode!=='PointerOnly';
        const nextArea=[S.doc.aspect,S.doc.screenDistance,S.doc.screenWidth,cfg.mode].join('/');
        if(changed){
            changed=false;
            if(on&&nextArea===area&&sticks.some(lane=>lane.anchor))return;
        }
        if(learned){
            learned=false;polledGroups=0;
            const polled=new Set();
            for(const seen of readers.values()){
                // A broad keyboard scan is usually a binding picker.
                if(seen.size>16)continue;
                for(const key of seen)polled.add(key);
                polledGroups|=groups(seen);
            }
            polledMove=!!polledGroups||polled.has('a')&&polled.has('d')||polled.has('s')&&polled.has('w')||
                polled.has('leftarrow')&&polled.has('rightarrow')||polled.has('uparrow')&&polled.has('downarrow');
            polledExtras=Array.from(polled).filter(k=>!(polledMove&&movement.has(k)));
            if(polledExtras.length>6)polledExtras=[];
        }
        const profile=on&&S.actions?.profile(),legacy=on&&S.legacy?.profile;
        pad.driving=!!(on&&cfg.mode==='Driving');
        pad.dual=!!(on&&(cfg.mode==='DualStick'||cfg.mode==='Adaptive'&&split(polledGroups|profile?.groups)));
        const stick=!!(on&&(pad.dual||pad.driving||polledMove||cfg.mode==='Movement'||cfg.axes||profile?.movement||legacy?.movement));
        const automatic=legacy?[...legacy.keys,...(profile?.keys||'')]:profile?.keys;
        pad.pointer=!!profile?.pointer;
        let extras=on?(cfg.keys?.length?cfg.keys:(automatic||[])):[];
        if(on&&polledExtras.length&&!cfg.keys?.length)
            extras=[...extras,...polledExtras.filter(k=>!stick||!movement.has(k))];
        const id=[nextArea,stick,pad.driving,pad.dual,extras].join('/');
        if(id===layout)return;
        const compatible=stick&&area===nextArea&&pad.movement&&
            pad.buttons.some(b=>b.stick&&b.index===1)===pad.dual;
        layout=id;area=nextArea;
        for(let slot=0;slot<3;slot++){
            if(compatible&&states[slot].lane)continue;
            if(states[slot].held&&states[slot].consumed)states[slot].suppress=true;
            release(slot);
        }
        pad.buttons=[];pad.movement=stick;pad.enabled=stick||!!extras.length;
        if(!pad.enabled)return;
        screen=polyScreenMapping(S.doc.aspect,S.doc.screenDistance,S.doc.screenWidth);
        const row=(stick?['']:[]).concat([...new Set(extras)].slice(0,6));
        if(pad.dual)row.push('');
        const width=Math.min(56,Math.max(22,screen.width));
        const step=Math.min(7.2,width/row.length);
        for(let i=0;i<row.length;i++){
            const key=row[i];
            const right=i===row.length-1&&!key&&pad.dual;
            const x=right?width/2-step*.5:!key?-width/2+step*.5:
                pad.dual?step*(i+.5-row.length*.5):width/2-step*(row.length-i-.5);
            const caption=(!cfg.keys?.length&&legacy?.labels[key])||({'pad/buttonsouth':'A','pad/righttrigger':'RT'})[key]||key;
            const label=caption.replace(/^joystick([0-9]*)button([0-9]+)$/i,(_,pad,b)=>'J'+pad+' B'+b)
                .replace(/^mouse([0-6])$/i,'M$1').replace(/^keypad/i,'Num ').replace(/^(left|right)(shift|ctrl|alt|command)$/i,
                    (_,side,name)=>side[0]+' '+name);
            pad.buttons.push({key,label:!key&&pad.dual?(right?'Arrows':'WASD'):label,x,y:-4,stick:!key,
                index:+right,r:Math.min(2.7,step*.41),owners:0});
        }
    }
    function tick(){
        rebuild();
        for(const b of pad.buttons)if(b.key&&!keys[b.key])keys[b.key]={held:false};
        for(const name in keys){
            const k=keys[name],held=absolute(name)>=(k.held?.35:.5);
            if(k.held!==held){k.held=held;k[held?'down':'up']=frame()}
        }
    }
    for(const key of movement)keys[key]={held:false};
    const modifiers=()=>(keys.shift?.held?1:0)|(keys.ctrl?.held?2:0)|(keys.alt?.held?4:0)|(keys.command?.held?8:0);
    function keyEvents(push){
        const flags=modifiers();
        const aliases={esc:'escape',shift:'leftshift',ctrl:'leftcontrol',alt:'leftalt'};
        for(const name of Object.keys(keys)){
            const key=keys[name];
            if(key.down===frame()||key.up===frame())push(aliases[name]||name,key.down===frame(),flags);
        }
    }
    return Object.assign(pad,{route,buttonAt,keyFor,assigned,absolute,legacy,tick,groups,observe,observeKey,forget,transition,keyEvents,modifiers,
        // The button owns the whole pinch even if it leaves the rail.
        // Losing that capture on a miss can turn re-entry into a fresh tap.
        captured:i=>!!(states[i]?.consumed||states[i]?.suppress),
        steering:i=>!!states[i]?.lane,
        hover:b=>states.some(st=>st.hover===b),
        direction:key=>movement.has(key)||key.startsWith('leftstick/')||key.startsWith('dpad/'),
        anyHeld:()=>Object.keys(keys).some(k=>keys[k].held),
        anyDown:()=>Object.keys(keys).some(k=>keys[k].down===frame())});
}

// Conservative render culling for game panels. Gameplay, animation,
// physics and input keep their full scene. A visible descendant keeps every
// transform it needs even if a parent sprite is outside the viewport.
function polyVisibility(M,S){
    const {v,vec,rotate}=M;
    const bounds=new WeakMap(),needed=new Set();
    let enabled=false,mask=0,secondary=0,revision=0;
    function requireTransform(n){
        while(n&&!needed.has(n)){
            needed.add(n);n=S.map[n.parent];
        }
    }
    // Test in world space so a shear, non-uniform parent or explicit
    // Renderer.bounds override cannot shrink the projected silhouette.
    // For a shadow caster intersect the *line* through its box parallel
    // to the light with all six half-spaces. Keeping both directions is
    // conservative and does not depend on Lens light orientation.
    // A layer can be used by any number of overlay, capture and target
    // cameras. Match the exact enclosing images installed by drive(). A
    // missing secondary view is conservative: keep its whole layer.
    const volumes=[];
    let parallel=false,shadows=false,reach=Infinity;
    // A real-time caster outside the camera can only contribute through
    // a receiver inside Unity's shadow distance. Keep the full frustum for
    // the mesh itself, even when the receiver range is much shorter.
    function sees(view,p,h,caster){
        if(!caster)return intersects(view.planes,p,h,false);
        if(reach>=view.far)return intersects(view.planes,p,h,true);
        return intersects(view.planes,p,h,false)||
            (reach>=view.near&&intersects(view.planes,p,h,true,view.far-reach));
    }
    function frustum(index,pose,image,info,light){
        const ortho=image.ortho,y=ortho?image.size*.5:Math.tan(image.fov*.5),x=y*image.aspect;
        const near=Math.max(.001,info.near),far=Math.max(near+.01,info.far);
        const view=volumes[index]||(volumes[index]={planes:[]}),planes=view.planes;
        const p=pose.p,q=pose.q;
        // A pass can change its list, distances or filtering without
        // moving the camera. Keep these separate from the plane cache.
        view.info=info;
        const changed=view.mask!==info.mask||view.ortho!==ortho||view.x!==x||view.y!==y||view.near!==near||view.far!==far||
            view.px!==p.x||view.py!==p.y||view.pz!==p.z||view.qx!==q.x||view.qy!==q.y||view.qz!==q.z||view.qw!==q.w;
        if(!changed&&view.lx===light?.x&&view.ly===light?.y&&view.lz===light?.z)return;
        if(changed)revision++;
        Object.assign(view,{mask:info.mask,ortho,x,y,near,far,px:p.x,py:p.y,pz:p.z,qx:q.x,qy:q.y,qz:q.z,qw:q.w,
            lx:light?.x,ly:light?.y,lz:light?.z});
        let count=0;
        function plane(dx,dy,dz,b){
            const u=rotate(q,v(dx,dy,dz)),a=u.x,c=u.y,d=u.z;
            const f=planes[count]||(planes[count]={});
            f.a=a;f.c=c;f.d=d;f.w=b-(a*p.x+c*p.y+d*p.z);
            f.x=Math.abs(a);f.y=Math.abs(c);f.z=Math.abs(d);
            f.len=Math.hypot(dx,dy,dz);f.s=parallel?M.dot(u,light):0;
            count++;
        }
        plane(0,0,1,-near);plane(0,0,-1,far);
        for(const k of [-1,1]){
            plane(k,0,ortho?0:x,ortho?x:0);
            plane(0,k,ortho?0:y,ortho?y:0);
        }
    }
    // Coarse cells surround entire world boxes, including the largest
    // supported half-extent at each scale. A shared miss can reject a
    // whole cluster. Always repeat the exact test on candidate views.
    // No cell retains a renderer, and no camera result crosses passes.
    const cells=new Map(),membership=new WeakMap();
    let epoch=0,choices=0,allViews=0,cluster=false,ordinary=0,filtered=false;
    function admits(view,n,p,h){
        const info=view.info;
        if(info.scene&&!S.cameras.includesScene(info,n))return false;
        if(info.featureList&&!info.featureList.has(n))return false;
        const limit=info.layerCullDistances?.[n.layer];
        if(!(limit>0))return true;
        const x=p.x-view.px,y=p.y-view.py,z=p.z-view.pz,axis=view.planes[0];
        const distance=info.layerCullSpherical?Math.sqrt(x*x+y*y+z*z):x*axis.a+y*axis.c+z*axis.d;
        return !(distance-M.len(h)>limit+.0001);
    }
    function candidates(box,p,h){
        let cell=membership.get(box);
        if(!cell||cell.p!==p||cell.h!==h||cell.px!==p.x||cell.py!==p.y||cell.pz!==p.z||
            cell.hx!==h.x||cell.hy!==h.y||cell.hz!==h.z){
            const span=Math.max(.25,h.x,h.y,h.z);
            if(span>1e6||Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))>1e7)return allViews;
            const width=8*Math.pow(2,Math.ceil(Math.log2(span)));
            const x=Math.floor(p.x/width),y=Math.floor(p.y/width),z=Math.floor(p.z/width);
            const key=width+':'+x+':'+y+':'+z;
            let row=cells.get(key);
            if(!row){
                const r=width*.5+Math.max(span,width*.125)+.00001;
                cells.set(key,row={p:v((x+.5)*width,(y+.5)*width,(z+.5)*width),h:v(r,r,r)});
            }
            cell={row,p,h,px:p.x,py:p.y,pz:p.z,hx:h.x,hy:h.y,hz:h.z};
            membership.set(box,cell);
        }
        const row=cell.row;
        if(row.epoch!==epoch){
            row.epoch=epoch;
            row.mask=0;
            for(let i=0;i<volumes.length;i++)
                if((ordinary&(1<<i))&&sees(volumes[i],row.p,row.h,parallel&&shadows))row.mask|=1<<i;
        }
        return row.mask;
    }
    function meshInside(n){
        if(secondary&(1<<n.layer)||n.onlyCamera||n.graphDraw||n.ui)return true;
        const possible=choices?ordinary&~n.levelMask:ordinary;
        if(!possible)return false;
        // An imported skinned bound covers the animation clips. Renderers
        // that request live bounds, sprite deformation and cloth can move
        // outside those bounds. Keep them and any unresolved rig active.
        const skinned=n.kind==='SkinnedMeshRenderer';
        if(n.drawMesh||n.cloth||n.worldText||(skinned?
            (!n.skin||(n.updateOffscreen??n.raw.updateOffscreen)||n.skin.root&&!S.map[n.skin.root]||
                !n.fixedBox&&!n.localBox&&!n.bounds?.size?.some(x=>x>0)):
            (n.skin||n.morph)))return true;
        if(!(mask&(1<<n.layer)))return false;
        if(!n.bounds?.size&&!n.localBox&&!n.fixedBox)return true;
        const caster=shadows&&((n.renderFlags||n.raw.renderFlags)?.[0]??1);
        if(caster&&!parallel)return true;
        const box=S.rendererBounds(n),p=box.center,h=box.extents;
        if(!p||!h||!Number.isFinite(p.x+p.y+p.z+h.x+h.y+h.z))return true;
        const trials=cluster?possible&candidates(box,p,h):possible;
        if(!trials)return false;
        for(let i=0;i<volumes.length;i++){
            const view=volumes[i];
            if((trials&(1<<i))&&(view.mask&(1<<n.layer))&&
                (!filtered||admits(view,n,p,h))&&sees(view,p,h,caster))return true;
        }
        return false;
    }
    function intersects(planes,p,h,caster,trim=0){
        let lo=-Infinity,hi=Infinity;
        for(let i=0;i<6;i++){
            const f=planes[i];
            const d=p.x*f.a+p.y*f.c+p.z*f.d+f.w-(i===1?trim:0)+
                h.x*f.x+h.y*f.y+h.z*f.z+.0001*f.len;
            if(!caster||f.s===0){
                if(d<0)return false;
            }else{
                if(f.s>0)lo=Math.max(lo,-d/f.s);
                else hi=Math.min(hi,-d/f.s);
                if(lo>hi)return false;
            }
        }
        return true;
    }
    function sphere(position,radius,layer){
        if(!enabled||secondary&(1<<layer))return true;
        if(!(mask&(1<<layer)))return false;
        for(const view of volumes)if((view.mask&(1<<layer))&&sphereInside(view.planes,position,radius))return true;
        return false;
    }
    function sphereInside(planes,position,radius){
        for(const f of planes)
            if(position.x*f.a+position.y*f.c+position.z*f.d+f.w+(radius+.0001)*f.len<0)return false;
        return true;
    }
    function inside(n,data,flipX=false,flipY=false){
        if(!enabled||!data?.center||!data.size)return true;
        let cache=bounds.get(data);
        const w=S.world(n);
        if(!cache||cache.world!==w||cache.h!==flipX||cache.v!==flipY){
            const c=vec(data.center),d=data.size;
            if(flipX)c.x=-c.x;
            if(flipY)c.y=-c.y;
            const center=S.project(n,c);
            // Product of local maximum scales bounds every ancestor,
            // including rotated non-uniform and negative scales.
            let radius=.5*Math.hypot(d[0],d[1],d[2]||0);
            for(let p=n;p;p=S.map[p.parent])
                radius*=Math.max(Math.abs(p.s.x),Math.abs(p.s.y),Math.abs(p.s.z));
            bounds.set(data,cache={world:w,h:flipX,v:flipY,center,radius});
        }
        return sphere(cache.center,cache.radius,n.layer);
    }
    function spriteInside(n){
        if(!n.fixedBox&&!n.localBox)return inside(n,n.bounds,n.flipX,n.flipY);
        const box=S.rendererBounds(n);
        return sphere(box.center,Math.hypot(box.extents.x,box.extents.y,box.extents.z),n.layer);
    }
    function prepare(driven,views,count,lod){
        needed.clear();
        const camera=driven?.node||S.map[S.doc.camera],view=driven?.info||camera?.projection;
        if(!S.doc.display||!view||!S.active(camera)||!camera.components.Camera.$enabled){
            if(enabled){
                for(const n of S.nodes)n.culled=false;
                enabled=false;revision++;
            }
            return;
        }
        // Use the actual rendering pose and the enlarged image before
        // extraction, so shifted lenses, pixel snapping and custom matrices
        // never crop the visibility set to a smaller, centered projection.
        const w=driven?.pose||S.cameras.motion(camera);
        const image=driven?.image||S.cameras.output(view,w);
        const l=S.shadowSource;
        parallel=l?.light?.type==='Directional';
        const limit=S.shadowRange(parallel);
        reach=Number.isFinite(limit)?Math.max(0,limit):Infinity;
        shadows=!!l&&reach>0;
        const light=parallel?rotate(S.world(l).q,v(0,0,1)):null;
        let layers=S.secondaryMask||0;
        mask=view.mask;
        frustum(0,w,image,view,light);
        let total=1;
        if(driven&&views&&views[0]===driven){
            for(let i=1;i<count;i++){
                const e=views[i];
                frustum(total++,e.pose,e.image,e.info,light);
                mask|=e.info.mask;
                layers&=~e.info.mask;
            }
        }else if(!driven){
            for(const n of S.visible)if(n.projection?.target&&n.components.Camera.$enabled)layers|=n.projection.mask;
        }
        if(!enabled||volumes.length!==total||layers!==secondary)revision++;
        volumes.length=total;
        secondary=layers;
        allViews=(1<<total)-1;
        choices=!!(lod&&driven&&views?.[0]===driven);
        // Match display.exclusions for ordinary meshes. Command draws
        // already have their own objects. A backdrop capture installed
        // after this pass can see other meshes, so stay conservative.
        ordinary=allViews;
        filtered=!!driven&&views?.[0]===driven&&S.doc.captureLayer==null&&!S.doc.captureOpaque;
        if(filtered)for(let i=0;i<total;i++){
            const info=volumes[i].info;
            if(info.onlyDraws||info.graphSubview)ordinary&=~(1<<i);
        }
        epoch++;
        cluster=S.visible.size>=512;
        if(cells.size>Math.max(4096,2*S.visible.size))cells.clear();
        enabled=true;
        for(const n of S.visible){
            const sprite=n.kind==='SpriteRenderer',mesh=n.kind==='MeshRenderer'||n.kind==='SkinnedMeshRenderer';
            n.culled=n.forceRenderingOff?true:sprite?(!n.visible||n.sprite===null||!n.skin&&!spriteInside(n)):
                mesh&&(!n.visible||!meshInside(n));
            if(n.pinned||n.light||n.sound||n.speakers||n.label||n.line||n.ui||n.tilemap||n.button||
                (n.fx?n.fx.items.length:!n.culled&&n.parts?.length)){
                requireTransform(n);
                if(n.skin&&n.visible&&!n.culled){
                    requireTransform(S.map[n.skin.root]);
                    for(const id of n.skin.bones)requireTransform(S.map[id]);
                }
            }
        }
    }
    return {prepare:(driven,views,count,lod)=>S.readSpace(()=>prepare(driven,views,count,lod)),sphere,inside,required:n=>!enabled||needed.has(n),
        get enabled(){return enabled},get revision(){return revision},get count(){return enabled?needed.size:S.visible.size}};
}

// A dedicated Lens camera renders each panel game and secondary
// RenderTexture. The world camera only sees the physical screen and cursors.
// The headset composites the panel with the room even when a material
// disables blending. A normal game display starts opaque. Apply that rule
// to the base game surface only. Camera.backgroundColor, RenderTextures,
// captures and overlay cameras retain their authored alpha.
function polyScreenSurface(view,present,transparent){
    if(!present||transparent||!view.color||view.clearFlags===3||view.clearFlags===4||
        !view.clear||view.clear[3]===1)return view;
    const [r,g,b]=view.clear;
    return {...view,clear:[r,g,b,1]};
}

function polyDisplay(M,stage,root,camera,child,xyz,rot,log,bindTexture,white){
    const scene=global.scene,main=camera.renderLayer,views=[],targets=Object.create(null);
    const cursors=[],images=[],cache=new Map();
    let inputScreen=null,config=null,mainMask=-1;
    let filters=false,runtime=null,substitute=null,splitHUD=false;
    let panelEffects=null,isolated=false;
    let board=null,panel=null,maskVersion=0;
    let backdrop=null,requiresScene=false,opaqueScene=null,opaqueBit=0;
    function renderTexture(w,h){
        const tex=scene.createRenderTargetTexture(),control=tex.control;
        const factor=Math.min(1,1024/Math.max(w,h));
        control.outputResolution=RenderTargetProvider.OutputResolution.Custom;
        control.resolution=new vec2(Math.max(1,Math.round(w*factor)),Math.max(1,Math.round(h*factor)));
        control.clearColorOption=ClearColorOption.CustomColor;
        control.clearColor=new vec4(0,0,0,0);
        return tex;
    }
    // Keep the same texture and camera wiring when a game changes
    // resolution. The budget applies to the longest edge, portrait too.
    function resizeGame(surface,aspect,ratio,capture){
        const w=capture?.width??Math.round(1024*ratio*Math.min(1,aspect));
        const h=capture?.height??Math.round(1024*ratio/Math.max(1,aspect));
        if(surface.w===w&&surface.h===h)return;
        surface.w=w;surface.h=h;
        surface.texture.control.resolution=new vec2(Math.max(1,w),Math.max(1,h));
    }
    function surface(name,tex,rgba,round=false,template=null,flip=false){
        const obj=child(stage,name),visual=obj.createComponent('Component.RenderMeshVisual');
        const mat=(template||(tex?script.decal:script.flat)).clone(),pass=mat.mainPass;
        const builder=new MeshBuilder([{name:'position',components:3},{name:'normal',components:3},{name:'texture0',components:2}]);
        builder.topology=MeshTopology.Triangles;builder.indexType=MeshIndexType.UInt16;
        const points=[],indices=[];
        if(round){
            points.push(0,0,0,0,0,1,.5,.5);
            for(let i=0;i<24;i++){
                const angle=i*Math.PI/12,x=Math.cos(angle)*.5,y=Math.sin(angle)*.5;
                points.push(x,y,0,0,0,1,.5+x,.5+y);
                indices.push(0,i+1,(i+1)%24+1);
            }
        }else{
            for(const [x,y] of [[0,0],[1,0],[1,1],[0,1]])points.push(x-.5,y-.5,0,0,0,1,x,flip?1-y:y);
            indices.push(0,1,2,0,2,3);
        }
        builder.appendVerticesInterleaved(points);builder.appendIndices(indices);builder.updateMesh();
        visual.mesh=builder.getMesh();visual.mainMaterial=mat;
        if(tex)pass.baseTex=tex;
        pass.baseColor=rgba;pass.depthTest=false;pass.depthWrite=false;
        pass.blendMode=BlendMode.Normal;
        visual.setRenderOrder(round?100001:100000);
        return {obj,visual,mat,builder,t:obj.getTransform(),pass};
    }
    // The rail lives below the game viewport. It cannot obscure an authored
    // HUD or pass a stick pinch through to a button behind it.
    const badges=[];
    let pad=null;
    const guides=[];
    function disc(name,order,color,round=true){
        const item=surface(name,null,new vec4(...color),round);
        item.visual.setRenderOrder(order);return item;
    }
    function place(item,x,y,w,depth){
        item.t.setLocalPosition(new vec3(x,y,-board.distance+depth));
        item.t.setLocalScale(new vec3(w,w,1));
    }
    function badge(){
        const rim=disc('Control outline',100003,[.33,.93,.79,1]);
        const core=disc('Control',100004,[.03,.07,.1,1]);
        const caption=child(stage,'Control key'),label=caption.createComponent('Component.Text');
        label.size=32;label.twoSided=true;label.depthTest=false;
        label.horizontalAlignment=HorizontalAlignment.Center;
        label.verticalAlignment=VerticalAlignment.Center;
        label.textFill.color=new vec4(.96,1,1,1);
        label.setRenderOrder(100005);
        return {rim,core,caption,label,amount:0};
    }
    function controls(state){
        pad=board&&state.panel?.enabled?state.panel:null;
        const count=pad?pad.buttons.length:0;
        for(let i=0;i<Math.max(count,badges.length);i++){
            const item=badges[i]||(badges[i]=badge());
            const b=pad?.buttons[i];
            if(!b){
                if(item.visible)item.rim.obj.enabled=item.core.obj.enabled=item.caption.enabled=false;
                item.visible=false;continue;
            }
            const pressed=b.stick?!!pad.sticks[b.index].anchor:!!b.owners;
            const target=pressed?1:pad.hover(b)?.55:0;
            const dt=state.time.unscaledDeltaTime;
            if(item.visible&&item.data===b&&target===item.amount)continue;
            item.data=b;item.visible=true;
            item.rim.obj.enabled=item.core.obj.enabled=item.caption.enabled=true;
            item.amount+=(target-item.amount)*(1-Math.exp(-20*dt));
            if(Math.abs(target-item.amount)<.005)item.amount=target;
            const a=item.amount,w=b.r*(2+.21*a),y=b.y-board.height*.5;
            place(item.rim,b.x,y,w,.1);place(item.core,b.x,y,w-.34,.15);
            item.core.pass.baseColor=new vec4(.035+.14*a,.11+.32*a,.16+.21*a,.88+.12*a);
            item.rim.pass.baseColor=new vec4(.25+.75*a,.94-.15*a,.78-.52*a,1);
            item.label.text=(b.label||b.key||(pad.driving?'Drive':'Move')).toUpperCase();
            const t=item.caption.getTransform(),k=w*Math.min(.54,.99/((b.label||b.key).length||(pad.driving?5:4)));
            t.setLocalPosition(new vec3(b.x,y,-board.distance+.24));t.setLocalScale(new vec3(k,k,1));
        }
        // The square pad shows that full throttle and full steering
        // are simultaneous. The horizontal line is the zero travel point.
        const driving=!!pad?.driving;
        for(let i=0;i<guides.length;i++){
            const guide=guides[i];
            if(guide?.shown&&(!pad?.sticks[guide.index].anchor||guide.driving!==driving)){
                for(const item of guide.parts)item.obj.enabled=false;
                guide.shown=false;
            }
        }
        if(pad)for(const lane of pad.sticks)if(lane.anchor)showStick(lane,driving);
    }
    function showStick({index,axis,anchor},driving){
        const key=driving?2:index;
        let guide=guides[key];
        if(!guide){
            const parts=[
                disc('Movement range',100009,index?[1,.68,.23,.7]:[.29,1,.83,.58],!driving),
                disc('Movement pad',100010,[.02,.08,.11,.73],!driving),
                disc('Movement vector',100012,index?[.4,1,.91,1]:[1,.8,.22,1])];
            if(driving)parts.push(disc('Neutral',100011,[.68,.92,1,.78],false));
            guide=guides[key]={parts,driving,index};
        }
        if(!guide.shown){
            for(const item of guide.parts)item.obj.enabled=true;
            guide.shown=true;
        }
        const {x,y,r}=anchor,[border,base,dot,line]=guide.parts;
        place(border,x,y,r*2+.4,.36);place(base,x,y,r*2,.39);
        if(line){
            line.t.setLocalPosition(new vec3(x,y,-board.distance+.41));
            line.t.setLocalScale(new vec3(2*r,.1,1));
            const band=Math.sign(axis.y);
            if(dot.band!==band){
                dot.band=band;
                dot.pass.baseColor=band>0?new vec4(.19,1,.72,1):band<0?new vec4(1,.45,.19,1):new vec4(1,.96,.76,1);
            }
        }
        place(dot,x+axis.x*r,y+axis.y*r,1.85,.46);
    }
    // Six offscreen cameras can target separate faces. Assemble a single
    // sampling texture on the GPU after those draws. Never read the cube
    // back to JS as it changes. Reuse the camera and layer across captures.
    const cubeViews=new Map(),freeCubes=[];
    function releaseCube(t){
        const view=cubeViews.get(t);
        if(!view)return;
        cubeViews.delete(t);freeCubes.push(view);
        view.obj.enabled=false;
        view.c.renderTarget=view.asset=null;
        for(const q of view.quads){q.obj.enabled=false;q.pass.baseTex=white}
    }
    function cube(state,t,edge){
        let view=cubeViews.get(t);
        if(view&&view.revision===t.revision)return view;
        if(view&&view.edge!==edge){releaseCube(t);view=null}
        if(!view){
            view=freeCubes.pop();
            if(!view){
                const obj=child(stage,'Reflection atlas'),c=obj.createComponent('Component.Camera');
                c.devicePropertyUsage=Camera.DeviceProperty.None;
                c.renderLayer=LayerSet.makeUnique();
                c.type=Camera.Type.Orthographic;c.size=2;c.near=.1;c.far=10;
                c.renderOrder=camera.renderOrder-19;
                view={obj,c,gpu:true,quads:[],mips:1};
            }
            view.obj.enabled=true;view.edge=edge;
            view.c.renderTarget=view.asset=renderTexture(edge*4,edge*2);
            view.c.aspect=2;
            cubeViews.set(t,view);
        }
        for(let face=0;face<6;face++){
            let part=t.faces?.[face];
            if(!t.target&&!t.gpuFaces?.[face]){
                const pixels=state.cubes.read(t,face);
                part=state.cubes.face(t,face);
                state.targets.uploaded(part,pixels);
            }
            let q=view.quads[face];
            if(!part){if(q)q.obj.enabled=false;continue}
            if(!q||q.flip!==!!part.inverted){
                if(q)q.obj.destroy();
                q=view.quads[face]=surface('Cube face '+face,white,new vec4(1,1,1,1),false,null,!!part.inverted);
                q.flip=!!part.inverted;
                q.obj.layer=view.c.renderLayer;q.pass.blendMode=BlendMode.Disabled;
                q.t.setLocalPosition(new vec3(face%3-1.5,face<3?-.5:.5,-4));
            }
            q.obj.enabled=true;
            bindTexture(state.doc,part.id,q);
        }
        view.revision=t.revision;
        return view;
    }
    function target(doc,id){
        if(!id||!doc.textureInfo?.[id]?.target)return null;
        const info=doc.textureInfo[id];
        if(info.$dead)return null;
        return targets[id]||(targets[id]=renderTexture(info.width,info.height));
    }
    // A selected image pass composites two GPU textures. The source
    // and destination are distinct so the camera never samples itself.
    let compositor=null;
    function compose(state,aspect,effect){
        if(!effect){
            if(compositor)compositor.root.enabled=false;
            return;
        }
        if(!compositor){
            const root=child(stage,'Game screen mix'),c=root.createComponent('Component.Camera');
            c.devicePropertyUsage=Camera.DeviceProperty.None;
            c.renderLayer=LayerSet.makeUnique();
            c.type=Camera.Type.Orthographic;c.size=2;c.near=.1;c.far=10;
            c.renderOrder=camera.renderOrder-1;
            const make=(name,layer)=>{
                const item=surface(name,white,new vec4(1,1,1,1));
                item.obj.layer=c.renderLayer;
                item.visual.setRenderOrder(layer);
                item.t.setLocalPosition(new vec3(0,0,-4));
                item.pass.blendMode=layer?BlendMode.Normal:BlendMode.Disabled;
                return item;
            };
            compositor={root,c,base:make('Screen background',0),overlay:make('Screen overlay',1)};
        }
        const box=compositor;
        box.root.enabled=true;box.c.renderTarget=panel.texture;
        box.c.aspect=aspect;
        if(!box.source)box.texture=box.source=renderTexture(1024,1024/aspect);
        resizeGame(box,aspect,state.host?.scale()??1);
        function bind(item,image){
            item.obj.enabled=!!image;
            if(!image)return;
            if(image.panel)item.pass.baseTex=box.source;
            else{
                const tex=image.id;
                item.tex=tex;bindTexture(state.doc,tex,item);
            }
            const ratio=image.width/image.height;
            let dx=1,dy=1;
            if(effect.fit===1||effect.fit===3&&ratio<=aspect)dy=ratio/aspect;
            else if(effect.fit===2||effect.fit===3)dx=aspect/ratio;
            if(item.dx===dx&&item.dy===dy&&item.aspect===aspect)return;
            item.dx=dx;item.dy=dy;item.aspect=aspect;
            const points=[];
            for(const [x,y] of [[0,0],[1,0],[1,1],[0,1]])
                points.push(x-.5,y-.5,0,0,0,1,.5+(x-.5)*dx,.5+(y-.5)*dy);
            const mesh=item.builder;
            mesh.eraseVertices(0,mesh.getVerticesCount());
            mesh.appendVerticesInterleaved(points);mesh.updateMesh();
            item.t.setLocalScale(new vec3(aspect*2,2,1));
        }
        bind(box.base,effect.base);
        bind(box.overlay,effect.overlay);
    }
    // A tiled, linear-light cube. A 32-step cube needs 32,768 entries,
    // independent of the game resolution. Keep its texture across frames.
    function colorTable(crop,post){
        const pass=crop.quad.pass;
        if(!post||post[3]===2){
            if(crop.lut===undefined){pass.ppLut=white;pass.ppUser=white}
            return;
        }
        let lut=crop.lut;
        if(!lut){
            const count=runtime.doc.post.lutSize||32,cols=Math.ceil(Math.sqrt(count)),rows=Math.ceil(count/cols);
            const grid=new vec4(cols,rows,count,0);
            const tex=renderTexture(cols*count,rows*count);
            if(typeof TextureUsage!=='undefined'&&typeof global.deviceInfoSystem?.isFormatSupported==='function'){
                const precision=TextureFormat.RGBA16Float;
                if(global.deviceInfoSystem.isFormatSupported(precision,TextureUsage.Render|TextureUsage.Filter))
                    tex.control.format=precision;
            }
            const obj=child(stage,'Grading table'),c=obj.createComponent('Component.Camera');
            c.devicePropertyUsage=Camera.DeviceProperty.None;
            c.type=Camera.Type.Orthographic;c.near=.1;c.far=10;c.size=2;
            c.renderTarget=tex;c.renderLayer=LayerSet.makeUnique();c.renderOrder=camera.renderOrder-(runtime.features?1024:80);
            c.aspect=cols/rows;
            const quad=surface('Grade',white,grid,false,script.gradeTable);
            quad.obj.layer=c.renderLayer;quad.pass.blendMode=BlendMode.Disabled;
            quad.t.setLocalPosition(new vec3(0,0,-4));
            quad.t.setLocalScale(new vec3(c.aspect*2,2,1));
            pass.ppGrid=grid;pass.ppLut=tex;
            const curveTexture=ProceduralTextureProvider.createWithFormat(128,4,TextureFormat.RGBA8Unorm);
            quad.pass.baseTex=curveTexture;
            lut=crop.lut={obj,c,quad,tex,curveTexture,cols,rows,count};
        }
        const prev=lut.data;
        let dirty=prev?.curves!==post.curves;
        if(dirty)lut.curveTexture.control.setPixels(0,0,128,4,post.curves.data);
        if(prev?.amount!==post.amount)pass.ppGrid=new vec4(lut.cols,lut.rows,lut.count,post.amount);
        if(prev?.lookup!==post.lookup){
            const maps=crop.quad.shaderMaps||(crop.quad.shaderMaps={});
            maps.ppUser=post.lookup;
            bindTexture(runtime.doc,post.lookup,crop.quad,'ppUser');
        }
        for(let j=0;j<=16;j++){
            if(j===3||j===4)continue;
            const i=j*4;
            if(prev&&prev[i]===post[i]&&prev[i+1]===post[i+1]&&prev[i+2]===post[i+2]&&prev[i+3]===post[i+3])continue;
            lut.quad.pass['pp'+j]=new vec4(post[i],post[i+1],post[i+2],post[i+3]);
            dirty=true;
        }
        lut.data=post;
        lut.c.enabled=dirty;
    }
    // Lens exposes a symmetric camera. Render the enclosing frustum and
    // extract the requested UV rectangle on a dedicated GPU layer. A
    // reflected view reverses the horizontal coordinate of this rectangle.
    const identity=[1,0,0,0,0, 0,1,0,0,0, 0,0,1,0,0, 0,0,0,1,0];
    function extraction(entry,out,image,order){
        const grade=entry.info.grade,info=entry.info;
        const post=info.featureCopy?null:info.post;
        if(entry.crop?.lut)entry.crop.lut.c.enabled=false;
        const renderer=runtime.features?.settings?.(entry.node.universal?.rendererIndex);
        const ao=entry.node.ao||(renderer?renderer.obscurance:entry.node.raw?.obscurance);
        const depth=ao&&script.resolveColor&&!entry.capture&&!info.featureCopy&&
            entry.node.universal?.renderType!==1&&!entry.node.universal?.stack?.length&&Camera.depthStencilRenderTargetSupported();
        if(!depth&&entry.depth){
            const old=entry.c.depthStencilRenderTarget;
            if(old){old.targetTexture=null;entry.c.depthStencilRenderTarget=old}
            entry.depth=null;
        }
        const viewport=info.drawViewport;
        if(!image.adjusted&&!grade&&!depth&&!viewport&&!info.drawCrop&&!post){
            if(entry.crop)entry.crop.obj.enabled=false;
            return out;
        }
        let crop=entry.crop;
        if(!crop){
            const obj=child(stage,'Projection resolve'),c=obj.createComponent('Component.Camera');
            c.devicePropertyUsage=Camera.DeviceProperty.None;
            c.type=Camera.Type.Orthographic;c.size=2;c.near=.1;c.far=10;
            c.renderLayer=LayerSet.makeUnique();
            const quad=surface('Projection window',white,new vec4(1,1,1,1),false,script.resolveColor);
            quad.obj.layer=c.renderLayer;quad.pass.blendMode=BlendMode.Disabled;
            quad.t.setLocalPosition(new vec3(0,0,-4));
            crop=entry.crop={obj,c,quad};
        }
        if(script.resolveColor){
            const m=grade||identity,p=crop.quad.pass;
            if(crop.grade?.length!==m.length||m.some((v,i)=>v!==crop.grade[i])){
                p.baseColor=new vec4(+!!runtime.doc.linearPasses,+(m.length>=60),+(m.length===92),1);
                p.matrixR=new vec4(m[0],m[1],m[2],m[3]);p.matrixG=new vec4(m[5],m[6],m[7],m[8]);
                p.matrixB=new vec4(m[10],m[11],m[12],m[13]);p.matrixA=new vec4(m[15],m[16],m[17],m[18]);
                p.gradeBias=new vec4(m[4],m[9],m[14],m[19]);
                for(let i=20;i<m.length;i+=4){
                    const key=i<60?'quadratic'+((i-20)/4):'neighbor'+((i-60)/4);
                    p[key]=new vec4(m[i],m[i+1],m[i+2],m[i+3]);
                }
                crop.grade=m;
            }
        }
        const extent=out.control.resolution,ratio=extent.x/extent.y;
        // One rendering pixel per pixel of the destination rectangle.
        // Reuse the attachment when a player joins or a window animates.
        const size=info.screenWindow?{x:Math.max(1,Math.round(extent.x*viewport[2])),
            y:Math.max(1,Math.round(extent.y*viewport[3]))}:extent;
        // A subview with a shifted projection or a viewport resolves
        // through a separate texture. Start that scratch surface empty
        // and leave untouched pixels of the destination visible.
        const overlay=(info.drawCrop||info.graphSubview||info.screenWindow||info.hud)&&(info.clearFlags===3||info.clearFlags===4);
        crop.quad.pass.blendMode=overlay?BlendMode.Normal:BlendMode.Disabled;
        crop.obj.enabled=true;
        crop.c.renderOrder=order;
        crop.c.aspect=ratio;
        if(crop.out!==out){crop.out=out;crop.c.renderTarget=out}
        // Keep a stable allocation while lens shift animates. Use extra
        // headroom only for off-axis cameras, within the shared edge cap.
        const padded=image.sx>1||image.sy>1;
        if(crop.w!==size.x||crop.h!==size.y||crop.padded!==padded){
            crop.w=size.x;crop.h=size.y;crop.padded=padded;
            const factor=padded?1.5:1;
            if(!crop.scratch){
                crop.scratch=renderTexture(size.x*factor,size.y*factor);
                crop.quad.pass.baseTex=crop.scratch;
            }else{
                const scale=Math.min(factor,1024/Math.max(size.x,size.y));
                crop.scratch.control.resolution=new vec2(Math.max(1,Math.round(size.x*scale)),Math.max(1,Math.round(size.y*scale)));
            }
            crop.placement=null;
        }
        // The game uses a bottom-left pixel origin. Resolve a command
        // viewport inside that rectangle without stretching the frustum
        // or clearing pixels written by previous commands on this target.
        const placement=viewport||[0,0,1,1];
        if(!crop.placement||placement.some((v,i)=>v!==crop.placement[i])){
            const [x,y,w,h]=placement;
            crop.quad.t.setLocalScale(new vec3(ratio*2*w,2*h,1));
            crop.quad.t.setLocalPosition(new vec3(ratio*(2*x+w-1),2*y+h-1,-4));
            crop.placement=placement;
        }
        if(info.screenWindow||info.hud){
            // A camera clear fills its own window. Only the first window
            // initializes the display. Later resolves must retain neighbours.
            const mode=info.firstWindow?ClearColorOption.CustomColor:ClearColorOption.None;
            const value=new vec4(0,0,0,runtime.doc.transparentScreen?0:1);
            const attachment=crop.c.colorRenderTargets[0];
            if(attachment){attachment.clearColorOption=mode;attachment.clearColor=value}
            if(info.firstWindow){out.control.clearColorOption=mode;out.control.clearColor=value}
        }else if(viewport){
            const tint=info.clear||[0,0,0,0];
            const clear=info.clearFlags!==3&&info.clearFlags!==4;
            const mode=clear?ClearColorOption.CustomColor:ClearColorOption.None;
            const value=new vec4(tint[0],tint[1],tint[2],tint[3]);
            const attachment=crop.c.colorRenderTargets[0];
            if(attachment){attachment.clearColorOption=mode;attachment.clearColor=value}
            out.control.clearColorOption=mode;out.control.clearColor=value;
        }
        if(runtime.doc.aoSamples&&script.resolveColor){
            const p=crop.quad.pass;
            if(depth){
                const pixels=crop.scratch.control.resolution,c=entry.c;
                if(!entry.depth){
                    entry.depth=scene.createDepthStencilRenderTargetTexture();
                    const control=entry.depth.control;
                    control.outputResolution=RenderTargetProvider.OutputResolution.Custom;
                    control.depthClearOption=DepthClearOption.CustomValue;
                    control.clearDepthValue=1;
                    p.aoDepth=entry.depth;
                }
                if(crop.dw!==pixels.x||crop.dh!==pixels.y||crop.dtex!==entry.depth){
                    entry.depth.control.resolution=pixels;
                    crop.dw=pixels.x;crop.dh=pixels.y;crop.dtex=entry.depth;
                    const target=c.depthStencilRenderTarget||Camera.createDepthStencilRenderTarget();
                    target.targetTexture=entry.depth;
                    target.depthClearOption=DepthClearOption.CustomValue;target.clearDepthValue=1;
                    c.depthStencilRenderTarget=target;
                }
                const span=image.ortho?image.size:2*Math.tan(.5*image.fov);
                p.aoLens=new vec4(info.near,info.far,+image.ortho,ao.after?3:1.5*(1+ao.direct));
                p.aoExtent=new vec4(1/pixels.x,1/pixels.y,span*image.aspect,span);
                p.aoStyle=new vec4(ao.intensity,ao.radius,ao.falloff,ao.taps);
                p.aoShift=new vec4(ao.x||0,ao.y||0,0,0);
            }else{
                p.aoStyle=new vec4(0,1,1,4);
                p.aoDepth=white;
            }
        }
        if(crop.point!==!!info.drawPoint){
            const sampler=crop.quad.pass.samplers?.baseTex;
            if(sampler)sampler.filtering=info.drawPoint?FilteringMode.Nearest:FilteringMode.Bilinear;
            crop.point=!!info.drawPoint;
        }
        let {u,t,x,y}=image;
        if(info.drawCrop){
            const [a,b,w,h]=info.drawCrop;
            x+=u*(a+w*.5-.5);y+=t*(b+h*.5-.5);
            u*=w;t*=h;
        }
        if(runtime.doc.post?.color&&script.resolveColor){
            const pass=crop.quad.pass;
            colorTable(crop,post);
            if(crop.post!==post||!crop.hasPost){
                if(post){
                    for(let i=0;i<post.length;i+=4){
                        if(i>=20&&i<68)continue;
                        if(crop.post&&post[i]===crop.post[i]&&post[i+1]===crop.post[i+1]&&
                            post[i+2]===crop.post[i+2]&&post[i+3]===crop.post[i+3])continue;
                        pass['pp'+(i/4)]=new vec4(post[i],post[i+1],post[i+2],post[i+3]);
                    }
                }else pass.pp0=new vec4(1,1,1,0);
                crop.post=post;crop.hasPost=true;
            }
            if(crop.u!==u||crop.t!==t||crop.x!==x||crop.y!==y||crop.pw!==size.x||crop.ph!==size.y){
                pass.ppWindow=new vec4(x,y,u,t);
                pass.ppExtent=new vec4(u/size.x,t/size.y,ratio,0);
                crop.pw=size.x;crop.ph=size.y;
            }
        }
        // Signed steps in output pixels, including a mirrored or shifted
        // projection. Clamp to texel centers inside the extracted view.
        if(grade?.length===92){
            const du=u/size.x,dv=t/size.y;
            if(crop.du!==du||crop.dv!==dv||crop.ex!==x||crop.ey!==y){
                const rx=.5*Math.abs(du)*(size.x-1),ry=.5*Math.abs(dv)*(size.y-1);
                crop.quad.pass.stepUV=new vec4(du,dv,0,0);
                crop.quad.pass.edgeUV=new vec4(x-rx,y-ry,x+rx,y+ry);
                crop.du=du;crop.dv=dv;crop.ex=x;crop.ey=y;
            }
        }
        if(crop.u!==u||crop.t!==t||crop.x!==x||crop.y!==y){
            Object.assign(crop,{u,t,x,y});
            const points=[];
            for(const [a,b] of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]])
                points.push(a,b,0,0,0,1,x+a*u,y+b*t);
            const mesh=crop.quad.builder;
            mesh.eraseVertices(0,mesh.getVerticesCount());mesh.appendVerticesInterleaved(points);mesh.updateMesh();
        }
        return crop.scratch;
    }
    // Split a fractional lookup into its four integer taps before shader
    // execution. Decode each texel independently in linear projects. Only
    // recompute when the material changes.
    function filterOffsets(taps,distance){
        const offsets=[];
        for(const [x,y,weight] of taps){
            const u=x*distance,v=y*distance,a=Math.floor(u),b=Math.floor(v);
            for(let i=0;i<=1;i++)for(let j=0;j<=1;j++){
                const p=a+i,q=b+j,w=weight*(1-Math.abs(p-u))*(1-Math.abs(q-v));
                if(!(w>0))continue;
                const hit=offsets.find(t=>t[0]===p&&t[1]===q);
                if(hit)hit[2]+=w;
                else offsets.push([p,q,w]);
            }
        }
        return offsets;
    }
    const filterPool=[];
    let filterCount=0;
    function disableFilter(f){
        f.obj.enabled=f.quad.obj.enabled=false;
        f.c.renderTarget=null;f.out=null;
    }
    // Lay out the chain backwards. Each camera writes into a separate
    // target while the next samples it. Keep the resulting projection
    // window and color grade after the final spatial filter.
    function filtered(entry,tex,image,order,size){
        const sequence=entry.info.kernels;
        if(!sequence)return tex;
        if(!script.filterPass||!runtime.doc.kernelWidth)throw Error('Missing texture filter shader');
        if(filterCount+sequence.length>8)throw Error('At most eight active texture filter passes are supported');
        const {x,y,u,t}=image,du=u/size.x,dv=t/size.y;
        for(let index=sequence.length-1;index>=0;index--){
            const {taps,step,multiplier,alpha}=sequence[index];
            let f=filterPool[filterCount++];
            if(!f){
                const obj=child(stage,'Texture filter'),c=obj.createComponent('Component.Camera');
                c.devicePropertyUsage=Camera.DeviceProperty.None;
                c.type=Camera.Type.Orthographic;c.size=2;c.near=.1;c.far=10;
                c.renderLayer=LayerSet.makeUnique();
                const quad=surface('Filter input',white,new vec4(+!!runtime.doc.linearPasses,0,0,1),false,script.filterPass);
                quad.obj.layer=c.renderLayer;quad.pass.blendMode=BlendMode.Disabled;
                quad.t.setLocalPosition(new vec3(0,0,-4));
                f=filterPool[filterCount-1]={obj,c,quad};
            }
            f.obj.enabled=f.quad.obj.enabled=true;
            f.c.renderOrder=--order;
            if(f.out!==tex){f.out=tex;f.c.renderTarget=tex}
            const pixels=tex.control.resolution,p=f.quad.pass;
            if(f.w!==pixels.x||f.h!==pixels.y){
                f.w=pixels.x;f.h=pixels.y;
                f.c.aspect=pixels.x/pixels.y;
                f.quad.t.setLocalScale(new vec3(2*f.c.aspect,2,1));
                if(f.source)f.source.control.resolution=new vec2(f.w,f.h);
                else f.source=renderTexture(f.w,f.h);
                p.baseTex=f.source;
            }
            if(f.du!==du||f.dv!==dv||f.cx!==x||f.cy!==y||f.imageW!==size.x||f.imageH!==size.y){
                const rx=.5*Math.abs(du)*(size.x-1),ry=.5*Math.abs(dv)*(size.y-1);
                p.pixelStep=new vec4(du,dv,0,0);
                p.extent=new vec4(x-rx,y-ry,x+rx,y+ry);
                f.du=du;f.dv=dv;f.cx=x;f.cy=y;f.imageW=size.x;f.imageH=size.y;
            }
            if(runtime.doc.filterTint){
                const c=multiplier||[1,1,1,1],a=alpha||[1,0];
                if(!f.tint||c.some((v,i)=>v!==f.tint[i])){
                    p.tint=new vec4(c[0],c[1],c[2],c[3]);f.tint=c;
                }
                if(!f.alpha||a[0]!==f.alpha[0]||a[1]!==f.alpha[1]){
                    p.alphaMode=new vec4(a[0],a[1],0,0);f.alpha=a;
                }
            }
            if(f.taps!==taps||f.distance!==step){
                const parts=filterOffsets(taps,step);
                if(parts.length>runtime.doc.kernelWidth)throw Error('Texture filter is wider than the measured shader');
                for(let j=0;j<runtime.doc.kernelWidth;j++){
                    const s=parts[j];
                    p['offset'+j]=s?new vec4(s[0],s[1],s[2],0):new vec4(0,0,0,0);
                }
                f.taps=taps;f.distance=step;
            }
            tex=f.source;
        }
        return tex;
    }
    // A video render target is a real game texture. Other cameras, Blit,
    // UI and ReadPixels must see the same fitted image as the renderer.
    // Retain the output texture and reuse the pass on source changes.
    const moviePool=[];
    function disableMovie(f){
        f.obj.enabled=false;f.key=f.out=null;
        f.quad.pass.baseTex=white;f.c.renderTarget=null;
    }
    function sampleMovie(plane,cx,cy,du,dv){
        const uv=[];
        for(const [x,y] of [[0,0],[1,0],[1,1],[0,1]])
            uv.push(x-.5,y-.5,0,0,0,1,cx+du*(x-.5),cy+dv*(y-.5));
        plane.builder.eraseVertices(0,4);
        plane.builder.appendVerticesInterleaved(uv);
        plane.builder.updateMesh();
    }
    function movieTargets(state,drawn){
        const video=state.video;
        let count=0;
        if(video&&video.outputs.size)for(const player of video.players){
            const id=player.link,t=player.targetTexture;
            if(!id||!player.live||!player.texture||!t||t.$dead||video.outputs.get(id)!==player.id)continue;
            state.targets.draw(t);
            const tex=target(state.doc,id);
            if(!tex)continue;
            drawn.add(tex);
            let f=moviePool[count];
            if(!f){
                const obj=child(root,'Video target');
                const c=obj.createComponent('Component.Camera');
                c.devicePropertyUsage=Camera.DeviceProperty.None;
                c.type=Camera.Type.Orthographic;c.size=2;c.near=.1;c.far=10;
                c.renderOrder=camera.renderOrder-1100+count;
                c.renderLayer=LayerSet.makeUnique();
                const quad=surface('Decoded frame',white,new vec4(1,1,1,1));
                quad.obj.setParent(obj);
                quad.obj.layer=c.renderLayer;quad.pass.blendMode=BlendMode.Disabled;
                quad.t.setLocalPosition(new vec3(0,0,-4));
                quad.t.setLocalRotation(new quat(1,0,0,0));
                f=moviePool[count]={obj,c,quad};
            }
            count++;
            const size=tex.control.resolution;
            const key=player.id+'/'+player.aspectRatio+'/'+size.x+'/'+size.y;
            if(f.key===key&&f.out===tex)continue;
            f.obj.enabled=true;
            f.out=tex;f.c.renderTarget=tex;f.c.aspect=size.x/size.y;
            const black=new vec4(0,0,0,1);
            for(const slot of [tex.control,f.c.colorRenderTargets[0]])if(slot){
                slot.clearColorOption=ClearColorOption.CustomColor;
                slot.clearColor=black;
            }
            // Stereo layout only applies to camera-plane output.
            const [sx,sy,u,v]=video.layout(player,size.x,size.y,false);
            sampleMovie(f.quad,.5,.5,u,v);
            f.quad.t.setLocalScale(new vec3(2*f.c.aspect*sx,2*sy,1));
            bindTexture(state.doc,player.id,f.quad);
            f.key=key;
        }
        for(let i=count;i<moviePool.length;i++)if(moviePool[i].out)disableMovie(moviePool[i]);
    }
    // A plane belongs to a virtual camera's own layer. Never cover the
    // optical display or feed a texture back into the camera producing it.
    function moviePlanes(state,view,size){
        let count=0;
        const image=view.image,c=view.c;
        if(state.video&&!view.capture&&!view.info.onlyDraws&&!view.info.graphSubview){
            for(const player of state.video.players){
                if(!player.texture||player.renderMode>1||!player.live||
                    (player.targetCamera?.$node||state.map[state.doc.camera])!==view.node)continue;
                const surfaces=view.movies||(view.movies=[]);
                let plane=surfaces[count];
                if(!plane){
                    plane=surfaces[count]=surface('Video plane',white,new vec4(1,1,1,1));
                    plane.obj.setParent(view.obj);
                    plane.obj.layer=view.layer;
                }
                count++;
                const right=view.node.projection?.stereoTargetEye===2;
                const key=[player.id,player.renderMode,player.targetCameraAlpha,player.aspectRatio,player.targetCamera3DLayout,right,
                    size.x,size.y,image.aspect,image.ortho,image.size,image.fov,c.near,c.far].join('/');
                if(key===plane.key)continue;
                plane.key=key;
                const near=player.renderMode===1;
                const distance=c.near+Math.min(Math.max(.01,c.near*.1),(c.far-c.near)*.5);
                const h=image.ortho?image.size:2*distance*Math.tan(image.fov*.5);
                const [sx,sy,u,v]=state.video.layout(player,size.x,size.y);
                const [cx,cy,du,dv]=state.video.eye(player,right);
                sampleMovie(plane,cx,cy,du*u,dv*v);
                plane.t.setLocalRotation(new quat(1,0,0,0));
                plane.t.setLocalPosition(new vec3(0,0,-distance));
                plane.t.setLocalScale(new vec3(h*image.aspect*sx,h*sy,1));
                plane.visual.setRenderOrder(near?99000:-99000);
                plane.pass.baseColor=new vec4(1,1,1,player.targetCameraAlpha);
                bindTexture(state.doc,player.id,plane);
                plane.obj.enabled=true;
            }
        }
        hideMovies(view,count);
    }
    function hideMovies(view,from){
        if(!view.movies)return;
        for(let i=from;i<view.movies.length;i++){
            const p=view.movies[i];
            if(p.key){p.key=null;p.obj.enabled=false;p.pass.baseTex=white}
        }
    }
    function drawSky(view,faces,pose,image){
        let item=view.sky;
        if(!faces?.texture){
            if(item)item.obj.enabled=false;
            return;
        }
        if(!item){
            item=view.sky=surface('Sky',white,new vec4(1,1,1,1),false,script.skyLayer);
            item.obj.setParent(view.obj);
            item.obj.layer=view.layer;
            item.t.setLocalRotation(new quat(1,0,0,0));
            item.pass.blendMode=BlendMode.Disabled;
            item.visual.setRenderOrder(-1000000);
        }
        if(item.tex!==faces.texture||item.source!==config){
            item.tex=faces.texture;item.source=config;
            bindTexture(config,item.tex,item);
        }
        // The screen triangle pair is always inside both clip planes. The
        // camera supplies rotation only, so translation produces no parallax.
        const d=view.c.near+Math.min(1,(view.c.far-view.c.near)*.5);
        const sy=image.ortho?1:Math.tan(image.fov*.5);
        const sx=image.ortho?1:sy*image.aspect;
        const h=image.ortho?image.size:2*d*sy;
        const q=faces.yaw?M.product(M.q(0,Math.sin(faces.yaw*.5),0,Math.cos(faces.yaw*.5)),pose.q):pose.q;
        const gain=faces.gain,k=Math.pow(2,-(view.info?.fixedExposure??0));
        item.pass.baseColor=gain?new vec4(k*gain[0],k*gain[1],k*gain[2],1):new vec4(k,k,k,1);
        item.pass.skyRotation=new vec4(q.x,q.y,q.z,q.w);
        item.pass.skyProjection=new vec4(sx,sy,1-2/faces.span,0);
        item.t.setLocalPosition(new vec3(0,0,-d));
        item.t.setLocalScale(new vec3(h*image.aspect,h,1));
        item.obj.enabled=true;
    }
    function view(index,capture){
        if(index>=(capture?10:8))throw Error('At most eight active render cameras are supported');
        if(views[index])return views[index];
        const obj=child(root,'Camera '+index);
        const c=obj.createComponent('Component.Camera');
        c.enabled=false;
        const layer=LayerSet.makeUnique();
        c.renderLayer=layer;
        c.devicePropertyUsage=Camera.DeviceProperty.None;
        // Bit 9 is the physical eye, also used by LOD and panel masks.
        const maskBit=index===9?1024:1<<index;
        return views[index]={obj,c,layer,t:obj.getTransform(),mask:0,maskBit};
    }
    function update(state){
        const doc=state.doc;
        inputScreen=state.screen;config=doc;runtime=state;filters=false;
        let next=0,dirty=false;filterCount=0;
        const aspect=doc.display?doc.aspect||1.5:0;
        if(aspect&&(!panel||panel.aspect!==aspect||panel.distance!==doc.screenDistance||
            panel.span!==doc.screenWidth||panel.poke!==doc.screenPoke)){
            board=polyScreenMapping(aspect,doc.screenDistance,doc.screenWidth,doc.screenPoke);
            const texture=renderTexture(1024,1024/aspect);
            if(!panel)panel=surface('Game view',texture,new vec4(1,1,1,1));
            else panel.pass.baseTex=texture;
            panel.texture=texture;panel.aspect=aspect;panel.w=panel.h=0;
            panel.distance=doc.screenDistance;panel.span=doc.screenWidth;panel.poke=doc.screenPoke;
            panel.t.setLocalPosition(new vec3(0,0,-board.distance));
            panel.t.setLocalScale(new vec3(board.width,board.height,1));
            dirty=true;
        }
        if(!aspect&&board){
            board=null;dirty=true;
            for(const c of cursors)if(c)c.obj.enabled=false;
            for(const c of images)if(c)c.obj.enabled=false;
        }
        if(panel){
            panel.obj.enabled=!!aspect;
            if(aspect)resizeGame(panel,aspect,state.host?.scale()??1,state.capture?.request);
            if(aspect&&!board)board=polyScreenMapping(aspect,doc.screenDistance,doc.screenWidth,doc.screenPoke);
        }
        const primary=state.map[doc.camera],visibleMask=primary?.projection?.mask??-1;
        substitute=state.targets?.primaryView?.(primary);
        if(substitute)filters=true;
        if(visibleMask!==mainMask){mainMask=visibleMask;dirty=true}
        const drawn=new Set();
        if(state.video||moviePool.length)movieTargets(state,drawn);
        function prepare(n,tex,order,capture,pass){
            if(!n||!n.projection&&!pass?.face&&!pass?.info?.panelSettings||!state.active(n)||!pass&&!n.components.Camera.$enabled||!tex)return;
            const viewInfo=pass?.base&&n===primary&&substitute||pass?.info||(n===primary&&substitute)||n.projection;
            const output=capture==='opaque'?
                {...viewInfo,kernels:null,grade:null,priorGrade:null,priorKernels:null,graphViews:null}:
                state.features&&!pass?.featureCopy?state.features.output(n,viewInfo):viewInfo;
            let info=polyScreenSurface(output,!!pass?.base&&!capture,doc.transparentScreen);
            if(pass?.window)info={...info,drawViewport:pass.window,screenWindow:true,firstWindow:pass.first};
            const w=pass?.pose||state.cameras.motion(n),entry=view(next++,capture),c=entry.c;
            if(entry.capture!==capture){entry.capture=capture;dirty=true}
            if(!entry.used||entry.mask!==info.mask){dirty=true;entry.used=true;entry.mask=info.mask}
            const image=state.cameras.output(info,w);
            entry.info=info;entry.pose=w;entry.node=n;entry.image=image;entry.detail=pass?.detail;
            if(info.onlyDraws||info.featureList||info.captured||info.panelSettings||info.scene)filters=true;
            entry.planes=info.hud?null:state.cameras.clipPlanes(info,w);
            entry.depthAxis=info.layerCullDistances&&!info.layerCullSpherical?M.rotate(w.q,M.v(0,0,1)):null;
            if(entry.planes||info.layerCullDistances)filters=true;
            entry.order=pass?.layerOrder??(camera.renderOrder+(order-camera.renderOrder)*(state.features?28:2));
            entry.finish=entry.order+(pass?.window?pass.layers?.length||0:0)*(state.features?28:2);
            entry.size=tex.control.resolution;
            let front=0,back=0;
            if(info.graphViews)for(const layer of info.graphViews)if(layer.background)back++;else front++;
            entry.behind=back;
            entry.mainOrder=entry.order-1-(info.kernels?.length||0)-2*front;
            if(entry.prior?.crop)entry.prior.crop.obj.enabled=false;
            return entry;
        }
        // Allocate color attachments backwards, then issue the scene
        // cameras forwards. The previous camera writes directly into the
        // first filter's input. No texture copy or CPU readback is needed.
        // A split-screen resolve encloses the entire stack.
        function attach(entry,out,window=false){
            const {info,image,order,size}=entry;
            let tex=window?out:extraction(entry,out,image,entry.finish);
            if(info.kernels)tex=filtered(entry,tex,image,order,size);
            if(entry.texture!==tex){entry.texture=tex;entry.c.renderTarget=tex}
            if(!info.priorGrade&&!info.priorKernels)return tex;
            const prior=entry.prior||(entry.prior={});
            prior.node=entry.node;
            prior.info={featureCopy:true,grade:info.priorGrade,kernels:info.priorKernels};
            const before=entry.mainOrder-2*entry.behind-1;
            const screen={...image,x:.5,y:.5,u:1,t:1,sx:1,sy:1,adjusted:false};
            if(info.priorGrade)tex=extraction(prior,tex,screen,before);
            return info.priorKernels?filtered(prior,tex,screen,before,size):tex;
        }
        function render(entry){
            const {info,image,texture:tex,size,c,capture,node:n,pose:w,mainOrder,behind:back}=entry;
            const layers=info.graphViews;
            c.renderOrder=mainOrder;
            if(layers){
                let before=mainOrder-back*2+1,after=mainOrder+2;
                let clearBackground=true;
                for(const layer of layers){
                    const lower=layer.background;
                    const fields={...info,graphViews:null,graphDraws:layer.graphDraws,graphSubview:true,onlyDraws:true,
                        featureCopy:true,grade:null,kernels:null,priorGrade:null,priorKernels:null,
                        drawViewport:layer.drawViewport,drawCrop:layer.drawCrop,drawPoint:layer.drawPoint,post:null,
                        clearFlags:lower&&clearBackground?info.clearFlags:4,mask:-1,
                        customView:layer.view||info.customView,customProjection:layer.project||info.customProjection};
                    if(lower)clearBackground=false;
                    const pose=fields.customView?state.cameras.motion({projection:fields}):w;
                    drive(n,tex,0,false,{info:fields,pose,featureCopy:true,layerOrder:lower?before:after});
                    if(lower)before+=2;else after+=2;
                }
            }
            if((state.spriteMasks||state.ui?.masks||state.doc.listState)&&!entry.stencil&&Camera.depthStencilRenderTargetSupported()){
                const stencil=c.depthStencilRenderTarget||Camera.createDepthStencilRenderTarget();
                stencil.stencilClearOption=StencilClearOption.CustomValue;
                stencil.clearStencilValue=0;
                c.depthStencilRenderTarget=stencil;
                entry.stencil=true;
            }
            c.type=image.ortho?Camera.Type.Orthographic:Camera.Type.Perspective;
            c.aspect=image.aspect;
            c.near=Math.max(.001,info.near);c.far=Math.max(c.near+.01,info.far);
            if(image.ortho)c.size=image.size;
            else c.fov=image.fov;
            const transparent=(info.graphSubview||info.screenWindow||info.hud)&&entry.crop?.scratch===tex&&(info.clearFlags===3||info.clearFlags===4);
            const sky=info.clearFlags===1&&!info.hud&&!back&&!capture;
            const color=info.clear,background=!transparent&&(info.color||sky&&color)?new vec4(color[0],color[1],color[2],color[3]):new vec4(0,0,0,0);
            const clear=transparent||!back&&info.clearFlags!==3&&info.clearFlags!==4;
            if(!drawn.has(tex)){
                tex.control.clearColorOption=clear?ClearColorOption.CustomColor:ClearColorOption.None;
                tex.control.clearColor=background;
                drawn.add(tex);
            }
            c.enableClearDepth=!!back||info.clearFlags!==4;
            const slot=c.colorRenderTargets[0];
            if(slot){
                slot.clearColorOption=clear?ClearColorOption.CustomColor:ClearColorOption.None;
                slot.clearColor=background;
            }
            entry.t.setLocalPosition(xyz(w.p));
            entry.t.setLocalRotation(rot(w.q));
            if(info.panelSettings){if(entry.movies)hideMovies(entry,0)}
            else if(state.video||entry.movies)moviePlanes(state,entry,size);
            c.enabled=!capture||capture==='opaque'||requiresScene||!!state.graphs?.needsBackdrop();
            drawSky(entry,sky&&state.harmonics?.environment(n),w,image);
            return entry;
        }
        function drive(n,tex,order,capture=false,pass=null){
            const base=prepare(n,tex,order,capture,pass);
            if(!base)return;
            const layers=pass?.layers||pass?.overlays;
            if(!layers?.length){
                attach(base,tex);
                return render(base);
            }
            const stack=[base];
            for(const layer of layers){
                state.secondaryMask|=layer.info.mask;
                const item=prepare(layer.n,tex,++order,false,layer);
                if(item)stack.push(item);
            }
            const window=!!pass.window;
            if(window)tex=extraction(base,tex,base.image,base.finish);
            for(let i=stack.length-1;i>=0;i--)tex=attach(stack[i],tex,window&&i===0);
            for(const entry of stack)render(entry);
            return base;
        }
        const effect=aspect&&state.targets?.finalImage;
        compose(state,aspect,effect);
        state.secondaryMask=0;
        // A URP stack shares the color surface. Reserve one draw order per
        // active layer after the base and before any screen compositing.
        const screenOrder=camera.renderOrder-(effect?2:1);
        const screens=aspect?state.cameras.screenViews():[];
        const count=screens.reduce((v,p)=>v+1+(p.layers?.length||0),0);
        const first=screenOrder-Math.max(0,count-1);
        const hud=!!screens[screens.length-1]?.info.hud;
        if(hud!==splitHUD){splitHUD=hud;dirty=true}
        if(hud)filters=true;
        if(aspect){
            // RGB-only filters can write zero alpha even though the
            // presentation surface is opaque. Keep alpha on the intermediate
            // targets and respect transparent or overlay-only panels.
            const opaque=!doc.transparentScreen&&screens.some(p=>p.base&&
                (p.info.clearFlags===1||p.info.color&&p.info.clearFlags!==3&&p.info.clearFlags!==4));
            if(panel.opaque!==opaque){
                panel.opaque=opaque;panel.pass.blendMode=opaque?BlendMode.Disabled:BlendMode.Normal;
            }
            const out=effect?compositor.source:panel.texture;
            let order=first;
            for(const pass of screens){
                if(pass.n!==primary)state.secondaryMask|=pass.info.mask;
                pass.first=order===first;
                drive(pass.n,out,order,false,pass);
                order+=1+(pass.layers?.length||0);
            }
        }
        if(state.targets)for(const pass of state.targets.passes(8-next,substitute)){
            if(!pass.info.panelSettings)state.secondaryMask|=pass.info.mask;
            const out=target(doc,pass.info.target);
            drive(pass.n,out,camera.renderOrder-22+next,false,pass);
        }
        // Capture the full camera set before choosing the render subset.
        // Cull unselected levels only once the complete set of Lens view
        // slots is known. Backdrop capture adds another view below.
        // Select the terrain mesh before visibility reads renderer bounds.
        // Overlays and offscreen cameras participate in the same split budget.
        state.terrain?.patches?.prepare(!board&&state.adapter.viewer?.(),views,next);
        const selected=!!(state.levels&&doc.captureLayer==null&&!doc.captureOpaque);
        const driven=aspect&&screens.length&&next?views[0]:null;
        if(selected){
            const primaryView=!board&&state.adapter.viewer?.();
            state.readSpace(()=>{
                state.levels.prepare(primaryView,views,next);
                state.visibility?.prepare(driven,views,next,true);
            });
        }else state.visibility?.prepare(driven,views,next,false);
        // Capture the lower sorting layers independently. Never sample the
        // render target currently being drawn. Reuse its camera and disable
        // the pass between bursts, including during the initial delay.
        if(aspect&&doc.captureLayer!=null){
            requiresScene=false;
            if(doc.panelShaders)for(const n of state.visible)if(n.visible&&!n.culled&&readsBackdrop(n)){requiresScene=true;break}
            if(!backdrop||backdrop.aspect!==aspect)
                backdrop={aspect,texture:renderTexture(1024,1024/aspect)};
            resizeGame(backdrop,aspect,state.host?.scale()??1);
            drive(primary,backdrop.texture,first-1,true);
        }
        // The opaque texture is a render of virtual geometry with the
        // game camera. It never uses the Lens camera image. Keep the
        // sorting-layer capture independent because its contents differ.
        opaqueBit=0;
        if(aspect&&doc.captureOpaque&&primary?.components.Camera?.$enabled&&
            state.active(primary)&&!primary.projection.target&&screens.some(p=>p.base&&p.n===primary)){
            const enabled=primary.universal?
                !!state.cameras.extension('get_requiresColorTexture',primary,[]):!!doc.urp?.supportsCameraOpaqueTexture;
            if(enabled&&doc.panelShaders)for(const n of state.visible){
                if(!n.visible||n.culled||n.forceRenderingOff||state.toolkit?.views?.owner(n))continue;
                if(!readsOpaque(n))continue;
                if(!opaqueScene||opaqueScene.aspect!==aspect)
                    opaqueScene={aspect,texture:renderTexture(1024,1024/aspect)};
                resizeGame(opaqueScene,aspect,state.host?.scale()??1);
                opaqueBit=drive(primary,opaqueScene.texture,first-2,'opaque')?.maskBit||0;
                break;
            }
        }
        for(let i=filterCount;i<filterPool.length;i++)if(filterPool[i].out)disableFilter(filterPool[i]);
        for(let i=next;i<views.length;i++)if(views[i].used){
            if(views[i].prior?.crop)views[i].prior.crop.obj.enabled=false;
            if(views[i].crop)views[i].crop.obj.enabled=false;
            if(views[i].crop?.lut)views[i].crop.lut.c.enabled=false;
            hideMovies(views[i],0);
            if(views[i].sky)views[i].sky.obj.enabled=false;
            views[i].c.enabled=false;views[i].used=false;dirty=true;
        }
        if(state.levels&&!selected)state.levels.prepare(!board&&state.adapter.viewer?.(),views);
        if(dirty){cache.clear();maskVersion++}
        if(state.toolkit?.filters){
            if(!panelEffects)panelEffects=polyPanelEffects(M,stage,root,camera,child,xyz,rot,renderTexture,surface,white);
            isolated=panelEffects.update(state,n=>layer(n.layer,true,exclusions(n,{}),false));
        }
        controls(state);
    }
    function exclusions(n,elements){
        if(elements.cuts)elements.cuts.length=0;
        const output=(n.ui||n.element||n.raw?.panelProxy)&&runtime.toolkit?.views?.owner(n);
        if(!filters&&!n.onlyCamera&&!output)return n.levelMask||0;
        // Explicit URP command draws belong to the attachment that
        // received them, including copies. They bypass the culling mask.
        let bounds=null,mask=n.onlyCamera&&n.onlyCamera.id!==runtime.doc.camera?512:0;
        if(n.graphDraw&&(n.onlyCamera?.projection?.target||!n.onlyCamera?.components?.Camera?.$enabled||
            !runtime.features?.output(n.onlyCamera,{}).graphDraws?.has(n)))mask|=512;
        if(n.captured&&!n.captured.main||substitute&&!n.captured&&(!n.onlyCamera||n.submitted)&&runtime.targets.capturable(n))mask|=512;
        if(output)mask|=512;
        else mask|=n.levelMask||0;
        const renderer=n.visible&&!n.forceRenderingOff&&n.kind&&!n.ui&&runtime.hasRenderer(n);
        const hud=splitHUD&&!!(n.ui||n.element)&&runtime.cameras.isOverlay(n);
        for(let i=0;i<views.length;i++){
            const e=views[i],bit=e.maskBit??(1<<i);
            if(!e.used||mask&(bit))continue;
            if(output||e.info.panelSettings){
                if(output!==e.info.panelSettings)mask|=bit;
                continue;
            }
            if(splitHUD&&!!e.info.hud!==hud){mask|=bit;continue}
            if(n.graphDraw){
                if(!e.info.graphDraws?.has(n))mask|=bit;
                continue;
            }
            if(e.info.graphSubview){mask|=bit;continue}
            if(n.captured?n.captured!==e.info.captured:e.info.captured&&(!n.onlyCamera||n.submitted)&&runtime.targets.capturable(n)){
                mask|=bit;continue;
            }
            if(!(e.mask&(1<<n.layer)))continue;
            if(e.info.scene&&!n.onlyCamera&&!runtime.cameras.includesScene(e.info,n)){mask|=bit;continue}
            if(e.info.featureList&&!e.info.featureList.has(n)&&!n.onlyCamera){mask|=bit;continue}
            if((e.info.onlyDraws||n.onlyCamera)&&n.onlyCamera!==e.node){
                mask|=bit;continue;
            }
            if(!renderer)continue;
            const limit=e.info.layerCullDistances?.[n.layer];
            if(!e.planes&&!limit)continue;
            if(!bounds)bounds=runtime.rendererBounds(n);
            if(e.planes&&!runtime.cameras.geometry('TestPlanesAABB',[e.planes,bounds])){
                mask|=bit;continue;
            }
            if(limit>0){
                const delta=M.sub(bounds.center,e.pose.p);
                const d=e.info.layerCullSpherical?M.len(delta):M.dot(delta,e.depthAxis);
                if(d-M.len(bounds.extents)>limit){mask|=bit;continue}
            }
            // Cull broad bounds first. Only build a clipped copy when
            // the oblique plane actually crosses a static mesh.
            const p=e.info.customProjection;
            if(!e.planes||!p||(!p.m20&&!p.m21)||n.kind!=='MeshRenderer'||
                n.skin||n.morph||n.drawMesh||!n.parts?.length||typeof polyClipMesh!=='function')continue;
            const plane=e.planes[4],normal=plane.normal,h=bounds.extents;
            const extent=Math.abs(normal.x)*h.x+Math.abs(normal.y)*h.y+Math.abs(normal.z)*h.z;
            if(M.dot(normal,bounds.center)+plane.distance>=extent)continue;
            // Unpack mirrors z. Pull back the world plane using the full
            // local basis, including non-uniform parent transforms.
            const basis=axis=>M.dot(normal,runtime.project(n,axis,false,true));
            const section=[basis(M.v(1)),basis(M.v(0,1)),basis(M.v(0,0,-1)),M.dot(normal,runtime.world(n).p)+plane.distance];
            (elements.cuts||(elements.cuts=[])).push({layer:e.layer,planes:section});
            mask|=bit;
        }
        return mask;
    }
    function layer(index,behind,reject,draw){
        const key=index+(behind?32:0)+(reject<<6)+(draw?131072:0);
        if(cache.has(key))return cache.get(key);
        let set=board||(reject&512)||!draw&&!(mainMask&(1<<index))?null:main;
        for(let i=0;i<views.length;i++){
            const e=views[i];
            if(e.used&&!(reject&(e.maskBit))&&(!e.capture||e.capture==='opaque'||behind)&&(draw||(e.mask&(1<<index))))set=set?set.union(e.layer):e.layer;
        }
        if(!set)set=main.except(main);
        cache.set(key,set);return set;
    }
    // A Unity light illuminates the layers in its culling mask. Its
    // own GameObject layer can be hidden by a camera. Native LightSource
    // uses a separate LayerSet from its SceneObject and the panel's blit
    // cameras must never receive lights from the game.
    function lightLayers(mask){
        let set=!board&&(mainMask&mask)?main:null;
        for(const v of views){
            if(v.used&&(v.mask&mask))set=set?set.union(v.layer):v.layer;
        }
        return set||main.except(main);
    }
    // URP copies the camera after opaque queues and the skybox.
    // The alpha test queue is opaque. Material.renderQueue may change
    // while a renderer is alive, including on an individual submesh.
    function readsBackdrop(n){
        return (n.paint?.view||n.raw).readsBackdrop||n.line&&n.parts?.some(p=>!p.materialMissing&&!p.passDisabled&&p.view?.readsBackdrop);
    }
    function readsOpaque(n){
        return config.panelShaders?.[(n.paint?.view||n.raw)?.shader]?.opaque||
            n.line&&n.parts?.some(p=>!p.materialMissing&&!p.passDisabled&&config.panelShaders?.[p.view?.shader]?.opaque);
    }
    function opaqueMask(n,part){
        if(!opaqueBit)return 0;
        if(!part||n.ui||n.element||n.tilemap||n.label||n.fx||n.line||n.graphDraw||
            config.panelShaders?.[(n.paint?.view||n.raw)?.shader]?.opaque)return opaqueBit;
        const queue=part.material?.queue??part.queue;
        if(queue>=0)return queue<=2500?0:opaqueBit;
        return part.transparent||part.material?.transparent||part.overlay||n.kind==='SpriteRenderer'?opaqueBit:0;
    }
    function assign(n,e){
        if(n.light&&(e.maskVersion!==maskVersion||e.cullingMask!==n.light.mask)){
            e.cullingMask=n.light.mask;
            e.lightLayers=lightLayers(n.light.mask??-1);
        }
        const behind=!!(board&&config.captureLayer!=null&&!n.ui&&!n.fx?.clip?.flow&&!readsBackdrop(n)&&
            (n.lightLayer??n.sortLayer??0)<=config.captureLayer);
        const mask=exclusions(n,e);
        const reject=mask|opaqueMask(n,n.parts?.[0]);
        const split=!!opaqueBit&&e.visuals.length>1;
        const linked=isolated&&!!(n.ui||n.element||n.raw?.panelProxy);
        if(!linked&&!e.linked&&!split&&e.maskVersion===maskVersion&&e.layer===n.layer&&e.behind===behind&&e.reject===reject&&e.graphDraw===n.graphDraw)return;
        e.graphDraw=n.graphDraw;
        e.maskVersion=maskVersion;e.layer=n.layer;e.behind=behind;e.reject=reject;
        e.linked=linked;
        const base=layer(n.layer,behind,reject,n.graphDraw);
        const set=linked?panelEffects.route(n,base):base;
        e.obj.layer=set;
        // Submeshes, text and tile batches live on renderer-only children.
        for(let i=0;i<e.visuals.length;i++){
            const obj=e.visuals[i].visual.getSceneObject();
            if(i&&split&&obj!==e.obj){
                const part=layer(n.layer,behind,mask|opaqueMask(n,n.parts?.[i]),n.graphDraw);
                obj.layer=linked?panelEffects.route(n,part):part;
            }else obj.layer=set;
        }
        if(e.text)e.text.getSceneObject().layer=set;
        if(e.batches)for(const item of e.batches.values())item.visual.getSceneObject().layer=set;
    }
    // Extension input uses a lower-left origin. Reproject on every call so
    // a recentered stage and a moving head both use the current camera.
    function gameToScreen(x,y){
        if(!board||!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1)return null;
        const local=new vec3((x-.5)*board.width,(y-.5)*board.height,-board.distance);
        const world=stage.getTransform().getWorldTransform().multiplyPoint(local);
        if(camera.getTransform().getInvertedWorldTransform().multiplyPoint(world).z>=0)return null;
        const uv=camera.worldSpaceToScreenSpace(world);
        return uv&&Number.isFinite(uv.x+uv.y)&&uv.x>=0&&uv.x<=1&&uv.y>=0&&uv.y<=1?
            {x:uv.x,y:1-uv.y}:null;
    }
    function pointer(data){
        const slot=data.slot||0;
        const hit=board.mapped(data,pad);
        const button=hit&&pad?.buttonAt(hit.x,hit.y);
        if(images[slot])images[slot].obj.enabled=false;
        if(cursors[slot])cursors[slot].obj.enabled=false;
        if(!hit){
            return {slot,cancel:true,x:.5,y:.5,held:false,id:0};
        }
        const result={slot,mode:data.mode||0,x:hit.x,y:hit.y,held:hit.held,strength:hit.strength,id:0,screenDirect:!!hit.direct};
        const steering=pad?.movement&&slot===1;
        if(pad?.steering(slot)||(inputScreen?.visible===false||inputScreen?.lockState===1)&&!button&&!steering)return result;
        const asset=!steering&&!button&&inputScreen?.cursor;
        if(asset&&bindTexture){
            let icon=images[slot];
            if(!icon)icon=images[slot]=surface('Cursor',white,new vec4(1,1,1,1));
            if(icon.tex!==asset.id){
                icon.tex=asset.id;bindTexture(config,icon.tex,icon);
                icon.visual.setRenderOrder(100002);
            }
            icon.obj.enabled=true;
            const px=board.width/inputScreen.width,w=asset.sourceWidth||asset.width,h=asset.sourceHeight||asset.height;
            const hot=inputScreen.hotspot;
            icon.t.setLocalPosition(new vec3((hit.x-.5)*board.width+(w*.5-hot.x)*px,
                (hit.y-.5)*board.height+(hot.y-h*.5)*px,-board.distance+.3));
            icon.t.setLocalScale(new vec3(w*px,h*px,1));
            icon.pass.baseColor=hit.held?new vec4(1,.72,.29,1):new vec4(1,1,1,1);
            return result;
        }
        let cursor=cursors[slot];
        if(!cursor)cursor=cursors[slot]=surface('Pointer',null,new vec4(.4,1,.8,1),true);
        cursor.obj.enabled=true;
        cursor.visual.setRenderOrder(100012);
        const size=hit.direct?(hit.held?.78:1.06+hit.strength*.5):(hit.held?1.05:1.5)*Math.min(1,board.distance/112);
        cursor.pass.baseColor=hit.held?new vec4(1,.65,.12,1):hit.direct?new vec4(.96,1,.26,1):steering?new vec4(.42,.82,1,1):new vec4(.3,1,.8,1);
        cursor.t.setLocalPosition(new vec3((hit.x-.5)*board.width,(hit.y-.5)*board.height,-board.distance+.3));
        cursor.t.setLocalScale(new vec3(size,size,1));
        return result;
    }
    function release(id){
        const old=targets[id];
        if(!old)return;
        for(const entry of views){
            if(entry.texture===old){entry.c.enabled=false;entry.texture=null;entry.c.renderTarget=null}
            if(entry.crop?.out===old){
                entry.crop.obj.enabled=false;entry.crop.out=null;entry.crop.c.renderTarget=null;
            }
        }
        for(const f of filterPool)if(f.out===old)disableFilter(f);
        for(const f of moviePool)if(f.out===old)disableMovie(f);
        delete targets[id];
    }
    // Per-view plane cuts, camera filters and renderer-list overrides
    // may make members of the same instance set visible in different views.
    function spriteRuns(){
        return !substitute&&!views.some(e=>e.used&&(e.planes||e.info.layerCullDistances||
            e.info.scene||e.info.featureList||e.info.captured||e.info.graphDraws));
    }
    return {update,assign,spriteRuns,pointer,gameToScreen,target,release,cube,releaseCube,debugLayer:()=>board&&views[0]?.used?views[0].layer:main,map:ray=>board?.map(ray),output:()=>board?panel.texture:null,active:()=>!!board,backdrop:()=>board&&backdrop?.texture,
        opaque:n=>opaqueBit&&!runtime.toolkit?.views?.owner(n)?opaqueScene.texture:null};
}
