// Optional simulator-only extension. No game data is changed here. The
// input runs through the board, virtual camera and Unity Input System.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let phase=0,at=0,from,to,moves,high=0,heldFrames=0,refracted=0;
    const math=polyMath();
    let previous=-1,lastProgress=0,ready=0,finished=0,changed=false;
    function check(value,message){
        if(!value)throw Error("FAIL level probe "+message);
    }
    return function(s,submit,entries){
        const timing=entries&&s.doc.host?.intervals;
        const mark=action=>print('[PolySpecs] Board timing | '+action+' '+s.time.frameCount);
        if(phase===8){
            // The interval recorder flushes at least once per 24 updates.
            // Wait for the block containing the final action. The analyzer
            // excludes the drain from both the route and the playable window.
            if(timing&&s.time.frameCount-finished>=24){
                mark('drained');
                print('[PolySpecs] Board timing complete PASS');
                phase++;
            }
            return;
        }
        if(phase>8)return;
        const t=s.time.unscaledTime;
        if(entries&&(phase!==previous||t-lastProgress>=5)){
            print('[PolySpecs] Board step '+phase+' frame '+s.time.frameCount+' ms '+Math.round(t*1000));
            previous=phase;lastProgress=t;
        }
        high=Math.max(high,s.lastWork||0);
        check(t<36,'timed out at phase '+phase);
        if(entries&&phase>=5)for(const n of s.visible){
            if(!n.visible||!n.fx?.graph||!n.fx.items.length)continue;
            const batch=entries[n.id]?.batches?.get(n.fx.clip.texture);
            if(!batch?.visible||!batch.visual.enabled||!batch.visual.mesh)continue;
            if(n.name.startsWith('VFX_CellHold'))heldFrames++;
            if(n.fx.clip.flow&&batch.variant==='refraction'&&batch.back&&batch.field&&
               batch.mat.mainPass.backTex&&batch.mat.mainPass.fieldTex)refracted++;
        }
        // The move counter and input flag can recover while gems are still
        // falling. Observe the entire cascade, including frames within the
        // minimum delay. The first idle Update recomputes legal moves and
        // clears m_BoardChanged before restarting the idle hint timer.
        if(phase===6||phase===7){
            const active=scriptOf('Board');
            if(active?.m_BoardChanged)changed=true;
            if(phase===7&&(!changed||!active||active.m_BoardChanged||!(active.m_SinceLastHint>0)))return;
        }
        if(t<at)return;
        const board=polyScreenMapping(s.doc.aspect);
        function ray(position,held=false){
            const viewport=s.call('Camera','WorldToViewportPoint',s.component(s.map[s.doc.camera],'Camera'),[position]);
            check(viewport.x>=0&&viewport.y>=0&&viewport.x<=1&&viewport.y<=1,'offscreen input');
            submit({slot:2,mode:0,held,ray:[0,0,0,board.width*(viewport.x-.5),board.height*(viewport.y-.5),board.distance]});
        }
        function scriptOf(name){
            for(const n of s.nodes)if(s.active(n))for(const item of n.scripts)
                if(item.$type===name||item.$type.endsWith('.'+name))return item;
        }
        if(phase<3){
            if(t<1.4)return;
            const entry=s.nodes.find(n=>n.name==='LevelEntry'&&n.control&&s.active(n));
            if(!entry)return;
            if(timing&&phase===1)mark('select');
            ray(s.world(entry).p,phase===1);
            phase++;at=t+.09;
            return;
        }
        const b=scriptOf('Board'),level=scriptOf('LevelData');
        if(!b||!level)return;
        if(phase===3){
            if(!b.m_InputEnabled||!b.m_PossibleSwaps.length||!b.m_BoardWasInit)return;
            if(timing&&!ready){ready=s.time.frameCount;mark('ready')}
            if(b.m_SinceLastHint<1.6)return;
            const move=b.m_PossibleSwaps[b.m_PickedSwap];
            const world=cell=>s.call('Grid','GetCellCenterWorld',b.m_Grid,[cell]);
            from=world(move.StartPosition);
            to=world(math.add(move.StartPosition,move.Direction));
            moves=level['<RemainingMove>k__BackingField'];
            check(b.CellContent.map.size>30&&moves>0,'board startup');
            ray(from);
        }else if(phase===4){
            if(timing)mark('press');
            ray(from,true);
        }else if(phase===5){
            if(timing)mark('swipe');
            ray(to,true);
        }
        else if(phase===6)ray(to,false);
        else{
            if(level['<RemainingMove>k__BackingField']===moves||b.m_SwapStage||!b.m_InputEnabled||s.time.frameCount<62)return;
            check(level['<RemainingMove>k__BackingField']===moves-1,'move count');
            check(b.m_PossibleSwaps.length&&b.m_PickedSwap>=0&&b.m_PickedSwap<b.m_PossibleSwaps.length,'next legal move');
            if(entries){
                check(heldFrames>0,'no visible hold effect');
                check(refracted>0,'no visible refraction batch');
                print('[PolySpecs] Board idle with '+b.m_PossibleSwaps.length+' legal moves PASS');
                print('[PolySpecs] Hold '+heldFrames+' and refraction '+refracted+' effect frames PASS');
            }
            if(timing){finished=s.time.frameCount;mark('settled')}
            submit({slot:2,cancel:true});
            print('[PolySpecs] Level select, '+b.CellContent.map.size+' cells, ray swipe, move spent, peak '+high+' blocks PASS');
        }
        phase++;at=t+(phase===7?2.6:phase===5?1.2:.13);
    };
})();
