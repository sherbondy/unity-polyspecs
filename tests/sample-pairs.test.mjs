import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sampleObserver,comparePrograms,verifyPairs,verifyBakedEffects} from '../tools/sample-pairs.mjs';

test('every launch and replay uses the signed program pair and its current observer',()=>{
    assert.deepEqual(verifyPairs(),['harvest-walk']);
});

test('only one observer can change between the launch and input programs',()=>{
    const insert=sampleObserver('ui');
    const stub=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/extension.js','utf8');
    const launch='program();'+stub+'mount()',replay='program();'+insert+'mount()';
    const c=comparePrograms(launch,replay,insert);
    assert.notEqual(c.launch,c.replay);
    assert.throws(()=>comparePrograms(launch,replay+' ',insert),/outside/);
    assert.throws(()=>comparePrograms(launch,' '+replay,insert),/outside/);
    assert.throws(()=>comparePrograms(launch,replay+insert,insert),/one current/);
    assert.throws(()=>comparePrograms(launch,replay,sampleObserver('hands')),/one current/);
    assert.throws(()=>comparePrograms(replay,replay,insert),/Launch contains/);
    assert.throws(()=>sampleObserver('toString'),/Unknown/);
});

test('effect checks resolve color and flow texture aliases and reject dangling atlas data',()=>{
    // One 1x1 PNG shared by two logical Texture2D objects.
    const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
    const doc={graphs:{fx:{clip:{texture:'sheet',flow:'flow',frames:[[0,0,1,1]]}}},
        textureInfo:{sheet:{image:'color',width:1,height:1},flow:{image:'color',width:1,height:1}},
        textures:{color:png}};
    verifyBakedEffects(doc,1,1);
    for(const mutate of [
        d=>delete d.textures.color,
        d=>d.textureInfo.flow.image='absent',
        d=>d.textureInfo.sheet.width=2,
        d=>d.textures.color='bad',
        d=>d.graphs.fx.clip.frames=[],
        d=>delete d.graphs.fx.clip.flow
    ]){
        const copy=structuredClone(doc);
        mutate(copy);
        assert.throws(()=>verifyBakedEffects(copy,1,1));
    }
});
