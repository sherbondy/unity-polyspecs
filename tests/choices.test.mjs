import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play} from '../tools/runtime.mjs';

const fixture='../Validation/Fixtures/choices';
// Archived exports exercise the portable controls. The managed package
// client has a separate signed comparison in managed-controls.test.mjs.
const source=readFileSync('Validation/Fixtures/choices/observer.js','utf8');
const call=(s,c,key,...args)=>s.call(c.$type,key,c,args);

test('Portable dropdown records, ToggleGroup signals and option flags survive five hand replay rates',()=>{
    for(const hz of [15,30,60,90,120]){
        const app=play(fixture),s=app.state,p=app.script('ChoiceProbe'),messages=[];
        const step=runInNewContext(source+';polyExtension.beforeTick',{print:m=>messages.push(m)});
        const start=s.nodes.length;
        for(let i=0;i<145;i++){
            step(s,data=>s.spatial.update(data));
            app.tick(1,1/hz);
            if(i===3){
                assert.equal(p.checks,25);
                assert.equal(p.groupEvents,5);
                assert.equal(p.listEvents,4);
                assert.equal(p.routeEvents,1);
                assert.equal(p.route.options[2],p.authored);
            }
        }
        assert.deepEqual(app.logs,[]);
        assert.deepEqual(app.messages,[['choices.result','25']]);
        assert.equal(p.list.value,0);
        assert.equal(p.route.value,2);
        assert.equal(p.routeEvents,2);
        assert.equal(p.listEvents,7);
        assert.equal(s.map[p.route.caption].label.text,'Pier');
        assert.equal(s.map[p.route.captionImage].visible,true);
        assert.equal(s.map[p.list.caption].label.text,'Nothing');
        assert.equal(messages.length,1);
        assert.equal(s.nodes.length,start);
    }
});

test('Popup templates retain inactive source children and each open instance has private labels and indicators',()=>{
    const app=play(fixture),s=app.state,p=app.script('ChoiceProbe');
    app.tick(2);
    const user=p.route,source=s.map[user.template],count=s.nodes.length;
    const toggle=k=>call(s,user,k);
    assert.equal(s.active(source),false);
    for(let i=0;i<15;i++){
        user.options[0].text='Route '+i;
        toggle('Show');
        app.tick(8);
        const menu=user.expanded;
        assert(menu.root!==source);
        assert.equal(menu.rows.length,4);
        assert.equal(s.childNodes(menu.rows[0]).find(n=>n.label).label.text,'Route '+i);
        assert.equal(s.active(source),false);
        assert.equal(menu.rows[1].control.value,1);
        assert.equal(menu.rows[0].control.nav.selectOnDown,menu.rows[1].control);
        const icon=s.childNodes(menu.rows[2]).find(n=>n.name==='Icon');
        assert.equal(s.call('UI.Image','get_sprite',icon.components['UI.Image'],[]),p.token);
        assert.equal(menu.rows[0].control.graphic.$node.parent,menu.rows[0].id);
        toggle('Hide');
        app.tick();
        assert(menu.root.ui.menuClosed&&!menu.root.dead);
        app.tick(7);
        assert.equal(user.expanded,null);
        assert.equal(s.nodes.length,count);
        assert(menu.rows.every(r=>r.dead&&!s.map[r.id]));
    }
});

test('List mutations, disabled groups and toggles leaving a group retain event ownership',()=>{
    const app=play(fixture),s=app.state,p=app.script('ChoiceProbe');
    app.tick(2);
    const {first,second,group,route}=p;
    call(s,group,'SetAllTogglesOff',false);
    assert.equal(call(s,group,'AnyTogglesOn'),0);
    call(s,group,'EnsureValidState');
    assert.equal(first.value,1);assert.equal(second.value,0);
    assert.equal(p.groupEvents,6);
    call(s,second,'set_group',null);
    call(s,second,'set_isOn',1);
    assert.equal(first.value,1);
    assert.equal(second.value,1);
    call(s,second,'set_group',group);
    assert.equal(first.value,0);
    assert.equal(call(s,group,'GetFirstActiveToggle'),second);
    assert.equal(p.groupEvents,8);
    s.call('Behaviour','set_enabled',group,[false]);
    call(s,second,'set_isOn',false);
    assert.equal(second.value,0);
    app.tick(1);
    s.call('Behaviour','set_enabled',group,[true]);app.tick();
    assert.equal(first.value,1);
    const list=call(s,route,'get_options');
    call(s,route,'ClearOptions');
    assert.equal(list.length,0);
    call(s,route,'AddOptions',[p.token]);
    assert.equal(list[0].image,p.token);
    assert.equal(s.map[route.caption].label.text,'');
    call(s,route,'AddOptions',['Orchard']);
    call(s,route,'SetValueWithoutNotify',1);
    assert.equal(s.map[route.caption].label.text,'Orchard');
    assert.equal(p.routeEvents,1);
});

test('Rejoining and destroying toggles update the group in the same frame, even without a canvas refresh',()=>{
    const app=play(fixture),s=app.state,p=app.script('ChoiceProbe');
    app.tick(2);
    const {first,second,group}=p;
    const current=()=>call(s,group,'GetFirstActiveToggle');
    assert.equal(current(),second);
    s.enable(second.$node,false);
    assert.equal(current(),null);
    call(s,first,'set_isOn',true);
    assert.equal(current(),first);
    s.enable(second.$node,true);
    assert.equal(current(),second);
    assert.equal(first.value,0);
    s.call('Behaviour','set_enabled',group,[false]);
    call(s,second,'set_isOn',false);
    s.call('Behaviour','set_enabled',group,[true]);
    assert.equal(current(),first);
    s.dispose(first.$node);
    assert.equal(current(),second);
});
