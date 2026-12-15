import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sampleObserver,comparePrograms,verifyPairs} from '../tools/sample-pairs.mjs';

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
