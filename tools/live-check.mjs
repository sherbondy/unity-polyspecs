// Exercise a locally built, trusted player and a real Unity Play Mode session.
// Only loopback connections. No key, full frame or joint coordinates are logged.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import WebSocket from 'ws';
import assert from 'node:assert/strict';
import {hand} from './hands.mjs';

const path=resolve(process.argv[2],'Assets/Bridge.js');
const bundle=readFileSync(path,'utf8');
const cutoff=bundle.lastIndexOf('\npolyHost(polyConfig,');
if(cutoff<1)throw Error('Expected a Play to Lens project');
const scene={createSceneObject(){
    return {setParent(){},getTransform(){return {setLocalPosition(){}}},createComponent(){return {textFill:{}}},destroy(){}};
}};
let incoming=0;
const io={createWebSocket(url){
    if(!/^ws:\/\/127\.0\.0\.1:756[89]\/?$/.test(url))throw Error('Conformance only targets a local editor');
    const channel=new WebSocket(url);
    // A visual sync can come from the local hand renderer alone. Wait for
    // new Editor frames on loopback before advancing the virtual fingertip.
    channel.on('message',data=>{
        if(!config.lan&&JSON.parse(data.toString()).t==='frame')incoming++;
    });
    return channel;
}};
const Base64={encode:a=>Buffer.from(a).toString('base64'),decode:a=>new Uint8Array(Buffer.from(a,'base64'))};
let keyboard=null,opened=0,closed=0;
const TextInputSystem={
    KeyboardOptions:class{onSetComposingText;onCommitText;onPerformEditorAction;onSetComposingRegion;onUpdateText;onBeginBatchEdit;onEndBatchEdit},TextUpdate:class{},
    KeyboardType:{Text:'Text',Num:'Num'},ReturnKeyType:{Done:'Done',Return:'Return'}
};
const textInputSystem={
    requestKeyboard(opts){keyboard=opts;opened++},
    updateText(u){if(keyboard){keyboard.corrected=u.text;keyboard.caret=[u.selectionStart,u.selectionEnd]}},
    dismissKeyboard(){keyboard=null;closed++}
};
const {polyLive,config,polyScene}=runInNewContext(bundle.slice(0,cutoff)+'\n;({polyLive,config:polyConfig,polyScene})',
    {global:{scene,textInputSystem},TextInputSystem,vec2:class{constructor(x,y){this.x=x;this.y=y}},script:{getSceneObject(){},createEvent(){return {bind(){}}}},isNull:()=>false,vec3:class{},vec4:class{},HorizontalAlignment:{},VerticalAlignment:{},
    TextEncoder,TextDecoder,Base64,crypto:webcrypto,requireAsset(){},require:m=>{if(m==='LensStudio:TextInputModule')return {};assert.equal(m,'LensStudio:InternetModule');return io}},
    {timeout:3000,filename:'Player.js'});
let sceneCount=0,updates=0,state;
const messages=[];
const bridge=polyLive(config,(data,program)=>{
    sceneCount++;
    console.log('Received',data.name,data.nodes.length,'objects');
    return state=polyScene(data,program,{sync(){updates++}});
},s=>console.log(s.slice(0,120)),(topic,value)=>messages.push([topic,value]));
const timer=setInterval(()=>bridge.tick(.02),20);
async function until(check,title,ms=5000){
    const end=Date.now()+ms;
    while(!check()){
        if(Date.now()>end)throw Error('Timed out waiting for '+title);
        await delay(40);
    }
}
try{
    await until(()=>!!state,'Unity snapshot',8000);
    if(process.argv[3]==='keyboard')await testKeyboard();
    else if(process.argv[3]==='badge')await testBadge();
    else if(process.argv[3]==='multiline')await testMultiline();
    else await testOrbit();
}finally{clearInterval(timer);bridge.close()}

async function testKeyboard(){
    assert.equal(state.doc.name,'Beacon Atlas');
    const node=name=>state.nodes.find(n=>n.name===name);
    const step=()=>node('Stations').label.text;
    await until(()=>step()==='0 / 3','new game');
    assert.equal(node('Value').ui.plain,true);
    const p=state.world(node('Call sign')).p;
    const touch=async depth=>{
        bridge.spatial(hand(2,p.x,p.y,p.z-depth,false));
        await frames(5);
    };
    await frames(3);
    await touch(.05);
    assert.equal(keyboard,null);
    for(const [index,code] of ['lef','bay','pne'].entries()){
        await touch(0);await touch(.05);
        await until(()=>keyboard,'keyboard request '+index);
        const session=keyboard;
        assert.equal(session.initialText,'');
        assert.equal(session.keyboardType,'Text');
        session.onTextChanged(code[0]+'#',{x:2,y:2});
        await until(()=>session.corrected===code[0],'character validation');
        // A simulator can keep rejected symbols inside its own text
        // buffer even after updateText. The following edit must still work.
        session.onTextChanged(code[0]+'#'+code.slice(1)+'9',{x:5,y:5});
        await until(()=>session.corrected===code,'character limit');
        await until(()=>node('Value').label.text===code,'visible value');
        session.onReturnKeyPressed();
        session.onTextChanged('bad',{x:3,y:3});
        await until(()=>step()===(index+1)+' / 3','station '+index);
        assert.equal(keyboard,null);
        assert.equal(node('Value').label.text,'');
    }
    assert.equal(opened,3);assert.equal(closed,3);
    assert.equal(sceneCount,1,'Focusing an input must not reload the scene');
    const replay=state.world(node('Transmit')).p;
    for(const depth of [.06,0,.06]){
        bridge.spatial(hand(2,replay.x,replay.y,replay.z-depth,false));
        await frames(5);
    }
    await until(()=>step()==='0 / 3','replay');
    bridge.spatial({slot:2,cancel:true});
    const passed={encrypted:!!config.lan,sceneCount,updates,opened,closed,validated:true,linked:3,replay:true};
    console.log(JSON.stringify(passed));
}

async function frames(n){
    if(config.lan){await delay(n*50);return}
    const first=incoming;
    await until(()=>incoming>=first+n,'live frame confirmation');
}
async function pressField(name='Call sign'){
    const p=state.world(state.nodes.find(n=>n.name===name)).p;
    await frames(3);
    for(const distance of [.06,0,.06]){
        bridge.spatial(hand(2,p.x,p.y,p.z-distance,false));
        await frames(4);
    }
}

async function testMultiline(){
    assert.equal(state.doc.name,'Beacon Atlas');
    const node=name=>state.nodes.find(n=>n.name===name);
    const step=()=>node('Stations').label.text;
    const text=()=>node('Value').label.text;
    await until(()=>step()==='0 / 0 / 0'&&text()==='ABCD','test scene');
    await pressField();
    await until(()=>keyboard,'multiline keyboard');
    const active=keyboard;
    assert.equal(active.initialText,'ABCD');
    assert.equal(active.returnKeyType,'Return');
    assert.deepEqual([active.initialSelectedRange.x,active.initialSelectedRange.y],[0,4]);
    // Reverse selection, then mark two different drafts. Neither should
    // modify the Unity value until the replacement is committed.
    active.onSetSelection(3,1);
    active.onSetComposingText('zh',1);
    active.onSetComposingText('中',1);
    active.onTextChanged('A中D',{x:2,y:2});
    await frames(4);
    assert.equal(step(),'0 / 0 / 0');
    assert.equal(text(),'ABCD');
    active.onCommitText('中#',1);
    await until(()=>active.corrected==='A中D','validated composition');
    assert.deepEqual(active.caret,[2,2]);
    await until(()=>step()==='1 / 0 / 0','one composition change');
    active.onReturnKeyPressed();
    active.onCommitText('\n',1);
    active.onPerformEditorAction(1);
    active.onCommitText('Q',1);
    await until(()=>step()==='3 / 0 / 0','newline and insertion');
    assert.equal(text(),'A中\nQD');
    active.onKeyboardStateChanged(false);
    await until(()=>step()==='3 / 0 / 1','one end edit');
    active.onCommitText('stale',1);
    await frames(4);
    assert.equal(step(),'3 / 0 / 1');
    assert.equal(text(),'A中\nQD');
    assert.equal(sceneCount,1);
    assert.equal(opened,1);
    bridge.spatial({slot:2,cancel:true});
    console.log(JSON.stringify({sceneCount,updates,opened,changes:3,submits:0,ends:1,selection:true,composition:true,filtered:true,newline:true}));
}

async function testBadge(){
    assert.equal(state.doc.name,'Beacon Atlas');
    const node=name=>state.nodes.find(n=>n.name===name);
    const step=()=>node('Stations').label.text;
    const text=()=>node('Badge').label.text.replace(/\u200b$/,'');
    await until(()=>step()==='0 / 0 / 0 / 0','TMP test scene');
    await pressField('Plate');
    await until(()=>keyboard,'TMP keyboard');
    const first=keyboard;
    assert.equal(first.initialText,'');
    assert.equal(first.returnKeyType,'Done');
    first.onCommitText('b3aiy!',1);
    await until(()=>first.corrected==='BAY','TMP validator');
    assert.deepEqual(first.caret,[3,3]);
    await until(()=>step()==='1 / 0 / 0 / 6'&&text()==='BAY','one TMP value change');
    first.onReturnKeyPressed();
    await until(()=>step()==='1 / 1 / 1 / 6','one TMP submit');
    assert.equal(keyboard,null);
    await pressField('Plate');
    await until(()=>keyboard,'reopen TMP keyboard');
    const second=keyboard;
    assert.equal(second.initialText,'BAY');
    second.onSetSelection(0,3);
    second.onCommitText('read',1);
    await until(()=>!keyboard,'close a read-only field');
    second.onCommitText('stale',1);
    await frames(4);
    assert.equal(text(),'READ');
    assert.equal(step(),'2 / 1 / 1 / 10');
    assert.equal(opened,2);
    assert.equal(closed,2);
    assert.equal(sceneCount,1);
    bridge.spatial({slot:2,cancel:true});
    console.log(JSON.stringify({sceneCount,updates,opened,closed,changes:2,submits:1,ends:1,validations:10,readOnly:true}));
}

async function testOrbit(){
    if(state.doc.name!=='Orbit Foundry')throw Error('Run Orbit Foundry in Play Mode');
    const count=()=>state.nodes.find(n=>n.name==='Count').label.text;
    await until(()=>count()==='0 / 3','clean round');
    const visuals=state.nodes.filter(n=>n.raw.livePointer).map(n=>n.raw.livePointer);
    assert.equal(visuals.length,2);
    let localFrames=0;
    for(const d of visuals){
        const x=d.hand===2?.34:-.34;
        const frame=hand(d.hand,x,-.3,-.81,false,{ray:[-.176,-.52,-2,0,0,1]});
        // This code runs synchronously. Neither the relay nor Unity has a
        // chance to answer until the next turn of the event loop.
        for(let i=0;i<32;i++){
            const tip=x+.002*i;
            frame.joints[70]=tip;
            bridge.spatial(frame);bridge.tick(.008);
            const beam=state.map[d.beam],index=state.map[d.index];
            assert.ok(state.active(beam)&&state.active(index));
            assert.ok(Math.abs(state.world(beam).p.x-(tip+x)*.5)<.00001);
            assert.ok(Math.abs(state.world(index).p.x-tip)<.00001);
            localFrames++;
        }
        bridge.spatial({slot:d.hand,cancel:true});bridge.tick(.008);
        assert.equal(state.active(state.map[d.art]),false);
    }
    const sample=async(slot,index,held,curl=0)=>{
        const target=state.nodes.find(n=>n.name===index);
        const p=target?state.world(target).p:{x:.8,y:.1,z:0};
        bridge.spatial(hand(slot,p.x,p.y,p.z,held,{curl}));
        await delay(170);
    };
    await sample(2,null,false,24);await delay(320);
    assert.ok(state.nodes.some(n=>n.label?.text==='Hide paths'));
    bridge.spatial({slot:2,cancel:true});
    for(let i=0;i<3;i++){
        const slot=i%2+1;
        await sample(slot,'Planet '+i,false);
        await sample(slot,'Planet '+i,true);
        await sample(slot,'Dock '+i,true);
        await sample(slot,'Dock '+i,false);
        bridge.spatial({slot,cancel:true});
        await until(()=>count()===(i+1)+' / 3','matching socket '+i);
    }
    await until(()=>messages.some(([key])=>key==='foundry.complete'),'game event');
    await sample(2,'Reset',false);
    await until(()=>count()==='0 / 3','reset from direct poke');
    assert.ok(updates>sceneCount);
    console.log(JSON.stringify({encrypted:!!config.lan,sceneCount,updates,localFrames,guide:true,docked:3,reset:true,won:true}));
}
