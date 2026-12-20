import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyScreenMapping} from '../tools/runtime.mjs';
import {gameScreen} from '../tools/game-screen.mjs';

const axis=(name,neg,pos)=>({type:'action',kind:0,name,bindings:[
    {composite:'1DAxis'},{path:'<Keyboard>/'+neg,part:'negative'},{path:'<Keyboard>/'+pos,part:'positive'}]});
const pads=()=>[axis('Port','s','w'),axis('Starboard','downArrow','upArrow')];
const click={type:'action',kind:1,name:'Pointer',bindings:[{path:'<Mouse>/leftButton'}]};
const keyNames=['None','W','S','UpArrow','DownArrow','Space','Escape','A','D','LeftArrow','RightArrow','LeftCtrl','F9'];
function fixture(input=[],mode='Adaptive',options={}){
    const doc={v:1,dt:.02,xr:{hands:true},camera:1,display:true,hasDisplay:true,aspect:1.6,screenWidth:60,
        panelInput:{mode},keyNames,input,nodes:[{id:1,name:'Screen',camera:true,projection:{ortho:true,size:4},
            enableActions:input.map((a,i)=>i)}],...options};
    const s=polyScene(doc,[]);
    const step=()=>s.tick(1/30);
    const screen=gameScreen(s,polyScreenMapping);
    function point(slot,x,y,held=true){
        const board=polyScreenMapping(doc.aspect,doc.screenDistance,doc.screenWidth);
        screen.send({slot,ray:[0,0,0,x,y-board.height*.5,board.distance],held,strength:+held});
    }
    function press(slot,index,dx=0,dy=0,held=true){
        const b=s.panel.buttons.find(b=>typeof index==='number'?b.stick&&b.index===index:b.key===index);
        assert(b,'Missing control '+index);
        point(slot,b.x+dx,b.y+dy,held);
    }
    const poll=(type,name,owner,...args)=>s.actions.call('InputSystem.'+type,name,owner,args);
    const current=name=>poll(name,'get_current',null);
    const key=index=>poll('Keyboard','get_Item',current('Keyboard'),index);
    const pressed=control=>poll('InputControlExtensions','IsPressed',null,control,0);
    const value=i=>s.actions.at(i).value;
    const legacy=(method,name)=>s.call('Input',method,null,[name]);
    const labels=()=>Array.from(s.panel.buttons,b=>b.stick?b.index:b.key);
    step();
    return {s,step,press,point,poll,current,key,pressed,value,legacy,labels};
}

test('Two unrelated vertical actions split by key layout without relying on action names',()=>{
    const {s,step,press,point,value,legacy,labels}=fixture([...pads(),click]);
    assert.deepEqual(labels(),[0,1]);
    press(2,0);press(1,1);step();
    press(2,0,0,7);press(1,1,0,-7);step();
    assert.deepEqual([value(0),value(1),value(2)],[1,-1,0]);
    assert.deepEqual(['w','s','up','down'].map(k=>legacy('GetKey',k)),[1,0,0,1]);
    // Crossing the screen cannot swap the captured stick or click the game.
    point(2,20,8);point(1,-20,8);step();
    assert(s.panel.axis.x>.8&&s.panel.rightAxis.x<-.8);
    assert.equal(value(2),0);
    s.spatial.update({slot:1,cancel:true});step();
    assert.equal(s.panel.sticks[1].anchor,null);
    assert(s.panel.sticks[0].anchor);
    press(2,0,0,0,false);step();
    assert.equal(s.panel.stick,null);
    point(1,1,10);step();
    assert.equal(value(2),1);
});

test('One action accepting both key sets keeps one movement stick',()=>{
    const [a,b]=pads();
    a.bindings.push(...b.bindings);
    const {s,labels,step,press}=fixture([a]);
    assert.deepEqual(labels(),[0]);
    press(1,0);press(1,0,0,6);step();
    assert.equal(s.panel.absolute('w'),1);
    assert.equal(s.panel.absolute('uparrow'),1);
    assert.equal(s.panel.dual,false);
});

test('Direct indexer and named Keyboard reads teach movement and action keys. A lookup alone has no effect',()=>{
    const {s,poll,current,pressed,key,step,labels,press}=fixture([click]);
    const keyboard=current('Keyboard');
    const w=poll('Keyboard','get_wKey',keyboard);
    const down=key(2),jump=key(5);
    key(6);step();
    assert.deepEqual(labels(),[]);
    pressed(w);
    poll('Controls.ButtonControl','get_wasPressedThisFrame',down);
    pressed(jump);step();
    assert.deepEqual(labels(),[0,'space']);
    press(1,0);press(1,0,0,-6);press(2,'space');step();
    assert.equal(pressed(w),0);
    assert.equal(pressed(down),1);
    assert.equal(pressed(jump),1);
    assert.equal(poll('Controls.ButtonControl','get_wasPressedThisFrame',down),1);
    step();
    assert.equal(poll('Controls.ButtonControl','get_wasPressedThisFrame',down),0);
    s.spatial.update({slot:1,cancel:true});step();
    assert.equal(poll('Controls.ButtonControl','get_wasReleasedThisFrame',down),1);
    assert.equal(pressed(jump),1);
});

test('A virtual gamepad exposes independent sticks, subcontrols and device values',()=>{
    const {s,press,step,poll,current,pressed,key}=fixture([click],'DualStick');
    const pad=current('Gamepad');
    assert(pad);
    const stick=side=>poll('Gamepad','get_'+side+'Stick',pad);
    const read=c=>poll('InputControl','ReadValue',c);
    const left=stick('left'),right=stick('right');
    s.actions.setKeys([]);s.actions.setGamepad({leftStick:[0,0],rightStick:[0,0]});
    press(1,0);press(2,1);step();
    press(1,0,-6);press(2,1,0,6);step();
    assert.deepEqual([read(left).x,read(left).y,read(right).x,read(right).y],[-1,0,0,1]);
    assert.equal(read(poll('Controls.StickControl','get_up',right)),1);
    assert.deepEqual([pressed(key(7)),pressed(key(9)),pressed(key(3)),pressed(key(1))],[1,0,1,0]);
    s.actions.setKeys(['w']);s.actions.setGamepad({leftStick:[0,1]});step();
    assert.equal(pressed(key(1)),1);
    assert.equal(read(left).y,1);
    assert.equal(read(right).y,1);
});

test('Losing a tracked hand releases its stick, a competing grip never steals one, and pause clears both',()=>{
    const {s,press,step,point}=fixture(pads());
    press(1,0);press(2,0);step();
    press(1,0,6);press(2,0,-6);step();
    assert.equal(s.panel.axis.x,1);
    assert.equal(s.panel.rightAxis.x,0);
    s.spatial.update({slot:1,cancel:true});step();
    assert.equal(s.panel.axis.x,0);
    press(2,0);step();
    assert.equal(s.panel.stick,null);
    point(2,0,0,false);
    press(1,0);press(2,1);step();
    press(1,0,6);press(2,1,-6);step();
    assert.equal(s.panel.axis.x,1);
    assert.equal(s.panel.rightAxis.x,-1);
    s.pause(true);s.pause(false);step();
    assert.deepEqual(Array.from(s.panel.sticks,b=>[b.owner,b.axis.x,b.anchor]),[[-1,0,null],[-1,0,null]]);
});

test('A held action dragged outside the controls and onto the game cannot click the UI',()=>{
    const {press,point,value,step}=fixture([click],'DualStick',{panelInput:{mode:'DualStick',keys:['space']}});
    press(2,'space');step();
    point(2,75,-35);step();
    point(2,0,10);step();
    assert.equal(value(0),0);
    point(2,0,10,false);step();
    point(2,0,10);step();
    assert.equal(value(0),1);
});

test('Pointer Only never synthesizes controls, even when actions and direct reads request them',()=>{
    const {labels,pressed,key,point,value,step}=fixture([...pads(),click],'PointerOnly');
    for(const k of [1,2,3,4,5])pressed(key(k));
    step();
    assert.deepEqual(labels(),[]);
    point(1,5,6);step();
    assert.equal(value(2),1);
    assert.deepEqual([value(0),value(1)],[0,0]);
});

test('An enabled UI navigation map cannot turn a gameplay stick into split controls',()=>{
    const [a,b]=pads();
    const {s,step,labels}=fixture([a,{type:'map',name:'UI',actions:[2]},{...b,map:1}],'Adaptive',{
        nodes:[{id:1,projection:{ortho:true,size:4},camera:true,enableActions:[0,2]}]});
    step();
    assert.equal(s.panel.dual,false);
    assert.deepEqual(labels(),[0]);
});

test('One-axis input from the legacy Input Manager preserves independent keyboard and analog groups',()=>{
    const digital=(name,negative,positive)=>({name,negative:[negative],positive:[positive],gravity:10,sensitivity:10,type:0});
    const stick=(name,axis)=>({name,type:2,joy:0,axis,dead:.1,invert:true});
    const axes=[digital('First','s','w'),digital('Second','down','up'),stick('Y',1),stick('V',4)];
    const {step,legacy,press}=fixture([],'DualStick',{inputManager:{axes,keys:[],names:axes.map(a=>a.name)}});
    press(1,0);press(2,1);step();press(1,0,0,6);press(2,1,0,-6);step();
    assert.deepEqual(axes.map(a=>legacy('GetAxisRaw',a.name)),[1,-1,1,-1]);
    assert.deepEqual([119,115,273,274].map(k=>legacy('GetKey',k)),[1,0,0,1]);
});

function linkedBoards(changes={}){
    const view={scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.6,fov:40,ortho:0,display:true,screenWidth:60};
    const scenes=['Court','Arena'].map((name,i)=>({...view,name,index:i,path:'Assets/'+name+'.unity',camera:i+1,...(i?changes:{})}));
    const nodes=scenes.map(({camera:id,index:scene})=>({id,scene,name:'Camera '+id,camera:true,projection:{ortho:true,size:4},enableActions:[0,1,2]}));
    const setup=fixture([...pads(),click],'DualStick',{scenes,nodes,panelInput:{mode:'DualStick',keys:['space']}});
    function load(i,additive=0){
        setup.s.call('SceneManagement.SceneManager','LoadScene',null,[i,additive]);
        setup.step();
    }
    return {...setup,load};
}

test('Switching and reloading compatible scenes preserves both grips until their own release',()=>{
    const {s,press,step,load,value,legacy}=linkedBoards();
    press(1,0);press(2,1);step();
    press(1,0,0,7);press(2,1,0,-7);step();
    for(const i of [1,1,0]){
        load(i);
        assert.equal(s.doc.name,i?'Arena':'Court');
        assert.deepEqual(Array.from(s.panel.sticks,b=>[b.owner,b.axis.y]),[[1,1],[2,-1]]);
        assert.deepEqual([value(0),value(1),value(2)],[1,-1,0]);
        assert.equal(legacy('GetKeyDown','w'),0);
        assert.equal(legacy('GetKeyUp','down'),0);
        step();
        assert.deepEqual([value(0),value(1)],[1,-1]);
    }
    press(1,0,0,0,false);step();
    assert.deepEqual([value(0),value(1)],[0,-1]);
    press(2,1,0,0,false);step();
    assert.deepEqual([value(0),value(1)],[0,0]);
});

test('The gesture that opens a scene cannot activate a button or click underneath it',()=>{
    const {press,point,load,step,value,legacy}=linkedBoards();
    press(1,0);press(1,0,0,6);press(2,'space');step();
    assert.equal(legacy('GetKey','space'),1);
    load(1);
    assert.equal(legacy('GetKey','space'),0);
    press(2,'space');step();
    assert.equal(legacy('GetKey','space'),0);
    point(2,0,10);step();
    assert.deepEqual([value(0),value(2)],[1,0]);
    point(2,0,10,false);step();
    press(2,'space');step();
    assert.equal(legacy('GetKeyDown','space'),1);
});

test('A new panel shape invalidates the captured stick without turning it into a click',()=>{
    const {s,press,point,load,step,value}=linkedBoards({screenWidth:70});
    press(1,0);press(1,0,0,6);step();
    assert.equal(value(0),1);
    load(1);step();
    assert.equal(s.panel.stick,null);
    point(1,0,10);step();
    assert.deepEqual([value(0),value(2)],[0,0]);
    point(1,0,10,false);step();
    point(1,0,10);step();
    assert.equal(value(2),1);
});
