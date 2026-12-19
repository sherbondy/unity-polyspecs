// Use the controls and the action asset already mounted by the original scene.
// Deliver input at the same snapshot boundary as the Lens keyboard and pad.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,recordCount=0;
    const label=field=>field?.$node.label?.text??(field?field.$node.ui?.legacy?.text||'':'');
    function point(c,held,name='TriggerRebindButton'){
        const button=name?s.nodes.find(n=>n.parent===c.$node.id&&n.name===name)?.control:c;
        if(!button?.events?.onClick||!button.$node.on||!button.interactable)
            throw Error('Unavailable button '+name);
        const uv=s.call('Camera','WorldToViewportPoint',game.gameCamera,[s.world(button.$node).p]);
        if(!(uv.x>0&&uv.x<1&&uv.y>0&&uv.y<1&&uv.z>0))throw Error('Outside viewport '+button.$node.name);
        s.pointer(uv.x,uv.y,held,0);
    }
    let s,manager,game,save,player,shoot,axes,move,fire,system,slider;
    function find(type){
        for(const n of s.nodes)if(!n.prefab)for(const c of n.scripts)
            if(c.$type.endsWith('.'+type))return c;
        throw Error('Missing '+type);
    }
    function connect(){
        manager=find('RebindUIGameManager');
        system=s.call('EventSystems.EventSystem','get_current',null,[]);
        slider=s.nodes.find(n=>!n.prefab&&n.name==='Slider'&&s.map[n.parent]?.name==='Sensitivity').control;
        game=manager.gameplayManager;
        save=find('RebindSaveLoad');
        player=find('Player');
        const action=name=>manager.gameplayActions.actions.find(x=>x.name===name);
        move=action('Move');
        fire=action('Fire');
        const controls=s.nodes.filter(n=>!n.prefab).flatMap(n=>n.scripts).filter(c=>c.$type.endsWith('.RebindActionUI'));
        function pick(path){
            return controls.find(c=>c.m_Action.action.bindings.some(b=>b.id===c.m_BindingId&&(b.path||b.composite)===path));
        }
        shoot=pick('<Mouse>/leftButton');
        axes=pick('2DVector');
        if(!shoot||!axes)throw Error('No keyboard and mouse controls');
    }
    // Count synchronous work as well as the resulting labels. Dropping
    // repeated notifications on Reset All changes C# observer behavior.
    let resolves=0,refreshes=0;
    const observer={receiver:{},$nativeDelegate:(obj,change)=>{if(change===8)resolves++}};
    const refresh={receiver:{},$nativeDelegate:()=>refreshes++};
    function observe(on){
        s.actions.call('InputSystem.InputSystem',on?'add_onActionChange':'remove_onActionChange',null,[observer]);
        for(const n of s.nodes)if(!n.prefab)for(const c of n.scripts)
            if(c.$type.endsWith('.RebindActionUI'))
                s.listen(c.m_UpdateBindingUIEvent,on?'AddListener':'RemoveListener',[refresh]);
    }
    function record(step){
        const overlay=!!shoot.m_RebindOverlay.$node.on;
        const v=player['<move>k__BackingField'];
        const shot=step==='shot'&&s.nodes.some(n=>!n.prefab&&n.on&&n.scripts.some(c=>c.$type.endsWith('.Bullet')));
        const nav=step==='menu'||step.startsWith('nav-');
        const selected=system.currentSelectedGameObject?.$node;
        const frame={
            focus:nav&&selected?s.map[selected.parent].name+'/'+selected.name:'',
            sliderValue:nav?Math.round(slider.value*1000):0,
            resetNotifications:step==='reset'?resolves:0,
            resetRefreshes:step==='reset'?refreshes:0,
            step,firePath:fire.bindings[0].path,moveKeys:move.bindings.filter(b=>b.part).map(b=>b.path).join(' '),
            fireDisplay:label(shoot.m_BindingText),moveDisplay:label(axes.m_BindingText),
            prompt:overlay?label(shoot.m_RebindText):'',level:game['<level>k__BackingField'],
            x:Math.round((v?.x||0)*1000),y:Math.round((v?.y||0)*1000),
            menu:!!manager.menu.$node.on,overlay,firing:!!player['<firing>k__BackingField'],shot,
            gameplayEnabled:!!fire.enabled,uiEnabled:!!manager.uiActions.enabled
        };
        print('[PolySpecs] Remap step '+JSON.stringify(frame));
        recordCount++;
    }
    return function(state){
        if(done)return;
        s=state;
        const frame=s.time.frameCount;
        const key=name=>s.actions.setKeys(name?[name]:[]);
        if(s.exceptionCount)throw Error('Exception in original scene at '+frame);
        switch(frame){
            case 0:s.actions.setGamepad({});key();return;
            case 6:connect();record('play');key('w');return;
            case 8:record('move');key();return;
            case 10:key('escape');return;
            case 12:key();record('menu');return;
            case 13:key('downarrow');return;
            case 14:key();return;
            case 15:record('nav-slider');return;
            case 16:key('rightarrow');return;
            case 17:key();return;
            case 18:record('nav-value');return;
            case 19:s.actions.setGamepad({dpad:[0,-1]});return;
            case 20:s.actions.setGamepad({});return;
            case 21:record('nav-fire');return;
            case 22:s.actions.setGamepad({buttonSouth:true});return;
            case 23:s.actions.setGamepad({});return;
            case 24:record('fire-wait');return;
            case 27:s.actions.setGamepad({leftShoulder:true});return;
            case 38:record('wrong-device');s.actions.setGamepad({});return;
            case 40:key('f');return;
            case 50:key();record('fire-bound');return;
            case 51:case 52:case 53:point(axes,frame===52);return;
            case 54:record('up');return;
            case 55:key('i');return;
            case 65:key();record('down');return;
            case 67:key('k');return;
            case 77:key();record('left');return;
            case 79:key('j');return;
            case 89:key();record('right');return;
            case 91:key('l');return;
            case 101:key();record('move-bound');return;
            case 102:s.call('Behaviour','set_enabled',save,[0]);return;
            case 103:case 104:case 105:if(frame===105)observe(true);point(s.find('ResetAll').control,frame===104,null);return;
            case 106:observe(false);record('reset');return;
            case 107:s.call('Behaviour','set_enabled',save,[1]);record('load');return;
            case 108:case 109:case 110:point(shoot,frame===109);return;
            case 111:record('cancel-wait');return;
            case 112:case 113:case 114:point(shoot.m_RebindCancelButton,frame===113,null);return;
            case 115:record('cancel');return;
            case 118:key('escape');return;
            case 120:key();record('resume');return;
            case 122:key('f');return;
            case 124:record('shot');key();return;
            case 126:record('release');key('w');return;
            case 128:record('old-key');key('l');return;
            case 130:record('new-key');key();return;
            case 133:key('escape');return;
            case 135:key();return;
            case 136:case 137:case 138:point(s.find('ResetAll').control,frame===137,null);return;
            case 139:record('defaults');return;
            case 140:key('escape');return;
            case 142:key('d');return;
            case 144:record('original');key();return;
            case 180:
                done=true;
                if(recordCount!==25)throw Error('Incomplete remapping replay');
                s.host.flushIntervals();
                print('[PolySpecs] Remap finished');
                return;
        }
    };
})();
