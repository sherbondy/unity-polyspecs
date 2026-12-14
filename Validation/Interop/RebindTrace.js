// Run the installed Input System sample and four 2D Tech Demos scripts.
// Collect results from the C# objects. The trace never changes an action
// directly or injects action callbacks.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let step=0,age=0,initial,done=false;
    const check=(ok,message)=>{if(!ok)throw Error('Rebind step '+step+': '+message)};
    function pinch(submit,slot,held){
        const joints=new Array(182).fill(0);
        const x=slot===1?-.1:.1;
        for(const i of [0,5,10]){
            joints[7*i]=x+(i===5&&!held ? .03 : 0);
            joints[7*i+1]=i ? .09 : 0;
            joints[7*i+2]=.46;
            joints[7*i+6]=1;
        }
        submit({slot,mode:1,held,strength:+held,x:.5,y:.5,joints,mask:1057,
            point:[x,.09,.46],rotation:[0,0,0,1],ray:[0,0,-3,0,0,1]});
    }
    return function(s,submit){
        if(done)return;
        const d=s.find('Probe').scripts.find(x=>x.$type.endsWith('ActionDriver'));
        const io=s.actions;
        const current=d.label.$node.label.text;
        const jump=d.jump;
        const set=(cmd,keys=[])=>{io.setKeys(keys);d.command=cmd};
        const count=(presses,releases)=>check(d.presses===presses&&d.releases===releases,
            'received '+d.presses+' presses and '+d.releases+' releases');
        const palette=s.find('Palette').scripts.find(x=>x.$type.endsWith('TilePaletteSwap'));
        const cube=s.find('Cube'),actor=s.find('Walker'),slider=s.find('Slider');
        if(++age>120)throw Error('Timed out at step '+step+' with label '+current);
        switch(step){
            case 0:
                io.setGamepad({});io.setMouse({});io.setKeys([]);
                if(!jump)return;
                check(d.checks===8&&current==='Space','project-wide asset and binding identity '+d.checks);
                initial=[cube.p.x,actor.p.x,slider.p.x];
                io.setKeys(['d']);break;
            case 1:
                if(actor.p.x<=initial[1]||slider.p.x<=initial[2]||s.find('Compass').s.x<.2)return;
                check(cube.p.x>initial[0],'ProjectWideActionsExample');
                io.setKeys(['2']);break;
            case 2:
                check(palette.m_ActiveTilePaletteIdx===1,'TilePaletteSwap');
                io.setKeys(['space']);break;
            case 3:count(1,0);io.setKeys([]);break;
            case 4:count(1,1);set(1);break;
            case 5:
                check(!jump.enabled&&current==='<Waiting...>','waiting label');
                io.setKeys(['q']);break;
            case 6:
                count(1,1);check(d.keyCount===0,'candidate leaked through the keyboard indexer');
                if(!jump.enabled)return;
                check(current==='Q'&&jump.bindings[0].path==='<Keyboard>/q','candidate text or path');break;
            case 7:count(1,1);io.setKeys([]);break;
            case 8:io.setKeys(['q']);break;
            case 9:count(2,1);io.setKeys([]);break;
            case 10:count(2,2);io.setKeys(['q']);break;
            case 11:count(3,2);io.setKeys([]);break;
            case 12:
                count(3,3);check(d.keyCount===2,'keyboard edges');
                io.setKeys(['space']);break;
            case 13:count(3,3);set(2);break;
            case 14:{
                const binding=JSON.parse(d.saved).bindings[0];
                check(current==='Space'&&binding.action==='Player/Jump'&&binding.path==='<Keyboard>/q'&&
                    binding.id===jump.bindings[0].id,'save and reset');
                set(3);break;
            }
            case 15:check(current==='Q','reload');set(1);break;
            case 16:set(7);break;
            case 17:check(current==='Q'&&jump.enabled,'cancel');set(5);break;
            case 18:check(current===''&&jump.enabled,'empty override');io.setKeys(['space']);break;
            case 19:count(3,3);set(4);break;
            case 20:check(current==='Space','original binding');set(1);break;
            case 21:io.setGamepad({buttonNorth:true});break;
            case 22:
                count(3,3);
                if(!jump.enabled)return;
                check(current==='Y','gamepad label '+current);
                io.setGamepad({});break;
            case 23:io.setGamepad({buttonNorth:true});break;
            case 24:count(4,3);io.setGamepad({});break;
            case 25:
                count(4,4);io.setGamepad(null);io.setMouse(null);io.setKeys(null);
                pinch(submit,2,false);d.command=1;break;
            case 26:pinch(submit,2,true);break;
            case 27:
                count(4,4);
                if(!jump.enabled){pinch(submit,2,true);return}
                check(jump.bindings[0].path==='<HandInteraction>{RightHand}/pinchTouched','hand side');
                pinch(submit,2,false);break;
            case 28:pinch(submit,1,true);break;
            case 29:count(4,4);pinch(submit,1,false);pinch(submit,2,true);break;
            case 30:count(5,4);pinch(submit,2,false);break;
            case 31:count(5,5);submit({slot:1,cancel:true});submit({slot:2,cancel:true});d.command=4;break;
            case 32:
                if(s.time.frameCount<63)return;
                check(current==='Space'&&d.changes>=8,'final reset or notifications');
                io.setMouse(null);io.setGamepad(null);io.setKeys(null);
                print('[PolySpecs] Project actions and rebind | 6 components | 5 presses | 5 releases | right pinch PASS');
                done=true;break;
        }
        step++;age=0;
    };
})();
