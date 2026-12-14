import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play} from '../tools/runtime.mjs';

test('Glowbrook previews a path, rejects unreachable goals and returns home through four crossings',()=>{
    const trace=readFileSync('Validation/Interop/GlowbrookTrace.js','utf8')+';polyExtension.beforeTick';
    for(const hz of [15,20,24,30,45,60,72,90,120]){
        const {state,tick,script,doc}=play('glowbrook');
        assert.equal(doc.navMesh.assets.length,1);
        assert.ok(!doc.navMesh.builder);
        const results=[];
        const before=runInNewContext(trace,{print:line=>results.push(line)},{timeout:2000});
        for(let i=0;i<hz*16&&!results.length;i++){
            before(state,sample=>state.spatial.update(sample));tick(1,1/hz);
        }
        assert.equal(results.length,1,hz+' Hz');
        assert.match(results[0],/ray, poke, four crossings, three fireflies, home and reset PASS$/);
        const g=script('Glowbrook');
        assert.equal(g.score.$node.label.text,'0 / 3');
        assert.ok(!g.won&&!g.travelling&&!g.east);
    }
});

test('Restart in the middle of a crossing releases the link. Reenabling the game registers one floor.',()=>{
    const {state:s,script,tick,doc}=play('glowbrook');
    const g=script('Glowbrook');
    const nav=(name,...args)=>s.call('AI.NavMesh',name,null,args);
    const active=value=>s.call('GameObject','SetActive',g.$node.components.GameObject,[value]);
    const press=item=>{
        const p=s.world(item.$node).p;
        for(const held of [false,true,false]){
            s.spatial.update({slot:2,x:.5,y:.5,held,strength:+held,ray:[0,0,-29,p.x,p.y,29+p.z]});
            tick();
        }
        s.spatial.update({slot:2,cancel:true});
        tick();
    };
    tick(3);
    for(let round=0;round<3;round++){
        const triangles=()=>nav('CalculateTriangulation').indices.length;
        assert.equal(triangles(),doc.navMesh.assets[0].indices.length);
        press(g.keys[2].key);
        for(let i=0;i<100&&!g.frog.arc;i++)tick();
        assert.ok(g.travelling&&g.frog.arc);
        const link=g.frog.arc.link;
        assert.equal(link.occupants.size,1);
        press(g.reset);
        assert.equal(link.occupants.size,0);
        assert.ok(!g.travelling&&!g.frog.arc);
        assert.equal(g.at,0);
        active(false);tick();
        assert.equal(triangles(),0);
        assert.ok(!link.valid);
        active(true);tick();
    }
});
