import test from 'node:test';
import assert from 'node:assert/strict';
import {play} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

function post(){
    const {state:s,tick,script,doc,audio}=play('cloud-post');
    const g=script('CloudPost'),camera=s.component(s.map[doc.camera],'Camera');
    tick(2);
    const at=(control,offset=0)=>{
        const p=s.world(control.$node||control).p;
        return {...p,x:p.x+offset};
    };
    const edge=(point,held)=>{
        const v=s.call('Camera','WorldToViewportPoint',camera,[point]);
        s.pointer(v.x,v.y,held);tick(2);
    };
    const click=(control,offset=0)=>{
        const p=at(control,offset);edge(p,true);edge(p,false);
    };
    const frame=(...samples)=>{for(const sample of samples)s.spatial.update(sample);tick()};
    const ray=(slot,target,held)=>{
        const p=at(target),origin=s.world(camera.$node).p;
        return hand(slot,0,-.45,-1.6,held,{ray:[origin.x,origin.y,origin.z,p.x-origin.x,p.y-origin.y,p.z-origin.z]});
    };
    const tip=(slot,target,depth=0,held=false,offset=0)=>{
        const p=at(target,offset);
        return hand(slot,p.x,p.y,p.z-depth,held,{ray:[0,0,-2.15,0,1,0]});
    };
    return {g,s,tick,at,frame,edge,click,ray,tip,audio};
}
test('Dispatch puzzle uses the dropdown, toggle, slider, button, disabled states and replay',()=>{
    const {g,s,click,tick,audio}=post();
    const original=s.nodes.length;
    click(g.send);assert.equal(g.mistakes,1);assert.equal(g.status.$node.label.text,'Check the destination');
    for(let i=0;i<4;i++){
        click(g.route);
        const menu=g.route.expanded;
        assert.equal(menu.rows.length,3);
        assert.equal(menu.root.name,'Dropdown List');
        const descendants=n=>1+s.childNodes(n).reduce((count,child)=>count+descendants(child),0);
        assert.equal(s.nodes.length,original+descendants(menu.root));
        for(const [index,row] of menu.rows.entries()){
            assert.equal(row.rect[3],105);
            assert.equal(row.control.$type,'UI.Toggle');
            assert.equal(row.control.value,+(index===g.route.value));
            assert.equal(s.find('Route name',row).label.text,g.names[index]);
            assert(s.find('Interaction frame',row)||s.childNodes(row).some(n=>n.name==='Interaction frame'));
        }
        click(s.find('Option '+g.routes[i]));
        assert.equal(g.route.value,g.routes[i]);
        tick(12);
        assert(menu.root.dead);
        assert.equal(s.nodes.length,original);
        click(g.level,.09*(g.levels[i]-5));
        assert.equal(g.level.value,g.levels[i]);
        click(g.lights);
        assert.equal(g.lights.value,+g.night[i]);
        assert.equal(g.status.$node.label.text,'Ready for takeoff');
        click(g.send);assert.equal(+g.inFlight,1);assert.equal(+g.send.interactable,0);
        click(g.lights);assert.equal(g.lights.value,+g.night[i]);
        tick(96);
        assert.equal(g.delivered,i+1);
    }
    assert.equal(+g.complete,1);assert.equal(g.status.$node.label.text,'All mail delivered');
    assert.equal(g.sendText.$node.label.text,'Play again');
    click(g.send);assert.equal(g.delivered,0);assert.equal(g.mistakes,0);assert.equal(+g.complete,0);
    const played=audio.filter(([, ,play])=>play).map(([,track])=>track);
    assert.ok(played.length>=12);
    assert.equal(played.filter(track=>track===g.departure.track).length,g.levels.length);
});
test('Loss during a ray press cancels the click and clears independent hand state',()=>{
    const {g,s,frame,ray,tip}=post();
    frame(ray(2,g.send,false),tip(1,g.lights,.04));
    assert.equal(s.ui.slots[2].hover,g.send);
    assert.equal(s.ui.slots[1].hover,g.lights);
    frame(ray(2,g.send,true),tip(1,g.lights,.002));
    frame({slot:2,cancel:true},tip(1,g.lights,.04));
    assert.equal(g.mistakes,0);assert.equal(g.lights.value,1);
    assert.equal(s.ui.slots[2].capture,null);
    frame(ray(2,g.send,false));frame(ray(2,g.send,true));frame(ray(2,g.send,false));
    assert.equal(g.mistakes,1);
});
test('Two hands drag a slider and toggle a checkbox without stealing capture',()=>{
    const {g,frame,tip}=post();
    frame(tip(1,g.level,.002,false,-.27),tip(2,g.lights,.04));
    frame(tip(1,g.level,.002,false,.18),tip(2,g.lights,.002));
    assert.equal(g.level.value,7);
    frame(tip(1,g.level,.002,false,.09),tip(2,g.lights,.04));
    frame(tip(1,g.level,.04,false,.09));
    assert.equal(g.level.value,6);assert.equal(g.lights.value,1);
    assert.equal(g.number.$node.label.text,'Level  6');
});
