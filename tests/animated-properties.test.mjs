import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const key=(a,b)=>({$curve:[[0,a,b-a,b-a],[1,b,b-a,b-a]],pre:8,post:8});
const parameterClip=(parameters)=>({$type:'AnimationClip',$clipData:{parameters}});
function arena(){
    const behaviour={$parameters:{level:'f','edge.a':'f','inner.hold':'b'},PrepareFrame:123};
    const types={$playables:{Pulse:behaviour,Other:{$parameters:{'edge.a':'f'}}}};
    const s=polyScene({v:1,nodes:[],types,playables:true,curves:true,animation:true,clipPlayables:true},[]);
    const api=s.playables,g=api.raw(api.createGraph('probe'));
    const template={level:5,edge:{r:.25,g:1,b:0,a:1},inner:{$struct:true,hold:0},untouched:3};
    const add=(name='Pulse')=>{
        const node=api.node(g,'Playables.ScriptPlayable\x601',0,name,template);
        const output=api.outlet(g,'Playables.ScriptPlayableOutput','probe',null);
        output.source=node;
        return node;
    };
    const seen=[];
    s.run=(id,[t])=>{if(id===123)seen.push(t.level);else assert.fail('Unexpected script callback '+id)};
    const bind=(node,clip)=>s.call('Animations.AnimationPlayableExtensions','SetAnimatedProperties',null,[
        api.handle('Playables.ScriptPlayable\x601',node),clip]);
    return {s,g,api,bind,add,template,seen};
}

test('Animated properties sample the concrete instance before PrepareFrame without changing the source template',()=>{
    const {api,g,bind,add,template,seen}=arena(),n=add(),other=add('Other');
    const clip=parameterClip([['level',key(1,5)],['edge.a',key(.25,.75)],['inner.hold',key(0,1)],['untouched',key(3,10)]]);
    bind(n,clip);bind(other,clip);
    api.seek(n,.75);api.seek(other,.25);
    api.evaluate(g,0);
    assert.deepEqual(seen,[4]);
    assert.deepEqual([n.instance.level,n.instance.edge.a,n.instance.inner.hold,n.instance.untouched],[4,.625,1,3]);
    assert.deepEqual([other.instance.edge.a,other.instance.level],[.375,5]);
    assert.deepEqual([template.level,template.edge.a,template.inner.hold],[5,1,0]);
    const old=n.instance.inner;
    n.instance.inner={$struct:true,hold:1};
    api.seek(n,.25);
    api.evaluate(g,0);
    assert.equal(n.instance.inner.hold,0);
    assert.equal(old.hold,1);
    assert.deepEqual(seen,[4,2]);
});

test('Clip replacement, mutation and unbinding discard the previous parameter set',()=>{
    const {api,g,bind,add,seen}=arena(),n=add();
    const clip=parameterClip([['level',key(7,8)]]);
    bind(n,clip);
    api.evaluate(g,0);
    clip.$clipData.parameters=[['level',key(1,2)]];
    clip.$clipData.revision=1;
    api.evaluate(g,0);
    bind(n,parameterClip([['level',key(-1,-2)]]));
    api.evaluate(g,0);
    bind(n,null);
    n.instance.level=42;
    api.evaluate(g,0);
    assert.deepEqual(seen,[7,1,-1,42]);
});

test('Metadata cannot route a curve through inherited properties or into engine references',()=>{
    const {api,g,bind,add}=arena(),n=add();
    const body={level:16,$node:{}};
    n.instance.inner=body;
    n.methods.$parameters['inner.level']='f';
    n.methods.$parameters['__proto__.y']='f';
    bind(n,parameterClip([['inner.level',key(3,3)],['inner.hold',key(1,1)],['__proto__.y',key(8,8)],['constructor',key(1,2)]]));
    api.evaluate(g,0);
    assert.deepEqual(body,{level:16,$node:{}});
    assert.equal(Object.prototype.y,undefined);
    assert.equal(n.instance.constructor,undefined);
});
