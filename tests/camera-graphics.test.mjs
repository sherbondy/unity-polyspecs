import {play} from '../tools/runtime.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';

function capture(){
    const app=play('../Validation/Fixtures/batch'),s=app.state;
    const p=s.find('Probe').scripts[0];
    app.tick();
    s.call('Behaviour','set_enabled',p.panel,[false]);
    s.commands.begin();
    s.targets.passes();
    const cam=(name,...args)=>s.call('Camera',name,p.panel,args);
    const mesh=(layer,dest,transform=p.instances[0])=>s.call('Graphics','DrawMesh',null,
        [p.mesh,transform,p.paint,layer,dest,0]);
    const target=()=>s.call('RenderTexture','.ctor',null,[64,32,0,0]);
    const render=(mask)=>{
        cam('set_cullingMask',mask);
        const t=target();
        cam('set_targetTexture',t);
        cam('Render');
        return t.id;
    };
    return {app,s,p,cam,mesh,render};
}

test('Manual cameras freeze matching Graphics submissions at render time, including draws without a camera',()=>{
    const {s,p,mesh,render}=capture();
    mesh(8,null);
    const other=s.call('Object','Instantiate',null,[p.panel]);
    mesh(8,other);
    mesh(9,p.panel,p.instances[1]);
    const first=render(1<<8);
    mesh(8,p.panel,p.instances[1]);
    const second=render((1<<8)|(1<<9));
    mesh(8,null);
    const list=s.targets.passes();
    const parts=id=>list.find(entry=>entry.info.target===id).info.captured.parts.filter(p=>p.submitted);
    const original=parts(first);
    assert.deepEqual(Array.from(original,n=>n.layer),[8]);
    assert.equal(original[0].p.x,0);
    const later=parts(second);
    assert.deepEqual(Array.from(later,n=>n.layer),[8,9,8]);
    assert.deepEqual(Array.from(later,n=>n.p.x),[0,1,1]);
    assert.ok(later.every(n=>n.onlyCamera===p.panel.$node&&n.selectedSubmesh===0&&n.drawMesh.mesh===p.mesh));
    assert.notEqual(later[0],original[0]);
    assert.notEqual(later[0].captured,original[0].captured);
});

test('Instanced array submissions respect count, layer and camera, without retaining pooled command draws',()=>{
    const {s,p,render}=capture();
    const draw=(count,layer,cam)=>s.call('Graphics','DrawMeshInstanced',null,
        [p.mesh,0,p.paint,p.instances,count,null,0,false,layer,cam]);
    draw(1,11,null);draw(2,11,p.panel);draw(1,10,null);
    const first=render(1<<11);
    const parts=s.targets.passes().find(x=>x.info.target===first).info.captured.parts;
    assert.deepEqual(Array.from(parts.filter(n=>n.submitted),n=>n.p.x),[0,0,1]);
    s.commands.begin();
    s.commands.immediate({camera:p.panel.$node},'DrawRenderer',[p.model,p.paint,0,0]);
    const second=render(-1);
    const next=s.targets.passes().find(x=>x.info.target===second).info.captured.parts;
    assert.ok(!next.some(n=>n.submitted));
});
