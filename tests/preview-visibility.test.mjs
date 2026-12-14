import test from 'node:test';
import assert from 'node:assert/strict';
import {onScreen} from '../docs/web/on-screen.js';

test('A preview leaving and re-entering view during one layout resumes its game loop',t=>{
    const root={},seen=[];
    const original=globalThis.IntersectionObserver;
    t.after(()=>{if(original)globalThis.IntersectionObserver=original;else delete globalThis.IntersectionObserver});
    globalThis.IntersectionObserver=class {
        constructor(fn){this.deliver=fn}
        observe(node){assert.equal(node,root)}
    };
    const observer=onScreen(root,on=>seen.push(on));
    const record=isIntersecting=>({isIntersecting,target:root});
    observer.deliver([record(false),record(true)]);
    observer.deliver([record(false),record(true),record(false)]);
    observer.deliver([]);
    assert.deepEqual(seen,[true,false]);
});
