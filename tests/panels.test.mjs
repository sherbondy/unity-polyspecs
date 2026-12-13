import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const ref=JSON.parse(readFileSync('Validation/Fixtures/panels/reference.json'));
const M=polyMath();
function fixture(){
    const app=play('../Validation/Fixtures/panels'),s=app.state;
    app.tick(2);
    const button=s.nodes.filter(n=>n.name==='Cast');
    const probes=app.scripts().filter(t=>t.$type.endsWith('ToolkitProbe'));
    function ray(n){
        const origin=M.vec(s.doc.origin);
        return {origin,direction:M.unit(M.sub(s.world(n).p,origin))};
    }
    function send(n,held=false,tip=null){
        const point=s.world(n).p,r=ray(n);
        const event={slot:2,x:.5,y:.5,held,ray:M.ar(r.origin).concat(M.ar(r.direction))};
        if(tip!==null){
            event.joints=Array(182).fill(0);
            event.joints.splice(70,7,point.x,point.y,point.z-tip,0,0,0,1);
            event.mask=1<<10;
        }
        s.spatial.update(event);app.tick(3);
    }
    return {app,s,button,probes,ray,send};
}
test('world-space documents retain measured fixed sizes, pivots, layers and nested rotations',()=>{
    const {s,button}=fixture();
    assert.equal(button.length,2);
    for(const [i,n] of button.entries()){
        const panel=n.element.panel,r=ref[i];
        assert.equal(panel.document.$node.name,r.name);
        assert.equal(n.layer,5);
        assert.deepEqual([panel.width,panel.height],r.layout);
        assert(M.len(M.sub(s.world(n).p,M.vec(r.cast)))<1e-6);
    }
});
test('a ray and a fingertip press independent instances of the same UXML asset',()=>{
    const {send,button:[west,east],probes:[a,b]}=fixture();
    send(west,true);send(west);
    assert.equal(a.dives,1);assert.equal(b.dives,0);
    for(const z of [.021,.003,.003,.024])send(east,false,z);
    assert.equal(a.dives,1);assert.equal(b.dives,1);
    assert.equal(a.enters,1);assert.equal(b.enters,1);
});
test('world-space panel routing checks range, interaction layers, enabled state and movement',()=>{
    const {s,ray,button:[west],app}=fixture();
    const input=s.doc.panelInput,test=()=>s.ui.hit(ray(west),null,10,-1,true)?.n;
    assert.equal(test(),west);
    input.layers=1;assert.equal(test(),undefined);
    input.layers=32;input.range=.75;assert.equal(test(),undefined);
    input.range=3.5;input.enabled=false;assert.equal(test(),undefined);
    input.enabled=true;assert.equal(test(),west);
    const c=west.element.panel.document;
    s.call(c.$type,'set_pivot',c,[8]);
    s.call(c.$type,'set_worldSpaceSize',c,[M.v2(1100,620)]);
    c.$node.p=M.v(-.25,.2,0);
    app.tick();
    assert.equal(c.panel.height,620);
    assert(M.len(M.sub(s.world(west).p,M.vec(ref[0].cast)))>.1);
    assert.equal(test(),west);
});
