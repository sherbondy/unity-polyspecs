import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadExample,polyScene} from '../tools/runtime.mjs';
import {controller} from '../docs/web/pointer.js';
for(const ratio of [.74,1,1.3,1.92]){
    test('The web sample uses the emitted Unity program and touch projection at aspect '+ratio,()=>{
        const {doc,program}=loadExample('orbit-foundry');
        const game=controller(polyScene,doc,program);
        const {script:g,state:s}=game;
        const z=-s.world(s.map[doc.camera]).p.z;
        const span=Math.max(.81,1.095/ratio);
        const fov=2*Math.atan(span/(2*z))*180/Math.PI;
        game.viewport(ratio,fov,-.039);
        game.click(g.guide);assert.equal(g.routes.$node.active,true);
        const drag=handle=>{
            const p=s.world(handle.$node).p;
            const k=(z+p.z)/z*span;
            game.input(.5+p.x/(ratio*k),.5+(p.y+.039)/k,true);
        };
        for(let i=0;i<3;i++){
            drag(g.planets[i]);drag(g.docks[i]);game.release();
            for(let frame=0;frame<20;frame++)s.tick(1/60);
            assert.equal(g.filled,i+1);
        }
        assert.ok(g.won);
        game.click(g.reset);assert.equal(g.filled,0);
        for(let i=0;i<3;i++)game.dock(i,i);
        assert.ok(g.won);
    });
}
