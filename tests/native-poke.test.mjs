import test from 'node:test';
import assert from 'node:assert/strict';
import {play,loadExample} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

function lab(exported=null){
    const {state:s,script,tick}=play('hand-lab',new Map(),{},exported);
    const g=script('HandLab');tick(2);
    function move(item,depth,dx=0,slot=2,n=3){
        const p=s.world(item.$node).p;
        s.spatial.update(hand(slot,p.x+dx,p.y,p.z-depth,false,{ray:[0,0,-2,0,1,0]}));
        tick(n);
    }
    function travel(from,to,slot=2){
        // These targets are 67 cm apart. Move the tracked hand between
        // strokes so XRI measures the actual approach angle at contact.
        const a=s.world(from.$node).p,b=s.world(to.$node).p;
        for(let i=1;i<=24;i++){
            const t=i/24,k=t*t*(3-2*t);
            s.spatial.update(hand(slot,a.x+(b.x-a.x)*k,a.y+(b.y-a.y)*k,
                a.z-.20+(b.z-a.z-.02)*k,false,{ray:[0,0,-2,0,1,0]}));
            tick();
        }
    }
    function poke(item,slot=2){
        for(const z of [.22,.12,.08,.05,.02,0,-.01,.05,.1,.2])move(item,z,0,slot);
    }
    // The exported component is the package's MonoBehaviour. Use its
    // real callback table and property accessors for the device path.
    const filter=s.component(g.gate.$node,'XR.Interaction.Toolkit.Filtering.XRPokeFilter');
    assert.ok(filter?.$record);
    return {s,g,tick,move,poke,travel,filter};
}
test('Stock XR Poke Interactors filter 3D keys and toggle UI Interaction independently per hand',()=>{
    const {s,g,poke,travel,filter}=lab();
    for(const p of [g.leftPoke,g.rightPoke]){
        assert.ok(p.$type.endsWith('.XRPokeInteractor')&&p.config.nativePoke);
        assert.equal(p.config.depth,.14);assert.equal(p.config.needsFilter,true);
        assert.equal(p.config.ui,true);assert.equal(p.config.clickDown,true);
    }
    const thresholds=s.call(filter.$type,'get_pokeConfiguration',filter,[]).m_ConstantValue;
    assert.equal(thresholds.m_PokeDirection,3);
    assert.equal(thresholds.m_PokeAngleThreshold,70);
    assert.equal(thresholds.m_InteractionDepthOffset,.002);
    assert.ok(s.call(filter.$type,'get_pokeInteractable',filter,[])===g.gate);
    assert.ok(!g.pad.$node.shapes);
    poke(g.pad);assert.equal(g.taps,1);
    assert.equal(g.entered,1);assert.equal(g.exited,1);
    travel(g.pad,g.gate);assert.ok(g.rightPoke.config.ui);
    poke(g.gate);assert.equal(g.rightPoke.config.ui,false);
    poke(g.pad);assert.equal(g.taps,1);assert.equal(g.entered,1);
    poke(g.pad,1);assert.equal(g.taps,2);assert.equal(g.exited,2);
    poke(g.reset);assert.equal(g.taps,0);assert.ok(g.rightPoke.config.ui);
    assert.equal(s.ui.slots[2].hit,null);
});
test('Native poke ignores stationary penetration from behind and rejects sideways 3D entry',()=>{
    const {g,move,s}=lab();
    move(g.pad,-.04);move(g.pad,-.01);move(g.pad,.08);
    assert.equal(g.taps,0);
    move(g.pad,0);assert.equal(g.taps,1);
    move(g.pad,0,0,2,60);assert.equal(g.taps,1);
    s.spatial.update({slot:2,cancel:true});
    move(g.gate,0,-.5);move(g.gate,0,-.15);move(g.gate,0);
    assert.ok(g.rightPoke.config.ui&&g.gate.hovers.length);
    move(g.gate,.19);move(g.gate,.048);move(g.gate,0);
    assert.equal(g.rightPoke.config.ui,false);
});
test('Native contact drives a UI slider drag, click timing and animated focus, then releases on tracking loss',()=>{
    const {g,move,tick,s}=lab();
    const fx=g.pad.$node.scripts[0];
    move(g.pad,.08);assert.ok(fx.focus>0&&fx.hovers===1&&!fx.presses);
    move(g.pad,.001);assert.ok(fx.depth>0&&fx.presses===0&&g.taps===1);
    move(g.pad,.22);tick(15);assert.ok(!fx.outline.$node.active);
    move(g.thickness,.10,-.2);move(g.thickness,0,-.2);assert.ok(g.thickness.value<.8);
    move(g.thickness,-.004,.22);assert.ok(g.thickness.value>1.8);
    assert.equal(s.ui.slots[2].capture,g.thickness);
    s.spatial.update({slot:2,cancel:true});tick(20);
    assert.ok(!s.ui.slots[2].capture&&!s.ui.slots[2].hover);
    assert.equal(g.entered,g.exited);
    s.call(g.rightPoke.$type,'set_clickUIOnDown',g.rightPoke,[false]);
    assert.equal(s.call(g.rightPoke.$type,'get_clickUIOnDown',g.rightPoke,[]),false);
    move(g.pad,.08);move(g.pad,0);
    assert.equal(g.taps,1);assert.equal(fx.presses,1);
    move(g.pad,.06);assert.equal(g.taps,2);
});
test('Unregistered and screen-space canvases never receive stock XRI poke input',()=>{
    const {g,poke,s}=lab(),panel=s.find('Instrument');
    const caster=s.component(panel,'XR.Interaction.Toolkit.UI.TrackedDeviceGraphicRaycaster');
    assert.ok(caster?.$enabled);
    s.call('Behaviour','set_enabled',caster,[false]);poke(g.pad);
    assert.equal(g.taps,0);
    s.call('Behaviour','set_enabled',caster,[true]);panel.ui.screen=true;poke(g.pad);
    assert.equal(g.taps,0);assert.equal(g.entered,0);
    panel.ui.screen=false;poke(g.pad);assert.equal(g.taps,1);
});

test('A shared XRI threshold asset can change the approach side or be replaced while the rig is running',()=>{
    const {s,g,poke,move,filter}=lab();
    const api=(key,...args)=>s.call(filter.$type,key,filter,args);
    assert.equal(api('get_canProcess'),1);
    const authored=api('get_pokeConfiguration');
    const data={...authored.m_ConstantValue,m_PokeDirection:6};
    const datum={$type:'XR.Interaction.Toolkit.Filtering.PokeThresholdDatum',m_ReadOnly:0,m_Value:data};
    const initial={...authored,m_UseConstant:0,m_Variable:datum};
    api('set_pokeConfiguration',initial);
    assert.ok(api('get_pokeConfiguration')===initial);
    assert.ok(filter.m_PokeLogic.m_PokeThresholdData===data);
    poke(g.gate);assert.equal(g.rightPoke.config.ui,true);
    datum.m_Value.m_PokeDirection=3;
    poke(g.gate);assert.equal(g.rightPoke.config.ui,false);
    s.call('Behaviour','set_enabled',filter,[false]);
    assert.equal(api('get_canProcess'),0);
    move(g.gate,.03);assert.ok(g.rightPoke.hovered!==g.gate);
    poke(g.gate);assert.equal(g.rightPoke.config.ui,false);
    s.call('Behaviour','set_enabled',filter,[true]);
    const changed={...authored,m_ConstantValue:{...data,m_PokeDirection:6}};
    api('set_pokeConfiguration',changed);
    assert.ok(api('get_pokeConfiguration')===changed);
    poke(g.gate);assert.equal(g.rightPoke.config.ui,false);
    api('set_pokeConfiguration',initial);
    poke(g.gate);assert.equal(g.rightPoke.config.ui,true);
});

function filteredLab(){
    const {doc,program}=loadExample('hand-lab');
    const ns='XR.Interaction.Toolkit.Filtering.';
    const fx=(doc.types.$services??={});
    const slot=f=>program.push(f)-1;
    doc.xr.filterLists=true;
    doc.feedback=true;doc.reactive=true;
    for(const [key,contract] of Object.entries({hover:'Hover',select:'Select',strength:'InteractionStrength'})){
        // Add an application filter without replacing the exported
        // implementations already registered for the interface.
        (fx[ns+'IXR'+contract+'Filter']??={}).Gate={
            get_canProcess:slot((_,[gate])=>+!gate.disabled),
            Process:slot((_,[gate,p,x,t])=>gate[key](p,x,t))};
    }
    const labState=lab({doc,program}),{s,g}=labState;
    const act=(owner,key,...args)=>s.call(owner.$type,key,owner,args);
    return {...labState,ns,act,slot,manager:act(g.gate,'get_interactionManager')};
}
test('XRI filters run on manager, hand and target. List mutations wait for Process to return',()=>{
    const {s,g,manager,poke,act,move,ns,filter}=filteredLab();
    const select=o=>act(o,'get_selectFilters'),hover=o=>act(o,'get_hoverFilters');
    const touch=select(g.gate),p=g.rightPoke;
    assert.equal(act(touch,'get_count'),1);
    assert.ok(act(touch,'GetAt',0)===filter);
    const log=[],visit=(id,result=true)=>({$type:'Gate',select:(hand,x)=>{if(x===g.gate)log.push(id);return result}});
    const a=visit('global'),b=visit('finger'),c=visit('block',false);
    for(const [x,v] of [[manager,a],[p,b],[g.gate,c]])act(select(x),'Add',v);
    act(touch,'Add',c);assert.equal(act(touch,'get_count'),2);
    poke(g.gate);
    // The stock first filter short-circuits the local list before contact.
    // Every select attempt checks both upstream lists in order.
    assert.ok(log.includes('block'));
    while(log.length){
        assert.deepEqual(log.splice(0,2),['global','finger']);
        if(log[0]==='block')log.shift();
    }
    assert.equal(g.rightPoke.config.ui,true);
    c.disabled=true;
    poke(g.gate);assert.equal(g.rightPoke.config.ui,false);
    const boundary=hover(g.gate);
    const deny={$type:'Gate',hover:()=>false};
    const tail={$type:'Gate',hover:()=>{log.push('tail');return 1}};
    const edit={$type:'Gate',hover:()=>{
        assert.equal(act(boundary,'Remove',tail),1);
        act(boundary,'Add',deny);
        const copy=[1];act(boundary,'GetAll',copy);
        assert.deepEqual(copy,[edit,deny]);
        assert.throws(()=>act(boundary,'MoveTo',deny,0),/pending/);
        assert.ok(act(boundary,'Remove',edit));
        assert.equal(act(boundary,'get_count'),1);
        return 1;
    }};
    act(boundary,'Add',tail);act(boundary,'MoveTo',edit,0);
    move(g.gate,.043);
    assert.equal(log.filter(s=>s==='tail').length,1);
    assert.ok(p.hovered!==g.gate);
    act(boundary,'Clear');move(g.gate,.041);assert.ok(p.hovered===g.gate);
    assert.throws(()=>act(boundary,'Add',null));
    assert.throws(()=>act(boundary,'GetAt',0));
    const strength=Math.fround(.9);
    const depth=filter.m_PokeLogic.m_PokeStateData.Value.interactionStrength;
    assert.equal(s.call(ns+'IXRInteractionStrengthFilter','Process',filter,[p,g.gate,strength]),Math.max(strength,depth));
});
test('Interaction strength filters are ordered, invoked once per contact, and observable through the same signal',()=>{
    const {g,act,move,tick}=filteredLab();
    const values=act(g.gate,'get_interactionStrengthFilters');
    const strength=act(g.gate,'get_largestInteractionStrength');
    const a={$type:'Gate',strength:()=>.8};
    let hits=0;
    const b={$type:'Gate',strength:(p,x,v)=>{hits++;return v*.5}};
    act(values,'Add',a);act(values,'Add',b);
    move(g.gate,.052);
    assert.equal(strength.Value,.4);
    hits=0;tick();
    assert.equal(act(g.gate,'GetInteractionStrength',g.rightPoke),.4);
    assert.equal(act(g.gate,'GetInteractionStrength',g.rightPoke),.4);
    assert.equal(hits,1);
    act(values,'MoveTo',a,2);tick(1);assert.equal(strength.Value,.8);
    act(values,'Remove',a);b.disabled=true;
    move(g.gate,.32);assert.equal(strength.Value,0);
});

test('XRI interface policy runs overrides then filters, independently of manager validation',()=>{
    const {s,g,manager,act,slot}=filteredLab(),ns='XR.Interaction.Toolkit.';
    const p=g.rightPoke,x=g.gate,log=[];
    const visit=(who,pass=true)=>({$type:'Gate',hover:()=>{log.push(who);return pass},select:()=>{log.push(who);return pass}});
    const run=(type,method,owner,arg)=>s.interaction.dispatch(ns+type,method,owner,[arg]);
    const pc=s.doc.types[p.$type],xc=s.doc.types[x.$type]??={};
    x.config={...x.config,custom:true};
    let allowed=true;
    for(const action of ['Hover','Select']){
        const hover=action==='Hover',method='Can'+action,check=hover?'IsHoverableBy':'IsSelectableBy';
        const source='Interactors.IXR'+action+'Interactor',target='Interactables.IXR'+action+'Interactable';
        const list=o=>act(o,hover?'get_hoverFilters':'get_selectFilters');
        for(const [item,who] of [[manager,'global'],[p,'hand'],[x,'target']]){
            act(list(item),'Clear');
            act(list(item),'Add',visit(who));
        }
        pc['$'+method]=slot(()=>{log.push('pointer override');return +allowed});
        xc['$'+check]=slot(()=>{log.push('object override');return 1});
        assert.equal(run(source,method,p,x),1);
        assert.deepEqual(log.splice(0),['pointer override','hand']);
        assert.equal(run(target,check,x,p),1);
        assert.deepEqual(log.splice(0),['object override','target']);
        assert.equal(act(manager,'Is'+action+'Possible',p,x),1);
        assert.deepEqual(log.splice(0),['global','pointer override','hand','object override','target']);
        allowed=false;
        assert.equal(run(source,method,p,x),0);
        assert.deepEqual(log.splice(0),['pointer override']);
        allowed=true;
        act(list(p),'Add',visit('denied',false));
        assert.equal(run(source,method,p,x),0);
        assert.deepEqual(log.splice(0),['pointer override','hand','denied']);
        assert.equal(run('Interactors.XRPokeInteractor',method,p,x),1);
        assert.deepEqual(log.splice(0),['pointer override']);
        act(list(manager),'Add',visit('closed',false));
        assert.equal(act(manager,'Is'+action+'Possible',p,x),0);
        assert.deepEqual(log.splice(0),['global','closed']);
    }
});
