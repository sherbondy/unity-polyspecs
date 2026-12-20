// Unity's original Split Screen Multiplayer example. Dismiss the actual
// help panel through the game's screen, then inject two GamepadState streams.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const sys='InputSystem.InputSystem',kind='InputSystem.PlayerInput',values=[];
    let s,send,frame=0,checks=0,left,right,mouse,help,manager,board,done=false;
    function verify(ok,name){
        if(!ok)throw Error('Crew '+frame+' '+name);
        checks++;
    }
    function player(p,name,...args){return s.call(kind,name,p,args)}
    function system(name,...args){return s.call(sys,name,null,args)}
    function pad(){return s.call(sys,'AddDevice',null,[null],'InputSystem.Gamepad')}
    function move(device,x=0,y=0,trigger=0){
        const state=s.call('InputSystem.LowLevel.GamepadState','.ctor',null,[]);
        state.leftStick.x=x;state.leftStick.y=y;state.rightTrigger=trigger;
        system('QueueStateEvent',device,state);system('Update');
    }
    function join(device){move(device,0,0,1);move(device)}
    function aim(b,t){
        const n=s.map[s.doc.camera],cart=s.world(b.node).p;
        const uv=s.call('Camera','WorldToViewportPoint',n.components.Camera,[cart]);
        const [x,y,w,h]=n.projection.rect||[0,0,1,1];
        const held=t===2||t===3;
        send({slot:2,held,strength:+held,ray:[0,0,0,(x+uv.x*w-.5)*board.width,(y+uv.y*h-.5)*board.height,board.distance]});
    }
    function read(...pads){
        const list=player(null,'get_all'),managerType='InputSystem.PlayerInputManager';
        verify(manager&&s.call(managerType,'get_instance',null,[])===manager,'manager');
        verify(s.call(managerType,'get_playerCount',manager,[])===pads.length&&list.length===pads.length,'count');
        verify(manager.splitScreen&&manager.joiningEnabled,'split screen');
        values.push(list.length);
        const cameras=new Set(),actions=new Set();
        for(const device of pads){
            const p=player(null,'FindFirstPairedToDevice',device);
            const devices=p&&player(p,'get_devices');
            const pointer=device===mouse;
            verify(devices?.length===(pointer?2:1)&&devices.includes(device)&&
                (!pointer||devices.some(d=>d.$type==='InputSystem.Keyboard')),'pairing');
            verify(p.currentControlScheme===(pointer?'Keyboard&Mouse':'Gamepad')&&p.current?.name==='CM Default','map');
            verify(!actions.has(p.asset),'action assets');actions.add(p.asset);
            verify(p.camera&&!cameras.has(p.camera),'camera');cameras.add(p.camera);
            const brain=p.camera.$node.scripts.find(t=>t.$type==='Unity.Cinemachine.CinemachineBrain');
            const live=brain?.m_BlendManager?.m_CurrentLiveCameras?.CamB;
            verify(live&&live.OutputChannel===brain.ChannelMask,'channels');
            verify(live.$node.parent===p.camera.$node.parent&&live.$node.name==='FreeLook Camera','active virtual camera');
            const stick=p.current.actions.find(a=>a.name==='Move').value;
            const r=s.call('Camera','get_rect',p.camera,[]);
            values.push(p.playerIndex,p.splitScreenIndex,r.x,r.y,r.width,r.height,
                brain.ChannelMask,live.OutputChannel,stick?.x??0,stick?.y??0);
        }
    }
    return function(state,submit){
        if(done)return;
        frame++;s=state;send=submit;
        if(frame===5){
            help=s.find('HelpUI').scripts[0];
            left=pad();right=pad();
            board=polyScreenMapping(s.doc.aspect,s.doc.screenDistance,s.doc.screenWidth,s.doc.screenPoke);
            verify(s.doc.display,'game panel');
            verify(help.m_HelpBox?.node?.visible,'help document');
            verify(help.m_CloseButton?.node?.visible&&s.world(help.m_CloseButton.node).s.x>0,'visible close button');
        }
        if(frame>=6&&frame<=10)aim(help.m_CloseButton,frame-6);
        if(frame===14){
            manager=s.call('InputSystem.PlayerInputManager','get_instance',null,[]);
            verify(manager&&!help.m_HelpBox.node.visible,'dismissed');
            read();join(left);
        }
        if(frame===21){read(left);join(left)}
        if(frame===24){verify(player(null,'get_all').length===1,'already joined');join(right)}
        if(frame===31){read(left,right);move(left,1);move(right,0,-1)}
        if(frame===32){read(left,right);move(left);move(right)}
        // The help control lies over player two. Its canvas spans both views.
        if(frame>=37&&frame<=41)aim(help.m_HelpButton,frame-37);
        if(frame===44&&!help.m_HelpBox.node.visible)throw Error('HUD over second camera');
        if(frame>=45&&frame<=49)aim(help.m_CloseButton,frame-45);
        if(frame===53){
            if(help.m_HelpBox.node.visible)throw Error('HUD close over split display');
            mouse=s.call('InputSystem.Mouse','get_current',null,[]);
            read(left,right,mouse);
            const p=player(null,'FindFirstPairedToDevice',left);
            s.call('Object','Destroy',null,[s.map[p.$node.parent].components.GameObject]);
        }
        if(frame===61){
            read(right,mouse);
            verify(!player(null,'FindFirstPairedToDevice',left),'left is unpaired');
            if(checks!==84||values.length!==106||values.some(v=>!Number.isFinite(v)))throw Error('Crew evidence');
            s.apiUsage.emit(value=>print('[PolySpecs] '+value));
            print('[PolySpecs] Crew data '+JSON.stringify(values));
            print('[PolySpecs] Crew | '+checks+' checks, '+values.length+' measurements, two controllers, a mouse and keyboard, split HUD PASS');
            done=true;
        }
    };
})();
