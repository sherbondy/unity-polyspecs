import test from 'node:test';
import assert from 'node:assert/strict';
import {play,polyMath,polyClipMesh,polyScene,decode} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

const M=polyMath();
function atlas(){
    const keyboards=[],updates=[];
    let closed=0;
    const app=play('beacon-atlas',new Map(),{keyboard:field=>{
        keyboards.push(field);return {close(){closed++},update:(...values)=>updates.push(values)};
    }});
    const {state:s,tick,script,doc}=app;
    tick(2);
    const g=script('BeaconAtlas');
    const camera=s.component(s.map[doc.camera],'Camera');
    const send=(msg,dt=1/60)=>{s.spatial.update(msg);tick(1,dt)};
    const at=n=>s.world(n.$node||n).p;
    function aim(p,held=false,slot=2){
        const o=at(camera),r=M.sub(p,o);
        const uv=s.call('Camera','WorldToViewportPoint',camera,[p]);
        send({slot,x:uv.x,y:uv.y,held,ray:[o.x,o.y,o.z,r.x,r.y,r.z]});
    }
    function direct(p,d,slot=1){
        send(hand(slot,p.x,p.y,p.z-d,false,{ray:[0,0,-2,0,1,0]}));
    }
    function click(n){const p=at(n);aim(p);aim(p,true);aim(p)}
    function poke(n){const p=at(n);direct(p,.05);direct(p,0);direct(p,.05)}
    function call(c,name,...args){return s.call(c.$type,name,c,args)}
    return {...app,s,g,at,aim,click,poke,direct,send,call,keyboards,updates,get closed(){return closed}};
}

test('Beacon Atlas follows a real exported uGUI row, keyboard edit, submit and replay',()=>{
    const app=atlas(),{g,s,click,poke,keyboards,updates,tick,call}=app;
    const {entry,chart}=g;
    assert.equal(s.find('Station Reef').ui.draw[4],0);
    click(s.find('Station Delta'));assert.equal(entry.value,'RIV');
    click(g.send);assert.equal(g.misses,1);
    poke(entry);
    assert.equal(keyboards.length,1);
    assert.equal(keyboards[0].text,'RIV');assert.equal(keyboards[0].focus,3);
    assert.equal(call(entry,'get_isFocused'),1);
    keyboards[0].change('l-eF');tick();
    assert.deepEqual(updates.at(-1),['leF',3,3]);
    assert.equal(call(entry,'get_text'),'leF');
    assert.equal(call(entry,'get_textComponent').$node.label.text,'leF');
    assert.equal(call(entry,'get_placeholder').$node.visible,false);
    keyboards[0].submit();keyboards[0].dismiss();tick();
    assert.equal(app.closed,1);assert.equal(g.linked,1);assert.equal(g.prompt.$node.label.text,'Find   Reef');
    assert.equal(call(entry,'get_isFocused'),0);
    assert.equal(call(entry,'get_placeholder').$node.visible,true);
    call(chart,'set_verticalNormalizedPosition',0);tick();
    assert.equal(s.find('Station Reef').ui.draw[4],1);
    assert.equal(s.find('Station Delta').ui.draw[4],0);
    assert.equal(call(chart,'get_verticalScrollbar').value,0);
    poke(s.find('Station Reef'));assert.equal(entry.value,'BAY');
    click(g.send);assert.equal(g.linked,2);
    click(s.find('Station Juniper'));poke(g.send);
    assert.equal(g.linked,3);assert.equal(+g.complete,1);
    click(g.send);assert.equal(g.linked,0);
    assert.equal(call(chart,'get_verticalNormalizedPosition'),1);
});

test('uGUI 2.7 applies InputField limits after rejecting invalid programmatic characters',()=>{
    for(const version of [undefined,20,27]){
        const {g,s,call}=atlas();
        // An unversioned export uses the original limit behavior.
        if(version===undefined)delete s.doc.ugui;
        else s.doc.ugui=version;
        const modern=version===27;
        call(g.entry,'set_text','L*EF');
        assert.equal(g.entry.value,modern?'LEF':'LE');
        call(g.entry,'SetTextWithoutNotify','**A#B1*2345');
        assert.equal(g.entry.value,modern?'AB1':'A');
    }
});

test('Field sessions cancel stale input, including callbacks queued around a focus switch',()=>{
    const app=atlas(),{g,s,click,keyboards,tick,call}=app,c=g.entry;
    click(c);const first=keyboards[0];
    first.change('ABC');tick();assert.equal(c.value,'ABC');
    first.submit();call(c,'DeactivateInputField');first.change('LEF');
    call(c,'ActivateInputField');tick();
    assert.equal(g.linked,0);assert.equal(g.misses,0);assert.equal(c.value,'ABC');
    first.submit();first.dismiss();tick();
    assert.equal(call(c,'get_isFocused'),1);
    call(c,'set_readOnly',true);
    assert.equal(call(c,'get_isFocused'),0);
    call(c,'ActivateInputField');assert.equal(keyboards.length,2);
    call(c,'set_readOnly',false);call(c,'ActivateInputField');
    s.pause(true);keyboards[2].change('LEF');s.pause(false);tick();
    assert.equal(c.value,'ABC');assert.equal(app.closed,3);
    click(c);s.dispose(c.$node);keyboards[3].submit();tick();
    assert.equal(app.closed,4);assert.equal(g.linked,0);
});

test('Direct and far dragging in a tilted viewport cancel row clicks and update the thumb',()=>{
    for(const directMode of [false,true]){
        const {g,s,call,direct,aim,at,tick}=atlas(),c=g.chart;
        const panel=s.find('Field terminal');
        panel.q=directMode?M.euler(0,0,-21):M.euler(-14,17,26);
        panel.s=M.v(.00118,.00118,.00118);
        const view=s.map[c.viewport],origin=at(view),axis=M.rotate(panel.q,M.v(0,1));
        const point=d=>M.add(origin,M.scale(axis,d));
        const start=point(-.265);
        if(directMode){direct(start,.05);direct(start,0)}
        else{aim(start);aim(start,true)}
        let partial=0;
        for(let i=0;i<=20;i++){
            const here=point(-.265+i*.027);
            if(directMode)direct(here,.003);else aim(here,true);
            if(s.nodes.some(n=>n.ui?.planes?.length&&n.ui.draw[4]))partial++;
        }
        if(directMode)direct(point(.275),.06);else aim(point(.275),false);
        tick(2);
        assert.ok(partial>8,String(partial));
        assert.equal(g.entry.value,'');assert.equal(call(c,'get_verticalNormalizedPosition'),0);
        assert.equal(call(c,'get_verticalScrollbar').value,0);
        const row=s.find('Station Cinder'),p=at(row);
        const hit=s.ui.hit({origin:M.v(0,0,-2.15),direction:M.unit(M.sub(p,M.v(0,0,-2.15)))},null,10,-1);
        assert.notEqual(hit?.n,row);
        assert.equal(row.ui.draw[4],0);
        call(call(c,'get_verticalScrollbar'),'set_value',.45);tick();
        assert.ok(Math.abs(call(c,'get_verticalNormalizedPosition')-.45)<.0001);
    }
});

test('Lost tracking during a drag stops inertia and never activates the captured row',()=>{
    const {g,aim,send,call,at,s,tick}=atlas();
    const p=at(s.find('Station Fern'));
    aim(p);aim(p,true);aim({...p,y:p.y+.08},true);
    const fraction=call(g.chart,'get_verticalNormalizedPosition');
    assert.ok(fraction>.01&&fraction<.99);
    send({slot:2,cancel:true});tick(50);
    assert.equal(call(g.chart,'get_verticalNormalizedPosition'),fraction);
    assert.equal(g.entry.value,'');
    assert.equal(s.ui.slots[2].scroll,null);
});

test('Nested masks clip visuals and reject hits, including padding and visibility updates',()=>{
    const {s,g,call,tick,at}=atlas();
    const filter=s.component(s.map[g.chart.viewport],'UI.RectMask2D');
    const bar=s.find('Station Delta'),point=at(bar);
    const pixel=()=>s.ui.hit(null,point,.01,-1);
    assert.equal(pixel().n,bar);
    call(filter,'set_padding',M.q(0,0,0,182));tick();
    assert.notEqual(pixel()?.n,bar);assert.ok(bar.ui.planes.length);
    const source=decode(s.doc.meshes[bar.parts[0].mesh]);
    const strip=polyClipMesh(source,bar.ui.planes);
    assert.ok(strip.indices.length&&strip.vertices.length);
    const a=s.makeNode({name:'Inner',parent:g.chart.content,rect:[-20,-10,40,20],
        p:[0,-190,0],ui:{mask:{enabled:true,rectOnly:true,show:false}}});
    const child=s.makeNode({parent:a.id,p:[0,0,0],rect:[-32,-32,64,64],kind:'UI.Image',
        ui:{ray:true},parts:[{color:[1,1,1,1]}]});
    tick();assert.ok(child.ui.planes.length>=12);
    assert.equal(s.ui.hit(null,at(a),.01,-1)?.n,child);
    assert.notEqual(s.ui.hit(null,{...at(a),x:at(a).x+.025},.01,-1)?.n,child);
    s.call('Behaviour','set_enabled',filter,[false]);tick();
    assert.equal(pixel().n,bar);assert.equal(bar.ui.planes,null);
});

test('Split triangles retain UVs and winding on all four viewport edges',()=>{
    const source={vertices:[0,0,0,0,0,1,0,0, 1,0,0,0,0,1,1,0, 1,1,0,0,0,1,1,1, 0,1,0,0,0,1,0,1],indices:[0,1,2,0,2,3]};
    for(let t=0;t<50;t++){
        const x=.005+t*.008,y=.2,x2=.87,y2=.93;
        const m=polyClipMesh(source,[1,0,-x,-1,0,x2,0,1,-y,0,-1,y2]);
        const get=k=>m.vertices.slice(k*8,k*8+8);
        let area=0;
        for(let i=0;i<m.indices.length;i+=3){
            const [a,b,c]=m.indices.slice(i,i+3).map(get);
            for(const p of [a,b,c]){
                assert.ok(p[0]>=x-1e-8&&p[1]>=y-1e-8&&p[0]<=x2+1e-8&&p[1]<=y2+1e-8);
                assert.equal(p[0],p[6]);assert.equal(p[1],p[7]);
            }
            const triangle=((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/2;
            assert.ok(triangle>=-1e-8);area+=triangle;
        }
        assert.ok(Math.abs(area-(x2-x)*(y2-y))<1e-7);
    }
    assert.equal(polyClipMesh(source,[1,0,-2]),null);
    assert.equal(source.vertices.length,32);
});

test('portable uGUI field applies character limits to assignments and typing, preserving paired Unicode',()=>{
    let keyboard;
    const events=[],names=['onSelect','onValueChanged','onSubmit','onEndEdit','onDeselect'];
    const callbacks=Object.fromEntries(names.map((name,method)=>[name,[{method,args:1,target:null}]]));
    const s=polyScene({v:1,ui:true,keyboard:true,nodes:[
        {id:1,ui:{control:{type:'UI.InputField',interactable:true,
            edit:{text:'',label:2,mask:'*',limit:3,validation:'None',selectAll:true},events:callbacks}}},
        {id:2,parent:1,kind:'UI.Text',label:{text:'',size:20,color:[1,1,1,1]},ui:{ray:false}}
    ]},names.map(name=>(S,args)=>events.push([name,args[0]])),{keyboard:k=>{keyboard=k}});
    const field=s.map[1].control;
    const call=(n,...args)=>s.call(field.$type,n,field,args);
    call('SetTextWithoutNotify','abcd');assert.equal(call('get_text'),'abc');
    call('ActivateInputField');assert.equal(keyboard.secure,true);assert.equal(keyboard.focus,3);
    keyboard.change('wx🚀',4,4);s.tick(.03);
    assert.equal(field.value,'wx');
    keyboard.change('a🚀');s.tick(.03);assert.equal(field.value,'a🚀');
    assert.equal(s.map[2].label.text,'***');
    call('set_caretPosition',2);assert.equal(call('get_caretPosition'),1);
    keyboard.submit();keyboard.submit();s.tick(.03);
    assert.deepEqual(events.map(x=>x[0]),['onSelect','onValueChanged','onValueChanged','onSubmit','onEndEdit','onDeselect']);
    assert.equal(events.at(-1)[1],'a🚀');
});

test('XRI scroll axis routes to the closest ScrollRect with module sensitivity, respects clamping and stops on exit',()=>{
    const {s,g,aim,at,tick,call}=atlas(),c=g.chart;
    s.doc.xr.trackedScrollDeltaMultiplier=8;
    call(c,'set_verticalNormalizedPosition',.5);call(c,'set_scrollSensitivity',3);call(c,'set_movementType',2);tick();
    const point=at(s.map[c.viewport]),content=s.map[c.content];
    aim(point);
    const slot=s.ui.slots[2],reader={inputSourceMode:4,manualValue:M.v2(0,1)};
    slot.owner.uiScrollInput=reader;s.readers={read:r=>r.manualValue,direct(){}};
    const start=content.p.y;
    aim(point);assert.equal(slot.data.scrollDelta.y,8);assert.equal(content.p.y,start-24);
    reader.manualValue=M.v2(0,-100);aim(point);
    assert.equal(call(c,'get_verticalNormalizedPosition'),0);
    reader.manualValue=M.v2(0,1);aim(M.v(3,2,0));tick();
    assert.equal(call(c,'get_verticalNormalizedPosition'),0);assert.equal(g.entry.value,'');
});
