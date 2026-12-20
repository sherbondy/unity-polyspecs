import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),ui='UIElements.',span=ui+'MinMaxSlider',single=ui+'BaseSlider`1';
function rig(kind='MinMaxSlider',options={}){
    const methods=[],events=[],sessions=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,keyboard:true,editFields:true,panelRanges:true,
        toolkit:{graphic:{mesh:'unit'}},xr:{hands:true},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[{type:ui+kind,rect:[40,80,400,60],low:0,high:100,
                value:kind==='MinMaxSlider'?[20,80]:20,ignore:true,...options}]}}}}]},methods,
        {keyboard:request=>{sessions.push(request);return {close(){},update(){}}}});
    const panel=s.map[1].document.panel,[el]=panel.root.children;
    const tick=()=>s.tick(1/60);
    const run=(name,...args)=>s.call(kind==='MinMaxSlider'?span:single,name,el,args);
    const id=methods.push((_,[e])=>events.push([e.previousValue,e.newValue]))-1;
    s.call(ui+'CallbackEventHandler','RegisterCallback',el,[{id,args:1},0],ui+'ChangeEvent`1',ui+'EventCallback`1');
    function aim(t,held=true,slot=2,tip=null,n=el.track){
        const w=s.world(n);
        const off=el.raw.vertical?M.v(0,(t-.5)*n.rect[3]):M.v((t-.5)*n.rect[2],0);
        const p=s.project(n,off),normal=M.rotate(w.q,M.v(0,0,1)),origin=M.sub(p,M.scale(normal,.4));
        const data={slot,mode:1,x:.5,y:.5,held,strength:+held,ray:[...M.ar(origin),...M.ar(normal)]};
        if(tip!=null){
            data.joints=Array(182).fill(0);data.mask=1<<10;
            data.joints.splice(70,7,p.x,p.y,p.z-tip,0,0,0,1);
        }
        s.spatial.update(data);tick();
    }
    tick();
    return {s,el,run,aim,tick,events,sessions};
}
const coords=p=>[p.x,p.y];
test('Range setters clamp crossed pairs and reject impossible limits before committing',()=>{
    const {el,run,events,tick}=rig();
    const sample=()=>coords(run('get_value'));
    assert.deepEqual(sample(),[20,80]);
    run('set_minValue',90);
    assert.deepEqual(sample(),[80,90]);
    run('set_highLimit',70);
    assert.deepEqual(sample(),[70,70]);
    assert.throws(()=>run('set_lowLimit',90),/lowLimit/);
    assert.equal(run('get_lowLimit'),0);
    run('SetValueWithoutNotify',M.v2(-5,37));
    assert.deepEqual(sample(),[0,37]);tick();
    assert.equal(events.length,2);
    assert.deepEqual(coords(events[0][0]),[20,80]);
    assert.equal(el.barFill.on,true);
});
test('Two ray pointers drag opposite thumbs without sharing a drag origin',()=>{
    const {el,aim,events}=rig();
    aim(.2,true,1);aim(.8,true,2);
    aim(.36,true,1);aim(.67,true,2);
    assert.deepEqual(coords(el.value),[36,67]);
    aim(.95,true,1);
    assert.deepEqual(coords(el.value),[67,67]);
    aim(.95,false,1);aim(.85,true,2);aim(.85,false,2);
    assert.deepEqual(coords(el.value),[67,85]);
    assert(events.length>=4);
});
test('Grabbing the center translates the interval, preserves its width and clamps at either end',()=>{
    const {el,aim}=rig();
    aim(.5);aim(.6);assert.deepEqual(coords(el.value),[30,90]);
    aim(.95);assert.deepEqual(coords(el.value),[40,100]);
    aim(.05);assert.deepEqual(coords(el.value),[0,60]);
    aim(.05,false);
    aim(.76);aim(.76,false);
    assert.deepEqual(coords(el.value),[0,76]);
});
test('Inversion, descending bounds and integer page increments share a physical track',()=>{
    const {el,aim,run,tick}=rig('SliderInt',{low:20,high:0,value:12,inverted:true,fill:true});
    assert.equal(run('get_range'),20);
    assert.equal(run('get_inverted'),1);
    aim(.1);aim(.1,false);
    assert.equal(el.value,2);
    run('set_pageSize',2.6);run('set_fill',false);tick();
    assert.equal(run('get_pageSize'),3);assert.equal(el.barFill.on,false);
    aim(.9);aim(.9,false);
    assert.equal(el.value,5);
    run('set_direction',1);run('set_pageSize',0);run('set_inverted',false);tick();
    aim(.22);aim(.22,false);
    assert.equal(el.value,16);
});
test('Generated text editor commits through keyboard, synchronizes changes and releases its session on removal',()=>{
    const {el,s,run,tick,sessions,events}=rig('Slider',{showInputField:true,fill:true});
    const editor=el.editor;
    assert.equal(editor.name,'unity-text-field');
    assert.equal(editor.value,'20');
    assert(editor.bounds.width>0&&el.track.rect[2]<el.bounds.width);
    s.call(ui+'Focusable','Focus',editor,[]);tick();
    assert.equal(sessions.length,1);
    sessions[0].change('123');tick();
    assert.equal(run('get_value'),100);assert.equal(editor.text,'123');
    s.call(ui+'Focusable','Blur',editor,[]);tick();
    assert.equal(editor.text,'100');
    run('SetValueWithoutNotify',13.5);tick();assert.equal(editor.text,'13.5');
    assert.deepEqual(events,[[20,100]]);
    run('set_showInputField',false);tick();
    assert.equal(editor.panel,null);assert.equal(el.track.rect[2],el.bounds.width);
    run('set_showInputField',true);tick();
    assert.equal(el.editor.value,'13.5');assert.notEqual(el.editor,editor);
});
test('Touching a single thumb with a fingertip changes only that end of the range',()=>{
    const {el,aim}=rig();
    aim(.2,false,2,.05);aim(.2,false,2,.003);aim(.36,false,2,.003);
    aim(.36,false,2,.05);
    assert.deepEqual(coords(el.value),[36,80]);
});
