// The only stimulus is a pair of pointers on the game panel. Capture
// transforms after the engine and Lens visual hierarchy have both run.
// Use the joint scene objects referenced by the actual Skin component.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const step={frameDelta:1/30},end=144;
    let frame=0,last,board,active,anim,hand,weapon,model,lastButton;
    let buffer,at=0,badge,playerNumber,deviceName,skin;
    function word(value){
        if(!Number.isFinite(value))throw Error('Warriors non-finite value '+at);
        buffer.setFloat32(at,value,true);at+=4;
    }
    function integer(value){
        if(!Number.isInteger(value)||value>2147483647||value< -2147483648)throw Error('Warriors invalid integer '+at);
        buffer.setInt32(at,value,true);at+=4;
    }
    function label(text,capacity){
        if(typeof text!=='string'||text.length>capacity)throw Error('Invalid player label');
        integer(text.length);
        for(let i=0;i<capacity;i++)integer(i<text.length?text.charCodeAt(i):0);
    }
    function color(c){word(c.r);word(c.g);word(c.b);word(c.a)}
    function pose(s,n){
        const {p,q}=s.unityWorld(n,false);
        word(p.x);word(p.y);word(p.z);word(q.x);word(q.y);word(q.z);word(q.w);
    }
    function joints(s,entries){
        const render=entries[model.id];
        if(!render?.skin||!render.visuals.some(x=>x.visual.enabled))throw Error('Warriors inactive character at '+frame);
        let top=model;
        while(top.parent)top=s.map[top.parent];
        const root=entries[top.id].obj.getParent().getTransform().getInvertedWorldTransform();
        const bones=model.skin.bones;
        integer(bones.length);
        for(const id of bones){
            const bone=entries[id];
            if(!bone?.obj?.enabled)throw Error('Warriors missing bone '+id);
            const m=root.mult(bone.t.getWorldTransform());
            // Undo the Lens Z reflection on both sides of each affine
            // transform. Taking the stage out also removes panel scale.
            word(m.column0.x);word(m.column0.y);word(-m.column0.z);
            word(m.column1.x);word(m.column1.y);word(-m.column1.z);
            word(-m.column2.x);word(-m.column2.y);word(m.column2.z);
            word(m.column3.x);word(m.column3.y);word(-m.column3.z);
        }
    }
    function measure(s,entries,micros){
        const call=name=>s.call('Animator',name,anim,[0]);
        const state=call('GetCurrentAnimatorStateInfo'),target=call('GetNextAnimatorStateInfo');
        integer(frame);integer(micros);
        integer(state.shortNameHash);integer(target?.shortNameHash||0);
        word(state.normalizedTime);word(anim.parameters.Movement);word(s.time.timeScale);
        const controls=active.player.current?.name;
        integer(controls==='Player Controls'?1:controls==='Menu Controls'?2:0);
        label(playerNumber.m_text,4);label(deviceName.m_text,24);
        color(badge.parts[0].color);
        const material=s.call('Renderer','get_sharedMaterial',skin,[]);
        color(s.call('Material','GetColor',material,['_Clothing_Tint']));
        pose(s,active);pose(s,model);pose(s,hand);pose(s,weapon);
        if(frame===1||frame%6===0)joints(s,entries);
    }
    function input(s,send){
        function pointer(slot,x,y,held){
            send({slot,held,strength:+held,ray:[0,0,0,x,y,board.distance]});
        }
        const moving=frame>=8&&frame<=28;
        pointer(1,(-.32+(moving&&frame>8?.12:0))*board.width,-.27*board.height,moving);
        const key=frame===30?'e':frame===90||frame===120?'p':null;
        if(key||lastButton){
            const b=s.panel.buttons.find(v=>v.key===(key||lastButton));
            if(!b)throw Error('Warriors missing control '+(key||lastButton));
            pointer(2,b.x,b.y-board.height*.5,!!key);
        }
        lastButton=key;
    }
    return function(s,send,entries){
        if(frame>end)return step;
        const now=Number(getRealTimeNanos());
        if(!frame){
            board=polyScreenMapping(s.doc.aspect,s.doc.screenDistance,s.doc.screenWidth);
            active=s.nodes.find(n=>n.player&&!n.prefab);
            anim=s.nodes.find(n=>n.animator&&n.name==='Character_Warrior'&&!n.prefab)?.animator;
            hand=s.find('RightHand',anim.$node);
            weapon=s.find('RightHand/Warrior_Weapon',anim.$node);
            model=s.nodes.find(n=>n.skin?.optimized&&!n.prefab);
            const panel=s.find('Anchor_Canvas/UI_Canvas_World_PlayerDisplay',active);
            badge=s.find('Icon_Index_Circle',panel);
            playerNumber=s.find('Text_PlayerID',badge).scripts[0];
            deviceName=s.find('Text_DeviceName',panel).scripts[0];
            skin=s.component(model,'SkinnedMeshRenderer');
            buffer=new DataView(new ArrayBuffer((74*end+25*(1+12*model.skin.bones.length))*4));
        }else measure(s,entries,Math.round((now-last)/1000));
        last=now;
        if(++frame<=end)input(s,send);
        else{
            if(at!==buffer.byteLength)throw Error('Warriors incomplete capture');
            const data=new Uint8Array(buffer.buffer);
            for(let i=0;i<data.length;i+=384)
                print('[PolySpecs] Warriors data '+i+' '+Base64.encode(data.slice(i,i+384)));
            s.apiUsage.emit(value=>print('[PolySpecs] '+value));
            print('[PolySpecs] Warriors | 144 updates, 25 poses captured');
            buffer=null;
        }
        return step;
    };
})();
