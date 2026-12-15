import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
const read=f=>JSON.parse(readFileSync('Validation/'+f+'.json'));

test('two compile units, derived events and original text controls run as separate signed applications',()=>{
    const proof=[
        ['assembly','assembly','32 checks, virtual slots, events, boxed JSON and anchored rects'],
        ['controls-chat','controlschat','pointer focus, two synthetic keyboard edits, submits and refocus'],
        ['controls-menu','controlsmenu','four pointer clicks, selection, caption and dismiss']
    ];
    const builds=new Set();
    for(const [key,id,marker] of proof){
        const p=read('simulator/'+key);
        assert.equal(p.packageId,'dev.polyspecs.tests.'+id);
        assert.equal(p.label,key);
        assert.equal(p.runner,'Lens Studio Simulator');
        assert.equal(p.mode,'Standalone');
        assert.equal(p.errors,0);
        assert.equal(p.warningCount,0);
        assert(p.signatureVerified&&p.packageBytes>0&&p.packageBytes<=25000000);
        assert(p.checkpoints.some(x=>x.endsWith(marker+' PASS')));
        assert(p.checkpoints.some(x=>x.startsWith('60 frames |')));
        if(key.startsWith('controls-')){
            // Count actual entries and the expected interaction events. An
            // aggregate IL count also includes unrelated, stripped renderers.
            const evidence=p.checkpoints.find(x=>x.endsWith(marker+' PASS'));
            const counts=evidence.match(/(\d+)\/(\d+) text methods entered \| (.*?) \| /);
            assert(counts,'No managed execution trace');
            const [,entered,compiled,events]=counts;
            assert(+entered>0&&+entered<=+compiled&&+compiled<=p.methods);
            const observed=Object.fromEntries(events.split(', ').map(k=>k.split('=')));
            const required=key==='controls-menu'?
                {'TMP_Dropdown.Show':2,'TMP_Dropdown.CreateItem':6,'TMP_Dropdown.OnSelectItem':1,'TMP_Dropdown.Hide':2}:
                {'TMP_InputField.ActivateInputField':2,'TMP_InputField.SendOnValueChanged':2,
                 'TMP_InputField.SendOnSubmit':2,'TMP_InputField.SendOnEndEdit':2};
            required['TextMeshProUGUI.GenerateTextMesh']=1;
            for(const [name,min] of Object.entries(required))
                assert(Number.isInteger(+observed[name])&&+observed[name]>=min,key+' '+name);
        }
        builds.add(p.packageSha256);
    }
    assert.equal(builds.size,proof.length);
});

test('a UI template clones its anchored position and stretch in the destination frame',()=>{
    const s=polyScene({v:1,nodes:[
        {id:1,p:[200,300,8],q:[0,0,Math.SQRT1_2,Math.SQRT1_2],s:[2,2,2],rect:[-200,-150,400,300],ui:{size:[400,300]}},
        {id:2,parent:1,p:[-87,-158,2],rect:[-95,-80,380,80],ui:{anchor:[13,-8],size:[-20,80],
            anchorMin:[0,0],anchorMax:[1,0],pivot:[.25,1]}},
        {id:3,rect:[-175,-100,350,200],ui:{size:[350,200]}}
    ],layout:true,ui:true,canvasApi:true},[]);
    const src=s.map[2],dest=s.map[3].components.Transform;
    const copy=s.duplicate(src,[]);
    assert.deepEqual([copy.p.x,copy.p.y,copy.p.z,...copy.rect.slice(2)],[13,-8,2,-20,80]);
    s.detach(copy,s.map[1],false);
    assert.deepEqual([copy.p.x,copy.p.y,copy.p.z,...copy.rect.slice(2)],[-87,-158,2,380,80]);
    const relative=s.duplicate(src,[dest,false]),absolute=s.duplicate(src,[dest,true]);
    assert.deepEqual([relative.p.x,relative.p.y,relative.p.z,...relative.rect.slice(2)],[-74.5,-108,2,330,80]);
    const p=s.unityWorld(absolute).p;
    assert(Math.hypot(p.x-516,p.y-126,p.z-12)<.001);
    assert.deepEqual([absolute.s.x,absolute.s.y,absolute.s.z,...absolute.rect.slice(2)],[2,2,2,380,80]);
});

test('listener state can change without losing a persistent method or leaking dynamic subscriptions into a clone',()=>{
    const calls=[];
    const s=polyScene({v:1,nodes:[]},[
        (_,args)=>calls.push(['saved',...args]),(_,args)=>calls.push(['runtime',...args])
    ]);
    const obj={$type:'DerivedEvent'};
    const type='Events.UnityEvent'+String.fromCharCode(96)+'2';
    const run=(name,...args)=>s.call(type,name,obj,args);
    assert.equal(run('.ctor'),obj);
    const data=s.listeners([{name:'OnPair',state:0,method:0,args:2}]);
    obj.signals.Invoke=data;
    run('AddListener',{id:1,args:2});
    assert.equal(run('GetPersistentEventCount'),1);
    assert.equal(run('GetPersistentMethodName',0),'OnPair');
    assert.equal(run('GetPersistentListenerState',0),0);
    run('Invoke',1,'A');
    run('SetPersistentListenerState',0,2);
    run('Invoke',2,'B');
    run('RemoveAllListeners');run('Invoke',3,'C');
    assert.deepEqual(calls,[['runtime',1,'A'],['saved',2,'B'],['runtime',2,'B'],['saved',3,'C']]);
    assert.throws(()=>run('GetPersistentTarget',1),e=>e.$type==='System.ArgumentOutOfRangeException');
});

test('Event.PopEvent consumes ordered UTF-16 key records once and the copy buffer is local to a player',()=>{
    const config={v:1,nodes:[],imgui:{},eventKeys:{return:[13,10,0]},ui:true};
    const s=polyScene(config,[]),other=polyScene(config,[]);
    const call=(method,x=null,...args)=>s.call('Event',method,x,args);
    const input=call('KeyboardEvent',null,'#^g');
    assert.equal(input.keyCode,103);
    assert.equal(input.character,0);
    assert.equal(call('get_control',input),1);
    s.imgui.post(input);
    s.imgui.post(call('KeyboardEvent',null,'return'));
    s.tick(1/60);
    const output=call('.ctor');
    assert.equal(call('GetEventCount'),2);
    assert.equal(call('PopEvent',null,output),1);
    assert.equal(output.keyCode,103);
    call('Use',output);
    assert.equal(output.type,12);
    assert.equal(input.type,4);
    assert.equal(call('PopEvent',null,output),1);
    assert.equal(output.character,10);
    assert.equal(call('PopEvent',null,output),0);
    s.call('GUIUtility','set_systemCopyBuffer',null,['test']);
    assert.equal(s.call('GUIUtility','get_systemCopyBuffer',null,[]),'test');
    assert.equal(other.call('GUIUtility','get_systemCopyBuffer',null,[]),'');
});

function canvas(custom=false){
    const kind=custom?'Custom.Paint':'UI.Image';
    const slots=[{mesh:1,color:[.25,.5,.75,1],transparent:true}];
    const raw={vertices:[0,0,0,0,0,1,0,0, 0,10,0,0,0,1,0,1, 20,10,0,0,0,1,1,1, 20,0,0,0,0,1,1,0],
        indices:[0,1,2,2,3,0]};
    const s=polyScene({v:1,nodes:[{id:1,kind,rect:[0,0,20,10],parts:slots,
        ui:{ray:true,size:[20,10],ink:[1,1,1,1],customGraphic:custom}}],
        types:custom?{[kind]:{$Rebuild:0}}:{},
        graphicMeshes:true,mutableMeshes:[],ui:true,layout:true,canvasApi:true},[()=>{}],{shadowMesh:()=>raw});
    const n=s.map[1];
    return {s,n,call:(name,...args)=>s.call('CanvasRenderer',name,n.components.CanvasRenderer,args)};
}

test('CanvasRenderer snapshots outlive an author mesh, with stable identity up to replacement or clear',()=>{
    const {call,n,s}=canvas();
    const first=call('GetMesh');
    assert.equal(first.vertexCount,4);
    assert.equal(call('GetMesh'),first);
    assert.deepEqual(first.parts[0].indices,[0,1,2,2,3,0]);
    assert.equal(first.vertices[1].y,10);
    assert.equal(first.uv[2].x,1);
    assert.equal(first.colors[2].g,.5);
    const input=s.meshes.clone(first);
    call('SetMesh',input);
    const next=call('GetMesh');
    assert.equal(first.$dead,true);
    assert.equal(next.name,'');
    assert.notEqual(next,input);
    input.vertices[1].y=33;
    input.colors[2].g=1;
    input.parts[0].indices.length=0;
    s.meshes.destroy(input);
    assert.equal(call('GetMesh'),next);
    assert.equal(next.vertices[1].y,10);
    assert.equal(next.colors[2].g,.5);
    assert.deepEqual(n.parts[0].picture.indices,[0,1,2,2,3,0]);
    call('SetMesh',next);
    assert.equal(next.$dead,true);
    const latest=call('GetMesh');
    assert.equal(latest.vertexCount,4);
    call('Clear');
    assert.equal(latest.$dead,true);
    assert.equal(call('GetMesh'),null);
    assert.equal(n.parts[0].picture.indices.length,0);
});

test('an empty managed Rebuild cannot leak the material placeholder into rendering or readback',()=>{
    const {call,n,s}=canvas(true);
    s.ui.refresh();
    assert.equal(call('GetMesh'),null);
    assert.equal(n.parts[0].picture.indices.length,0);
    assert.equal(n.parts[0].picture.vertices.length,0);
});

test('adding a RectTransform retains the old local vector as the anchor position, including depth',()=>{
    const s=polyScene({v:1,nodes:[
        {id:1,rect:[-42,-64,140,80],ui:{size:[140,80],pivot:[.3,.8]}},
        {id:2,p:[3,-7.5,4]},{id:3,p:[3,-7.5,4],parent:1}
    ],layout:true,ui:true,canvasApi:true,graphicMeshes:true},[]);
    // Recorded in Unity 6000.2.6f2 for a root and a non-centered parent.
    for(const [id,xy] of [[2,[3,-7.5]],[3,[31,-31.5]]]){
        const n=s.map[id],rect=s.call('GameObject','AddComponent',n.components.GameObject,[],'RectTransform');
        const call=(name,...args)=>s.call('RectTransform',name,rect,args);
        assert.equal(rect,n.components.Transform);
        for(const size of [100,101]){
            if(size!==100)call('set_sizeDelta',{x:size,y:size});
            const pos=call('get_anchoredPosition3D');
            assert.deepEqual([pos.x,pos.y,pos.z],[3,-7.5,4]);
            assert.deepEqual([n.p.x,n.p.y,n.p.z],[...xy,4]);
            assert.deepEqual(Array.from(n.rect),[-size/2,-size/2,size,size]);
        }
    }
});

function customGraphic(geometry,material){
    const kind='Custom.Brush',changes=[];
    const s=polyScene({v:1,nodes:[{id:1,kind,rect:[-10,-5,20,10],
        scripts:[{type:kind,enabled:true,fields:{},extension:'UI.Graphic'}],
        parts:[{mesh:1,color:[1,1,1,1],transparent:true}],
        ui:{ray:true,size:[20,10],ink:[1,1,1,1],customGraphic:true}}],
        types:{[kind]:{$UpdateGeometry:0,$UpdateMaterial:1}},
        graphicMeshes:true,mutableMeshes:[],ui:true,layout:true,canvasApi:true,screen:{width:640,height:480}},
        [(scene,[x])=>{changes.push('geometry');geometry?.(scene,x)},
            (scene,[x])=>{changes.push('material');material?.(scene,x)}]);
    const n=s.map[1],script=n.scripts[0];
    return {s,n,changes,dirty:op=>s.call('UI.Graphic',op,script,[]),
        mesh:()=>s.call('CanvasRenderer','GetMesh',n.components.CanvasRenderer,[])};
}

test('a Graphic may override UpdateGeometry with no upload, without inheriting a quad',()=>{
    const {s,n,changes,dirty,mesh}=customGraphic();
    s.tick(1/60);
    assert.deepEqual(changes,['geometry','material']);
    assert.equal(mesh(),null);
    assert.equal(n.parts[0].picture.vertices.length,0);
    dirty('SetMaterialDirty');dirty('SetMaterialDirty');
    s.tick(1/60);
    assert.deepEqual(changes,['geometry','material','material']);
    dirty('SetVerticesDirty');dirty('SetVerticesDirty');
    s.tick(1/60);
    assert.deepEqual(changes,['geometry','material','material','geometry']);
    assert.equal(mesh(),null);
});

test('an UpdateGeometry override can call base to populate a Graphic normally',()=>{
    const {s,changes,mesh}=customGraphic((scene,x)=>scene.call('UI.Graphic','UpdateGeometry',x,[]));
    s.tick(1/60);
    assert.deepEqual(changes,['geometry','material']);
    assert.equal(mesh().vertexCount,4);
    s.tick(1/60);
    assert.equal(changes.length,2);
});
