import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';
const M=polyMath(),point=(x,y=40)=>M.v2(x,y);
function track(type='UI.Slider',direction=0){
    const bar=type==='UI.Scrollbar';
    const rail={type,min:0,max:1,value:.5,handle:2,direction,track:1,size:bar?.25:0,events:{onValueChanged:[]}};
    const s=polyScene({v:1,ui:true,layout:true,canvasApi:true,navigation:true,nodes:[
        {id:1,kind:'UI.Image',p:[120,40,0],rect:[-80,-20,160,40],ui:{ray:true,control:rail}},
        {id:2,parent:1,kind:'UI.Image',rect:bar?[-20,-15,40,30]:[-10,-12,20,24],ui:{ray:true}},
        {id:3,kind:'UI.Image',p:[320,40,0],rect:[-30,-20,60,40],ui:{ray:true,control:{type:'UI.Button'}}}
    ]});
    const c=s.map[1].control,other=s.map[3].control;
    const data=s.call('EventSystems.PointerEventData','.ctor',null,[null]);
    function press(x,y){
        data.position=point(x,y);data.pointerPressRaycast.screenPosition=point(x,y);
        return run('OnPointerDown',data);
    }
    const run=(name,...args)=>s.call(type,name,c,args);
    const events=[];
    s.listen(run('get_onValueChanged'),'AddListener',[{$nativeDelegate:t=>events.push(t)}]);
    const drag=(x,y)=>{data.position=point(x,y);run('OnDrag',data)};
    return {s,data,run,events,press,drag,c,other};
}

test('a grab near the handle edge preserves its offset and ignores other buttons',()=>{
    const {data,run,events,press,drag,c}=track();
    run('OnInitializePotentialDrag',data);
    assert.equal(data.useDragThreshold,0);
    press(128);
    assert.equal(c.pointerDown,true);
    drag(128);drag(168);
    assert.deepEqual(events,[.75]);
    run('OnPointerUp',data);assert.equal(c.pointerDown,false);
    press(48);
    assert.equal(c.value,.05);
    run('OnPointerUp',data);
    data.button=1;
    press(165);drag(180);
    assert.deepEqual(events,[.75,.05]);
});

test('drag values respect the reversed axis, the range and whole numbers',()=>{
    const {run,events,press,drag,c}=track('UI.Slider',3);
    run('set_minValue',-5);run('set_maxValue',5);run('set_wholeNumbers',1);
    press(120,60);assert.equal(c.value,-5);
    drag(120,19);assert.equal(c.value,5);
    drag(120,45);assert.equal(c.value,-1);
    const count=events.length;
    run('set_interactable',0);drag(120,61);
    assert.equal(events.length,count);
});

test('a held scrollbar uses only the space between its end stops',()=>{
    const {data,run,events,press,drag,c,s}=track('UI.Scrollbar');
    press(136);
    run('OnBeginDrag',data);drag(136);drag(166);
    assert.deepEqual(events,[.75]);
    drag(440);assert.equal(c.value,1);
    run('OnPointerUp',data);press(90);
    assert.equal(c.value,.25);
    run('OnPointerUp',data);run('set_value',.75);s.tick(.016);
    assert.equal(c.value,.75);
    run('set_size',1);drag(53);assert.equal(c.value,.75);
});

test('automatic selection reserves the value axis and explicit neighbours take precedence',()=>{
    const {s,c,run,other}=track();
    assert.equal(run('FindSelectableOnRight')===null,true);
    run('OnMove',{moveDir:2});assert.equal(c.value,.6);
    s.call('UI.Selectable','set_navigation',c,[{mode:4,selectOnRight:other}]);
    assert.equal(run('FindSelectableOnRight')===other,true);
    run('OnMove',{moveDir:2});assert.equal(c.value,.6);
    s.call('UI.Selectable','set_navigation',c,[{mode:1}]);
    assert.equal(run('FindSelectableOnRight')===other,true);
});
