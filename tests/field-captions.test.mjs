import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const ui='UIElements.',widgets=['DropdownField','Slider','SliderInt','Toggle','TextField'];
function sample(){
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,keyboard:true,editFields:true,
        toolkit:{graphic:{mesh:'unit'}},xr:{hands:true},aspect:1.6,ortho:1,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:480,height:300,root:{rect:[0,0,480,300],
            children:widgets.map((kind,i)=>({type:ui+kind,name:'Field '+i,label:'Level',captionWidth:96,
                value:['Blue',.4,2,0,'Entry'][i],choices:['Blue','Grey'],high:4,entry:i===4?{}:undefined,ignore:true,
                rect:[0,i*60,360,48]}))}}}}]},[],{});
    const fields=s.map[1].document.panel.root.children;
    const use=(e,name,...args)=>s.call(ui+'AbstractBaseField',name,e,args);
    const query=e=>s.call(ui+'UQueryExtensions','Q',null,[e,null,'unity-base-field__label'],ui+'Label');
    const tick=()=>s.tick(1/30);
    tick();
    return {s,fields,use,query,tick};
}

test('AbstractBaseField keeps a queryable caption and a separate input across detach and reattach',()=>{
    const {s,fields,use,query,tick}=sample();
    assert.equal(fields.length,5);
    for(const e of fields){
        const label=use(e,'get_labelElement');
        assert.equal(use(e,'get_label'),'Level');
        assert.equal(label===query(e),true,e.kind);
        assert.equal(label.parent===e,true);
        assert.equal(label.node.label.text,'Level');
        assert.equal(label.bounds.width,96);
        assert.equal(e.fieldBody.bounds.width,264);
        use(e,'set_label',null);tick();
        assert.equal(query(e),null);
        assert.equal(label.parent,null);
        assert.equal(use(e,'get_label'),'');
        assert(e.classes.has('unity-base-field--no-label'));
        assert.equal(e.fieldBody.bounds.width,360);
        use(e,'set_label','Video');tick();
        assert.equal(use(e,'get_labelElement')===label,true);
        assert.equal(query(e)===label,true);
        assert(!e.classes.has('unity-base-field--no-label'));
        s.call(ui+'TextElement','set_text',label,['Audio']);tick();
        assert.equal(use(e,'get_label'),'Audio');
        assert.equal(label.node.label.text,'Audio');
        assert.equal(e.fieldBody.bounds.width,264);
    }
});

test('A mixed field preserves its value and displays a dash until the selection changes',()=>{
    const {s,fields,use,tick}=sample();
    for(const [i,e] of fields.entries()){
        const old=e.value;
        use(e,'set_showMixedValue',1);tick();
        assert.equal(use(e,'get_showMixedValue'),1);assert.equal(e.value,old);
        if(i===0)assert.equal(e.fieldBody.node.label.text,'—');
        if(i===3)assert(e.fieldBody.node.label.text.startsWith('—'));
        if(i===4)assert.equal(e.fieldNodes.face.label.text,'—');
        if(e.knob)assert.equal(!!e.knob.active,false);
        s.call(ui+'BaseField`1','set_value',e,[['Grey',2,3,1,'Edit'][i]]);tick();
        assert.equal(use(e,'get_showMixedValue'),0);
        assert.equal(use(e,'get_label'),'Level');
        if(i===0)assert.equal(e.fieldBody.node.label.text,'Grey');
        if(i===4)assert.equal(e.fieldNodes.face.label.text,'Edit');
        if(e.knob){
            assert.equal(!!e.knob.active,true);
            assert.equal(e.track.rect[2],264);
            assert.equal(e.track.p.x,48);
        }
    }
});

test('Field constructors honor captions independently of values, choices and slider ranges',()=>{
    const {s,use}=sample();
    const make=(kind,...args)=>s.call(ui+kind,'.ctor',{},args);
    const dropdown=make('DropdownField','Size',['S','M'],1);
    assert.equal(use(dropdown,'get_label'),'Size');
    assert.equal(dropdown.value,'M');
    const toggle=make('Toggle','Loop');
    assert.equal(use(toggle,'get_label'),'Loop');
    const slider=make('Slider','Noise',.1,.85,0);
    assert.equal(use(slider,'get_label'),'Noise');
    assert.deepEqual([slider.low,slider.high],[.1,.85]);
    const field=make('TextField','Name');
    assert.equal(use(field,'get_label'),'Name');
    assert.equal(field.value,'');
});
