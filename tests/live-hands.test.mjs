import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {pkg,play,polyMath,polyScene} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

const M=polyMath();
const {v,ar,len,sub}=M;
const close=(a,b)=>assert.ok(len(sub(a,b))<.00001,JSON.stringify([a,b]));
const live=['liveHands','live'].map(file=>readFileSync(pkg+'/Runtime~/'+file+'.js','utf8')).join('\n');
// Mirror the visual descriptors from the same serialized components. The real
// Unity exporter and its instance IDs are checked in tools/live-check.mjs.
function document(name='orbit-foundry'){
    const app=play(name);
    const doc=structuredClone(app.doc);
    const id=c=>c?.$node?.id||0;
    for(const node of doc.nodes){
        delete node.scripts;delete node.clip;
        const scripts=app.state.map[node.id].scripts;
        const p=scripts.find(x=>x.$type.endsWith('.SpecsPointerVisual'));
        if(p){
            const d=node.livePointer={hand:p.interactor.config.source,depth:p.idleDepth,width:p.beamWidth,diameter:p.diameter,
                drawBeam:p.showBeam,drawRing:p.showRing,drawTips:p.showFingertips};
            for(const key of ['interactor','art','beam','view','dot','index','thumb','reticle','ring'])d[key]=id(p[key]);
            for(const key of ['idle','hover','pressed','rayIdle','rayHover','rayPressed'])d[key]=ar(p[key].color);
        }
        const h=scripts.find(x=>x.$type.endsWith('.SpecsHandVisual'));
        if(h)node.liveHand={hand:h.handedness,width:h.thickness,joints:h.joints.map(id),bones:h.bones.map(id),
            measured:ar(h.measured.color),estimated:ar(h.inferred.color),drawJoints:true,drawBones:true,drawEstimates:true};
    }
    for(const key of ['types','init','symbols','assets','statics'])delete doc[key];
    return doc;
}
function client(name,studio=false,transform=null){
    const doc=document(name),sent=[],logs=[],renders=[];
    if(transform)transform(doc);
    const socket={readyState:1,send:data=>sent.push(JSON.parse(data)),close(){this.readyState=3}};
    const scene={createSceneObject:()=>({setParent(){},getTransform:()=>({setLocalPosition(){}}),createComponent:()=>({textFill:{}}),destroy(){}})};
    const factory=runInNewContext(live+'\npolyLive',{polyMath,vec3:class{},vec4:class{},HorizontalAlignment:{},VerticalAlignment:{},
        global:{scene,deviceInfoSystem:{isEditor:()=>studio,isSpectacles:()=>true}},script:{getSceneObject(){}},isNull:()=>false,
        require:()=>({createWebSocket:()=>socket})});
    let state,seq=0,epoch=1;
    const bridge=factory({endpoint:'ws://127.0.0.1',key:'test'},(d,p)=>{
        return state=polyScene(d,p,{sync(s){
            const r=s.nodes.find(n=>n.raw.livePointer?.hand===2)?.raw.livePointer;
            if(r)renders.push(s.active(s.map[r.beam])?s.world(s.map[r.beam]).p.x:null);
        }});
    },s=>logs.push(s),()=>{});
    const receive=msg=>socket.onmessage({data:JSON.stringify({v:1,...msg})});
    socket.onopen();receive({t:'ready',report:true});
    const mount=(e=1)=>{seq=0;epoch=e;receive({t:'chunk',e,i:0,n:1,data:JSON.stringify(doc)});assert.ok(state,logs.join('\n'))};
    mount();
    const change=(id,pos=v(),settings=null,on=true)=>[id,ar(pos),[0,0,0,1],[1,1,1],on,true,null,null,null,null,0,false,false,false,null,null,null,settings];
    const delta=(...changes)=>receive({t:'frame',s:++seq,e:epoch,changes});
    const frame=(...hands)=>{for(const data of hands)bridge.spatial(data);bridge.tick(1/60)};
    const pointer=slot=>state.nodes.find(n=>n.raw.livePointer?.hand===slot).raw.livePointer;
    return {get state(){return state},bridge,frame,receive,change,delta,mount,sent,logs,renders,pointer,socket};
}
const aim=(slot,x,held=false)=>hand(slot,x,-.32,-.86,held,{ray:[-.176,-.52,-2,0,0,1]});
test('Both hands move before the relay responds. Coalesced stale frames never reach the renderer',()=>{
    const c=client();
    const right=c.pointer(2),left=c.pointer(1),s=c.state;
    assert.equal(c.sent[0].client,'specs');
    assert.deepEqual(c.sent[1],{t:'mounted',e:1,v:1});
    assert.equal(s.nodes.some(n=>n.scripts.length),false);
    const count=s.nodes.find(n=>n.name==='Count').label.text;
    for(let f=0;f<80;f++){
        const x=.33+f*.001;
        const stale=v(-1,1,1);
        c.delta(c.change(right.beam,stale),c.change(left.index,stale));
        c.delta(c.change(right.index,stale),c.change(right.art,v(),null,false));
        const before=c.renders.length;
        c.frame(aim(2,x),aim(1,-x));
        assert.equal(c.renders.length,before+1);
        assert.equal(c.renders.at(-1),x);
        close(s.world(s.map[left.index]).p,v(-x,-.32,-.86));
        close(s.world(s.map[right.reticle]).p,v(-.17556,-.5187,-.0343025));
        assert.equal(s.nodes.find(n=>n.name==='Count').label.text,count);
    }
    c.frame({slot:1,cancel:true});
    assert.equal(s.active(s.map[left.art]),false);
    assert.equal(s.active(s.map[right.art]),true);
    c.delta(c.change(left.art));c.frame();
    assert.equal(s.active(s.map[left.art]),false);
    c.socket.onclose({code:1006});
    assert.equal(s.active(s.map[right.art]),false);
    const before=c.sent.length;c.frame(aim(1,.45,true));
    assert.equal(c.sent.length,before);
});
test('A nearby poke suppresses the beam, the ring uses contact color, and aim-only input never invents landmarks',()=>{
    const c=client('orbit-foundry',true),s=c.state,d=c.pointer(2),active=id=>s.active(s.map[id]);
    assert.equal(c.sent[0].client,'studio');
    c.frame(aim(2,.5));
    assert.deepEqual([...ar(s.map[d.ring].parts[0].color)],[...d.hover]);
    const near=z=>c.frame(hand(2,-.176,-.52,z,false,{ray:[-.176,-.52,-2,0,0,1]}));
    near(-.096);assert.ok(!active(d.beam)&&active(d.reticle));
    near(-.032);assert.deepEqual([...ar(s.map[d.ring].parts[0].color)],[...d.pressed]);
    near(-.06);assert.deepEqual([...ar(s.map[d.ring].parts[0].color)],[...d.pressed]);
    near(-.096);assert.deepEqual([...ar(s.map[d.ring].parts[0].color)],[...d.hover]);
    c.frame({...aim(2,.4),mask:0,joints:[]});
    assert.ok(active(d.reticle)&&!active(d.beam)&&!active(d.index)&&!active(d.thumb));
    const owner=s.nodes.find(n=>n.raw.livePointer===d);
    c.delta(c.change(owner.id,v(),[true,false,true,false,d.diameter,d.width,d.depth]));
    c.frame(aim(2,.28));
    assert.ok(active(d.reticle)&&!active(d.beam)&&!active(d.index)&&!active(d.thumb));
    c.delta(c.change(owner.id,v(),[false,true,true,true,d.diameter,d.width,d.depth]));
    c.frame(aim(2,.28));assert.ok(!active(d.art));
});
test('A far grab keeps reach while the hand moves. A missed sequence hides art and requests a fresh scene',()=>{
    const c=client(),s=c.state,d=c.pointer(2);
    c.frame(aim(2,.38,true));
    const prior=s.world(s.map[d.reticle]).p;
    c.frame({...aim(2,.32,true),ray:[1.2,.9,-2,0,0,1]});
    const now=s.world(s.map[d.reticle]).p;
    assert.ok(now.x>1&&Math.abs(prior.z-now.z)<.00001);
    c.receive({t:'frame',s:8,e:1,changes:[]});
    assert.equal(c.sent.at(-1).t,'resync');
    assert.equal(s.active(s.map[d.art]),false);
    c.mount(2);c.frame(aim(1,-.42));
    assert.equal(c.state.active(c.state.map[c.pointer(1).beam]),true);
    c.receive({t:'idle'});assert.equal(c.state.active(c.state.map[c.pointer(1).art]),false);
});
test('Live XR Hands skeleton uses measured tips, suppresses missing links, respects flags and hides canceled hands',()=>{
    const c=client('signal-garden'),s=c.state;
    const n=s.nodes.find(x=>x.raw.liveHand?.hand===2),d=n.raw.liveHand;
    const active=id=>s.active(s.map[id]);
    const p=hand(2,.21,-.2,-.5);
    c.frame(p);
    assert.ok(d.joints.every(active)&&active(d.bones[9]));
    close(s.world(s.map[d.joints[10]]).p,v(.21,-.2,-.5));
    c.frame({...p,mask:p.mask^(1<<9)});
    assert.ok(!active(d.joints[9])&&!active(d.bones[8])&&!active(d.bones[9]));
    c.delta(c.change(n.id,v(),[true,true,true,false,.9]));c.frame(p);
    assert.ok(active(d.joints[0])&&!active(d.joints[1]));
    c.frame({slot:2,cancel:true});
    assert.ok(!d.joints.some(active)&&!d.bones.some(active));
});
test('Wire rounding stays within 0.5 micro-units and leaves full precision available to the local pointer',()=>{
    const c=client(),d=c.pointer(2),p=aim(2,.33295317865473,true);
    const original=p.joints.slice();
    c.frame(p);const payload=c.sent.at(-1);
    assert.equal(payload.t,'spatial');
    assert.ok(payload.joints.every((x,i)=>Math.abs(original[i]-x)<=.000000501));
    assert.deepEqual(p.joints,original);
    assert.equal(c.state.world(c.state.map[d.index]).p.x,original[70]);
});
test('Live graphics mirror separate CanvasRenderer tints, masks, hit flags and group changes',()=>{
    const c=client('beacon-atlas',true,doc=>{
        for(const n of doc.nodes)if(n.ui){
            delete n.ui.control;delete n.ui.scroll;
            if(n.name==='Chart')n.ui.group={alpha:1,enabled:true,blocks:true,ignore:false,interact:true};
        }
        delete doc.keyboard;delete doc.scroll;
    });
    const {state:s}=c,node=s.find('Station Fern'),chart=s.find('Chart'),view=s.find('View');
    const change=(n,tint,flags,padding=null,hitPadding=null)=>{
        const row=c.change(n.id,n.p);row[3]=ar(n.s);row[2]=ar(n.q);
        row[15]=[...n.rect,1,.5,true,tint,flags,padding,hitPadding];
        return row;
    };
    const color=node.parts[0].color;
    c.delta(change(node,[.6,.7,.8,.9],192,null,[4,3,-2,-1]),change(chart,[1,1,1,1],65),change(view,null,16,[0,2,3,4]));
    c.frame();
    assert.equal(node.ui.ray,true);
    assert.equal(node.ui.maskable,false);
    assert.deepEqual(Array.from(node.ui.hitPadding),[4,3,-2,-1]);
    assert.equal(chart.ui.group.blocks,false);
    assert.equal(chart.ui.group.interact,false);
    assert.equal(view.ui.mask.component.$enabled,true);
    assert.deepEqual(Array.from(view.ui.mask.padding),[0,2,3,4]);
    assert.ok(Math.abs(node.parts[0].displayColor.r-.6*color.r)<1e-6);
    assert.ok(Math.abs(node.parts[0].displayColor.a-.45*color.a)<1e-6);
    c.delta(change(node,[1,1,1,1],320));
    c.frame();
    assert.equal(node.ui.hitPadding,null);
    assert.equal(node.ui.cull,true);
    assert.equal(node.parts[0].displayColor.a,0);
    c.delta(change(node,[1,1,1,1],0),change(chart,[1,1,1,1],78),change(view,null,0));
    c.frame();
    assert.equal(node.ui.ray,false);assert.equal(node.ui.maskable,true);assert.equal(node.ui.cull,false);
    assert.equal(view.ui.mask.component.$enabled,false);
    assert.equal(chart.components.CanvasGroup.$enabled,false);
    assert.equal(chart.ui.group.ignore,true);
    assert.equal(node.parts[0].displayColor.a,color.a);
    c.bridge.close();
});

test('Image deltas change sprite, borders, pivot, fill and scale without replacing the mounted scene',()=>{
    const c=client('../Validation/Fixtures/pictures',true,doc=>{
        for(const n of doc.nodes)if(n.ui)delete n.ui.control;
    });
    const s=c.state,panel=s.find('Profile'),board=s.find('Pictures');
    const {badge,trim}=Object.fromEntries(s.visual.sprites.map(x=>[x.name.toLowerCase(),x.index]));
    const mesh=()=>panel.parts[0].picture;
    function push(id,shape,flags,fill=1){
        const row=c.change(panel.id,panel.p);
        row[15]=[-18,-14,36,28,fill,1,true,null,64,null,null,[id,shape,4,0,flags,1,.5,.5]];
        c.delta(row);c.frame();
        assert.equal(c.state,s);
    }
    push(badge,3,3,.625);
    assert.equal(mesh().indices.length,15);
    const first=mesh();
    push(badge,3,3,.625);
    assert.equal(mesh(),first);
    push(badge,3,3,0);
    assert.equal(mesh().indices.length,0);
    push(trim,1,1);
    assert.equal(mesh().indices.length,48);
    assert.equal(panel.ui.sprite,trim);
    assert.equal(panel.ui.pivot.x,.5);
    const b=mesh();
    const row=c.change(board.id,board.p);
    row[15]=[...board.rect,1,1,true,null,64,null,null,null,200];
    c.delta(row);c.frame();
    assert.notEqual(mesh(),b);
    assert.equal(board.ui.referencePixels,200);
    push(trim,2,3);
    assert(mesh().indices.length>=54);
    push(badge,0,7);
    assert.equal(mesh().indices.length,6);
    assert.equal(c.sent.filter(r=>r.t==='mounted').length,1);
    c.bridge.close();
});

test('A live game screen sends a complete camera-space ray to the relay without stage-space joints',()=>{
    const host=client('glasswing',true,doc=>{doc.remoteTouches=true});
    const ray=[0,1,-3,0.6,0,0.8];
    const input=(slot,x,held)=>({slot,mode:slot?1:0,x,y:.5,held,id:0,screenDirect:slot===2,ray:[...ray],point:[1.2,1,-1.4],strength:+held});
    host.frame(input(1,.1,true),input(2,.8,true));
    host.frame(input(1,.3,true),input(2,.8,false));
    host.frame({slot:1,cancel:true},input(0,.4,true));
    host.frame(input(0,.4,false));
    const touches=host.sent.filter(p=>p.t==='touches').flatMap(msg=>msg.rows);
    assert.deepEqual(touches.map(([slot,x,y,held,,cancel])=>[slot,x,held,cancel]),[
        [1,.1,true,false],[2,.8,true,false],[1,.3,true,false],[2,.8,false,false],[1,0,false,true],
        [0,.4,true,false],[0,.4,false,false]
    ]);
    const hands=host.sent.filter(p=>p.t==='spatial'&&!p.cancel);
    assert.equal(hands.length,6);
    for(const item of hands){
        assert.equal(item.rotation?.length,4);
        close(M.rotate(M.vec(item.rotation),M.v(0,0,1)),M.vec(ray.slice(3)));
        assert.deepEqual(item.ray,ray);
        if(item.slot)assert.deepEqual([item.mask,item.estimated,item.joints],[0,0,[]]);
    }
});
