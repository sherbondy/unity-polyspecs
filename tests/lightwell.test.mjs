import test from 'node:test';
import assert from 'node:assert/strict';
import {Script,createContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {play} from '../tools/runtime.mjs';

const trace=new Script(readFileSync('Validation/Interop/LightwellTrace.js','utf8')+';polyExtension.beforeTick');
test('Lightwell keeps three circuits playable by ray and fingertip across frame rates',()=>{
    for(const hz of [[15],[24],[30],[60],[90],[120],[15,24,90,30,8,72,60]]){
        const events=[],before=trace.runInContext(createContext({print:t=>events.push(t)}));
        const {tick,state:s,script,logs}=play('lightwell');
        const game=script('Lightwell');
        let peak=0;
        for(let i=0;i<4000&&!events.length;i++){
            const dt=1/hz[i%hz.length];
            before(s,p=>s.spatial.update(p));
            tick(1,dt);
            peak=Math.max(peak,s.lastWork);
        }
        assert.match(events.at(-1)??'',/3 circuits, 15 ray and 15 poke choices, hint, undo, reset and replay PASS$/);
        assert.equal(game.level,0);
        assert.equal(game.moves,0);
        assert.equal(s.exceptionCount,0);
        assert(peak<100000);
        assert.deepEqual(logs,[]);
    }
});
