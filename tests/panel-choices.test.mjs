import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),ui='UIElements.',base=ui+'BaseField`1',field=ui+'EnumField';
function make(){
    const methods=[],types={$enums:{Climate:{'-4':'Wind',15:'Rain',111:'Dust',3:'Old'}},
        $enumChoices:{Climate:[[['Soft rain',15],['Sand',111],['Breeze',-4]],
            [['Soft rain',15],['Sand',111],['Obsolete',3],['Breeze',-4]]]}};
    const s=polyScene({v:1,camera:2,aspect:1.6,ortho:1,values:true,scale:100,ui:true,valueContracts:true,types,
        origin:[0,0,0],rotation:[0,0,0,1],toolkit:{graphic:{mesh:'unit'}},
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,
            root:{rect:[0,0,480,300],children:[{type:field,rect:[28,46,238,60],enumType:'Climate',selection:15},
                {type:ui+'Toggle',rect:[28,121,238,60],value:0}]}}}},
            {id:2,camera:true,tag:'MainCamera',p:[0,0,-4]}]},methods);
    const panel=s.map[1].document.panel,[el,toggle]=panel.root.children;
    const call=(name,...args)=>s.call(base,name,el,args);
    const box=n=>s.boxes.wrap('Climate',n);
    const events=[];
    const id=methods.push((_,[e])=>events.push([e.previousValue,e.newValue]))-1;
    s.call(ui+'CallbackEventHandler','RegisterCallback',el,[{id,args:1},0],ui+'ChangeEvent`1',ui+'EventCallback`1');
    s.tick(1/30);
    return {s,el,toggle,methods,box,call,panel,events,text:()=>s.call(field,'get_text',el,[])};
}
test('Enum menus retain nonconsecutive signed values and inspector labels across reinitialization',()=>{
    const {s,el,box,call,events,text}=make();
    assert.equal(text(),'Soft rain');
    assert.equal(s.boxes.name(call('get_value')),'Climate');
    assert.deepEqual(Array.from(el.choices),['Soft rain','Sand','Breeze']);
    call('set_value',box(-4));
    assert.equal(text(),'Breeze');
    call('set_value',box(-4));
    assert.equal(events.length,1);
    assert.ok(s.boxes.equal(events[0][0],box(15)));
    assert.ok(s.boxes.equal(events[0][1],box(-4)));
    call('SetValueWithoutNotify',box(3));
    assert.equal(text(),'');
    s.call(field,'Init',el,[box(3),1]);
    assert.equal(text(),'Obsolete');
    assert.equal(events.length,1);
    assert.throws(()=>s.call(field,'Init',el,[null]),/defaultValue/);
    assert.equal(text(),'Obsolete');
});
test('Mixed state and validator detachment preserve current dispatch and nested suppression',()=>{
    const {s,el,methods,box,call,events,text}=make(),order=[];
    const last={id:methods.push((_,[v])=>{order.push(2);return box(111)})-1,args:1};
    const first={id:methods.push((_,[v])=>{order.push(1);call('remove_onValidateValue',last);return v})-1,args:1};
    call('add_onValidateValue',first);call('add_onValidateValue',last);
    call('set_showMixedValue',1);
    call('set_value',box(-4));
    assert.equal(text(),'Sand');assert.equal(call('get_showMixedValue'),0);
    assert.deepEqual(order,[1,2]);
    const a=call('IgnoreValidation'),b=call('IgnoreValidation');
    const end=x=>s.call(base+'+IgnoreValidationScope','Dispose',x,[]);
    end(b);assert.equal(call('get_isValidationIgnored'),1);
    call('SetValueWithoutNotify',box(15));
    assert.deepEqual(order,[1,2]);assert.equal(text(),'Soft rain');
    end(a);assert.equal(call('get_isValidationIgnored'),0);
    call('set_value',box(-4));
    assert.equal(text(),'Breeze');assert.deepEqual(order,[1,2,1]);assert.equal(events.length,2);
});
test('World projections and signed bounds map through the active viewport with a top-left panel origin',()=>{
    const {s,panel}=make(),main=s.map[2].components.Camera,point=M.v(-.25,.55,1),size=M.v2(.3,.7);
    const camera=(name,...args)=>s.call('Camera',name,main,args);
    const project=(name,...args)=>s.call(ui+'RuntimePanelUtils',name,null,[panel,...args]);
    const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,a+' versus '+b);
    const height=s.call('Screen','get_height',null,[]);
    for(const angle of [0,33,145]){
        s.call('Transform','set_rotation',s.map[2].components.Transform,[M.axisAngle(angle*Math.PI/180,M.v(0,0,1))]);
        camera('set_rect',{x:.08,y:.12,width:.81,height:.72});
        const p=camera('WorldToScreenPoint',point);
        const expected=project('ScreenToPanel',M.v2(p.x,height-p.y));
        const result=project('CameraTransformWorldToPanel',point,main);
        const bounds=project('CameraTransformWorldToPanelRect',point,size,main);
        near(result.x,expected.x);near(result.y,expected.y);near(bounds.x,result.x);near(bounds.y,result.y);
        assert.ok(Math.hypot(bounds.width,bounds.height)>0);
    }
});
