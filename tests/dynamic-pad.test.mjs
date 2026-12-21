import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function game(players,{axes=[],keys=[],mode='Adaptive',hotkeys=[],pointer=false}={}){
    const nodes=players.map((p,i)=>({id:i+1,name:'Pilot'+i,
        scripts:[{type:'Pilot',enabled:true,fields:{}}]}));
    const state=polyScene({v:1,dt:.02,nodes,types:{Pilot:{Update:0}},display:true,xr:{hands:true},aspect:2,
        panelInput:{mode,keys:hotkeys},inputManager:{axes,keys,names:[],pointer}},[
        (s,[owner])=>players[owner.$node.id-1]((name,k)=>s.call('Input',name,null,[k]))
    ]);
    const step=(n=1)=>{for(let i=0;i<n;i++)state.tick(1/30);assert(!state.exceptionCount)};
    function move(k,slot,held=true,dx=0,dy=0){
        const b=state.panel.buttons.find(b=>typeof k==='number'?b.stick&&b.index===k:b.key===k);
        assert(b,'Missing control '+k);
        state.spatial.update({slot,held,x:.5+(b.x+dx)/60,y:(b.y+dy)/30});
    }
    const controls=()=>Array.from(state.panel.buttons,b=>b.key||b.index);
    const toggle=(id,on)=>state.call('GameObject','SetActive',state.map[id].components.GameObject,[on]);
    return {state,step,controls,move,toggle};
}

test('Inspector keys become movement and actions on the next frame and leave when the script disables',()=>{
    const keys=[119,115,97,100,44,46];
    let pressed,forward;
    const {step,controls,move,toggle}=game([read=>{
        const values=keys.map(code=>read('GetKeyDown',code));
        forward=values[0];pressed=values[4];
    }]);
    step();assert.deepEqual(controls(),[]);
    step();assert.deepEqual(controls(),[0,',','.']);
    move(0,1);move(0,1,true,0,5);move(',',2);step();
    assert.equal(forward,1);assert.equal(pressed,1);
    step();assert.equal(forward,0);assert.equal(pressed,0);
    move(',',2,false);move(0,1,false);
    toggle(1,false);step();assert.deepEqual(controls(),[]);
    toggle(1,true);step(2);assert.deepEqual(controls(),[0,',','.']);
});

test('Two distinct readers get independent sticks. Alternative controls on one reader stay together',()=>{
    const groups=[['s','w'],['down','up']];
    const active=[[],[]];
    const {move,controls,step}=game(groups.map((g,i)=>read=>{active[i]=g.map(k=>read('GetKey',k))}));
    step(2);
    assert.deepEqual(controls(),[0,1]);
    move(0,1);move(1,2);move(0,1,true,0,-5);move(1,2,true,0,5);step();
    assert.deepEqual(active,[[1,0],[0,1]]);
    const solo=game([read=>groups.flat().forEach(key=>read('GetKey',key))]);
    solo.step(2);assert.deepEqual(solo.controls(),[0]);
});

test('Axes with serialized names expose one binding per action and keep real press and release edges',()=>{
    const row=(name,positive,negative=[])=>({name,positive,negative,type:0,sensitivity:3,gravity:2,snap:true});
    const axes=[row('Zoom',['d'],['a']),row('Hook',['joystick button 0','left ctrl']),
        row('Aim',['mouse 0','space']),{name:'Analog',type:2,axis:1,joy:0,dead:.1}];
    let zoom,hook,vertical;
    const {step,controls,move}=game([read=>{
        zoom=read('GetAxisRaw','Zoom');
        hook=['GetButtonDown','GetButton','GetButtonUp'].map(k=>read(k,'Hook'));
        read('GetButton','Aim');vertical=read('GetAxisRaw','Analog');
    }],{axes});
    step(2);assert.deepEqual(controls(),[0,'ctrl']);
    move('ctrl',2);move(0,1);move(0,1,true,-8,8);step();
    assert.deepEqual(hook,[1,1,0]);assert.equal(zoom,-1);assert(vertical<-.5);
    step();assert.deepEqual(hook,[0,1,0]);
    move('ctrl',2,false);move(0,1,false);step();
    assert.deepEqual(hook,[0,0,1]);assert.equal(zoom,0);assert.equal(vertical,0);
});

test('Pointer Only, explicit action lists, broad keyboard scans and the one-key pinch shortcut stay intact',()=>{
    const probe=r=>['q','w','s','left shift'].forEach(k=>r('GetKeyUp',k));
    const off=game([probe],{mode:'PointerOnly'}),chosen=game([probe],{hotkeys:['f9']});
    const scan=game([r=>{for(let i=97;i<=122;i++)r('GetKey',i)}]);
    const jump=game([r=>r('GetKey',32)],{keys:[32]});
    const other=game([r=>{r('GetKey','broken');r('GetKey','__proto__');r('GetMouseButton',0)}]);
    for(const item of [off,scan,jump,other]){item.step(2);assert.deepEqual(item.controls(),[])}
    chosen.step(2);assert.deepEqual(chosen.controls(),[0,'f9']);
});
