import test from 'node:test';
import assert from 'node:assert/strict';
import {play} from '../tools/runtime.mjs';

function run(orders) {
    const {state:s}=play('../Validation/Fixtures/profile');
    const seen=[];
    s.doc.types.$beforeRender=orders;
    const fn=(id,change)=>({id,$nativeDelegate(){seen.push(id);change?.()}});
    return {
        fn, seen, s,
        add:f=>s.host.application('add_onBeforeRender',f),
        remove:f=>s.host.application('remove_onBeforeRender',f),
        render:()=>s.host.before()
    };
}

test('before-render runs input and pose callbacks before the line visual regardless of object order',()=>{
    const r=run({1:75,2:-100,3:75,5:-100});
    const render=r.fn(1),input=r.fn(2),reticle=r.fn(3),other=r.fn(4),pose=r.fn(5);
    for(const f of [render,other,input,reticle,pose,render])r.add(f);
    r.render();
    assert.deepEqual(r.seen,[2,5,4,1,3,1]);
    r.remove(render);r.remove(input);
    r.seen.length=0;
    r.render();
    assert.deepEqual(r.seen,[5,4,1,3]);
    r.remove(pose);r.remove(reticle);r.remove(other);r.remove(render);
    r.seen.length=0;r.render();assert.deepEqual(r.seen,[]);
});

test('callback removal affects later order blocks but preserves a block already invoking',()=>{
    const r=run({1:-1,2:-1,3:1});
    const same=r.fn(2),later=r.fn(3);
    const first=r.fn(1,()=>{r.remove(same);r.remove(later)});
    r.add(first);r.add(same);r.add(later);
    r.render();r.render();
    assert.deepEqual(r.seen,[1,2,1]);
});

test('a multicast subscription uses the order of its last method and keeps its invocation list',()=>{
    const r=run({1:100,2:-100,3:0});
    const a=r.fn(1),b=r.fn(2),c=r.fn(3);
    const pair=r.s.combine(a,b);
    r.add(c);r.add(pair);r.render();r.remove(pair);r.render();
    assert.deepEqual(r.seen,[1,2,3,3]);
});
