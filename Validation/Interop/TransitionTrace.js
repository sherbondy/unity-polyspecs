// Send measured index motion through the same XR routing as a tracked
// hand. Each visual is inspected after six ticks to let the animator run.
function polyExtension(){}
function transitionTrial(){
    const states=['Idle','Over','Contact','Blocked','Focus'];
    const sequence=[0,1,2,4,3,0,1,2,4,0];
    let frame=0,checks=0,done=false;
    return function(s,submit,entries){
        if(done)return;
        const step=Math.floor(frame/6),phase=step%10,animated=step<10;
        const target=s.find(animated?'Animator':'Swatches'),button=target.control;
        const p=s.world(target).p;
        if(frame%6===0){
            if(phase===4||phase===5)s.call('UI.Selectable','set_interactable',button,[phase===5]);
            if(phase===5||phase===9){
                const system=s.ui.navigation.call('EventSystems.EventSystem','get_current',null,[]);
                s.call('EventSystems.EventSystem','SetSelectedGameObject',system,[null]);
            }
            if(phase===0||phase===4||phase===5||phase===9){submit({slot:1,cancel:true});submit({slot:2,cancel:true})}
        }
        if(phase>0&&phase<4||phase>5&&phase<9){
            const direct=phase>=6,slot=direct?2:1,held=phase===2;
            const x=p.x,y=p.y,z=direct?p.z-(phase===7?.001:.068):p.z-.5;
            const joints=Array(182).fill(0);
            joints[70]=x;joints[71]=y;joints[72]=z;joints[76]=1;
            submit({slot,held,mode:1,x:.5,y:.5,strength:+held,id:0,point:[x,y,z],
                rotation:[0,0,0,1],joints,mask:1024,ray:[x,y,p.z-1,0,0,1]});
        }
        if(frame%6===5){
            const want=sequence[phase],u=target.ui;
            const sprite=s.visual.sprites[u.overrideSprite??u.sprite];
            const expected=states[want];
            if(button.colorState!==want||sprite?.name!==expected||animated&&Math.abs(u.fill-.2*(want+1))>.0001)
                throw Error('Transition '+step+' expected '+expected+' got '+button.colorState+' '+sprite?.name+' fill '+u.fill);
            if(phase===7&&!s.ui.slots[2].poke)throw Error('Missing poke');
            if(phase===2&&s.ui.slots[1].direct)throw Error('Expected indirect selection');
            if(entries){
                const visual=entries[target.id].visuals[0].visual;
                if(!visual.enabled||!visual.mesh)throw Error('No control visual '+step);
                const uv=visual.mesh.getVertexDataForAttribute('texture0');
                for(let i=0;i<uv.length;i+=2)if(uv[i]<want*.2-.001||uv[i]>(want+1)*.2+.001)
                    throw Error('Atlas UVs '+step+' '+uv[i]);
            }
            checks++;
        }
        frame++;
        if(checks===20){done=true;print('[PolySpecs] Animator and sprite swaps across 20 ray and poke states PASS')}
    };
}
polyExtension.beforeTick=transitionTrial();
