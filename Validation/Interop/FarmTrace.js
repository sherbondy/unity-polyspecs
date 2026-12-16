// Hand replay for a private, unchanged Happy Harvest project. It drives only
// normal input. Animation, level transitions and loading are game code.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let ground,baseline,saved,down=false,lastStep=-1,lastAxis=0;
    let step=0,next=0,house=false,entered=-1,initial=0,moved=false,steering=-1,released=-1;
    const M=polyMath();
    return (s,submit)=>{
        if(step===99)return;
        const time=s.time.unscaledTime;
        if(time>62)throw Error("FAIL farm transition at "+s.doc.name+" step "+step);
        if(time<next)return;
        const cam=s.map[s.doc.camera];
        if(!cam||!cam.projection)return;
        const camera=s.component(cam,'Camera');
        function aim(x,y,held=false,slot=2){
            let ray;
            if(s.doc.display){
                const panel=polyScreenMapping(s.doc.aspect);
                ray=[0,0,0,(x-.5)*panel.width,(y-.5)*panel.height,panel.distance];
            }else{
                const r=s.call('Camera','ViewportPointToRay',camera,[M.v(x,y,0)]);
                ray=M.ar(r.origin).concat(M.ar(r.direction));
            }
            submit({slot,mode:0,x,y,held,ray});
        }
        function move(x,y){
            if(!s.panel?.movement)throw Error('FAIL inactive steering input');
            // Keep an open right hand deliberately off-center throughout.
            aim(.92,.89);
            const impact=s.panel.stick;
            if(!x&&!y){aim(.22,.38,false,1);return}
            if(!impact){aim(.22,.38,true,1);return}
            const board=polyScreenMapping(s.doc.aspect);
            aim(.5+(impact.x+impact.r*x*1.1)/board.width,.5+(impact.y+impact.r*y*1.1)/board.height,true,1);
        }
        if(step<3){
            if(time<.6)return;
            const button=s.nodes.find(n=>s.active(n)&&n.name==='StartButton'&&n.control);
            if(!button)return;
            const v=s.call('Camera','WorldToViewportPoint',camera,[s.world(button).p]);
            aim(v.x,v.y,step===1);step++;next=time+.15;return;
        }
        if(s.doc.name!=='House_Interior'&&s.doc.name!=='Farm_Outdoor')return;
        const player=s.nodes.find(n=>s.active(n)&&n.scripts.some(c=>c.$type.endsWith('.PlayerController')));
        if(!player)return;
        const p=s.world(player).p;
        if(s.doc.name==='House_Interior'){
            if(!house){
                house=true;next=time+1.5;initial=p.y;
                print('[PolySpecs] House entered with '+s.light2D.entries.size+' lights');
                return;
            }
            if(p.y<initial-.5)moved=true;
            if(s.panel?.movement)move(0,p.y> -4.98?-1:0);
            else submit({slot:1,cancel:true});
        }else if(step<8){
            if(entered<0){entered=time;initial=p.x}
            // A cold scene load can consume the entire timed drag. Wait
            // for the game's action map and start the hold on a real input
            // frame. Both movement and release must still be observed.
            if(!s.panel?.movement){submit({slot:1,cancel:true});return}
            if(time-entered<1.6){move(0,0);return}
            if(steering<0)steering=time;
            if(released<0&&(time-steering<.5||p.x<initial+.05)){
                if(time-steering>4)throw Error('FAIL no steering response');
                move(1,0);return;
            }
            move(0,0);
            if(released<0)released=time;
            if(time-released<.9||s.time.frameCount<65)return;
            if(!house||!moved||s.light2D.entries.size<300||s.nodes.length<1500||p.x<initial+.05)
                throw Error("FAIL farm movement "+p.x+" start "+initial+" lights "+s.light2D.entries.size);
            if(!cam.cameraRig?.brain?.active)throw Error("FAIL farm camera");
            if(s.panel.axis.x||s.panel.axis.y)throw Error("FAIL steering latched");
            step=8;submit({slot:1,cancel:true});submit({slot:2,cancel:true});
            print('[PolySpecs] Menu, house, doorway, farm walk, '+s.light2D.entries.size+' lights, camera follow PASS');
        }else{
            const pc=player.scripts.find(c=>c.$type.endsWith('.PlayerController'));
            const inv=pc.m_Inventory,pack=inv.Entries,index=inv['<EquippedItemIdx>k__BackingField'];
            const tile=M.v(7,-15,0);
            if(!ground||ground.$node.dead)ground=s.nodes.find(n=>s.active(n)&&n.scripts.some(c=>c.$type.endsWith('.TerrainManager')))
                ?.scripts.find(c=>c.$type.endsWith('.TerrainManager'));
            if(!s.panel?.movement||!ground)return;
            function check(value,why){if(!value)throw Error('FAIL '+why+' at step '+step+' t='+time)}
            function walk(axis,target){
                const d=target-p[axis];
                // This game binds WASD as digital keys. A single rendered
                // frame can move more than the width of the waypoint.
                // Stop at the nearest reachable step, within one cell.
                const stride=lastStep===step?Math.abs(p[axis]-lastAxis):0;
                lastAxis=p[axis];lastStep=step;
                if(Math.abs(d)>Math.max(.305,Math.min(.98,stride*.55))){move(axis==='x'?Math.sign(d):0,axis==='y'?Math.sign(d):0);return}
                move(0,0);next=time+.16;step++;
            }
            function point(held){
                const center=s.call('Grid','GetCellCenterWorld',ground.Grid,[tile]);
                const v=s.call('Camera','WorldToViewportPoint',camera,[center]);
                aim(v.x,v.y,held);
            }
            function press(key){
                const b=s.panel.buttons.find(k=>k.key===key);
                check(b,'missing button '+key);
                const panel=polyScreenMapping(s.doc.aspect);
                aim(.5+b.x/panel.width,b.y/panel.height,!down);
                down=!down;next=time+.085;
                if(!down)step++;
            }
            function use(selected){
                check(index===selected,'wrong item '+index);
                if(!down){
                    point(false);
                    if(!pc.m_HasTarget||pc.m_CurrentTarget.x!==tile.x||pc.m_CurrentTarget.y!==tile.y)return;
                }
                point(!down);
                down=!down;next=time+(down?.08:.83);
                if(!down)step++;
            }
            switch(step){
                // Route around the field fence. Check positions and inventory,
                // never invoke a gameplay method or write to a game field.
                case 8:walk('y',-8);break;
                case 9:walk('x',5.5);break;
                case 10:walk('y',-14.5);break;
                case 11:walk('x',7.5);break;
                case 12:
                    if(!baseline)baseline=[ground.m_GroundData.map.size,ground.m_CropData.map.size,pack[3].StackSize];
                    use(0);break;
                case 13:check(ground.m_GroundData.map.size===baseline[0]+1,'till');press('e');break;
                case 14:case 15:press('e');break;
                case 16:use(3);break;
                case 17:
                    check(ground.m_CropData.map.size===baseline[1]+1&&pack[3].StackSize===baseline[2]-1,'plant');
                    press('q');break;
                case 18:press('q');break;
                case 19:use(1);break;
                case 20:
                    check(ground.WaterTilemap.cells.size>0,'water');
                    if(!down)print('[PolySpecs] Fence, till, seed and water PASS');
                    press('e');break;
                case 21:use(2);break;
                case 22:
                    check(pack[6].Item&&pack[6].StackSize>0,'harvest');
                    submit({slot:1,cancel:true});submit({slot:2,cancel:true});
                    if(!polyExtension.testStore)print('[PolySpecs] Callback exceptions '+s.exceptionCount);
                    print('[PolySpecs] Harvested '+pack[6].StackSize+' items through dual-hand input PASS');
                    step=polyExtension.testStore?23:99;
                    break;
                // Only the offline runner opts in. Never touch an existing save.
                case 23:
                    if(!down){
                        check(!s.adapter.store.has('PolySpecs.File/save.sav'),'existing save');
                        saved={x:p.x,y:p.y,items:pack.map(e=>e.StackSize).join('/')};
                    }
                    press('f5');break;
                case 24:
                    check(s.adapter.store.has('PolySpecs.File/save.sav'),'write save');
                    walk('y',-12.5);break;
                case 25:if(!down)check(Math.abs(saved.y-p.y)>1,'move after save');press('f9');if(!down)next=time+1.9;break;
                case 26:
                    check(Math.hypot(p.x-saved.x,p.y-saved.y)<.001&&saved.items===pack.map(e=>e.StackSize).join('/'),'restore');
                    print('[PolySpecs] Callback exceptions '+s.exceptionCount);
                    print('[PolySpecs] Reload and inventory PASS');step=99;break;
            }
        }
    };
})();
