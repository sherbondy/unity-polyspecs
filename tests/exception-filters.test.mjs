import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {pkg} from '../tools/runtime.mjs';
import {verifyGuide} from '../tools/guide-examples.mjs';
import {verifyException} from '../tools/exception-evidence.mjs';

test('guide examples run unedited in the signed Lens with cancellation and GPU readback',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/guideexamples.json'));
    verifyGuide(proof);
    proof.comparison.sources['Score.compute']='changed';
    assert.throws(()=>verifyGuide(proof));
});

const setup=runInNewContext(readFileSync(pkg+'/Runtime~/exceptionFilters.js','utf8')+';polyExceptionFilters');
const host=()=>setup({catchable:e=>e?.managed===true});
const error=()=>Object.assign(new Error('managed'),{managed:true});

test('the signed filtered-catch replay keeps the separate .NET and Unity results',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/exception.json'));
    assert.deepEqual(verifyException(proof),['throwing predicate with nested rethrow']);
    for(const field of ['playMode','dotnet','simulator']){
        const invalid=structuredClone(proof);
        invalid.comparison[field][9]++;
        assert.throws(()=>verifyException(invalid));
    }
    const changed=structuredClone(proof);
    changed.comparison.matchesPlayMode=true;
    assert.throws(()=>verifyException(changed));
    changed.comparison.matchesPlayMode=false;
    changed.comparison.differences=[];
    assert.throws(()=>verifyException(changed));
});

test('filter faults reject the predicate, host errors escape and the outer search scope is restored',()=>{
    const f=host(),outer=error(),failure=error();
    const trace=[];
    f.run((pc,_,frame)=>{
        frame.search=e=>{
            assert.equal(e,outer);
            trace.push('outer');
            return 17;
        };
        assert.equal(f.test(()=>{
            f.run((pc,_,inner)=>{
                inner.search=e=>{assert.equal(e,failure);trace.push('predicate');return -1};
                f.propagate(f.search(inner,failure));
            });
        },0,outer),false);
        assert.throws(()=>f.test(()=>{throw Error('instruction budget')},0,outer),/instruction budget/);
        const handler=f.search(frame,outer);
        assert.equal(handler.owner,frame);
        assert.equal(handler.handler,17);
    });
    assert.deepEqual(trace,['predicate','outer']);
});

test('a handler is chosen once across frames, with the original exception visible after cleanup',()=>{
    const f=host(),e=error(),trace=[];
    f.run((pc,_,outer)=>{
        outer.search=()=>{trace.push('select caller');return 99};
        try{
            f.run((pc,_,inner)=>{
                inner.search=()=>{trace.push('reject inner');return -1};
                const plan=f.search(inner,e);
                trace.push('cleanup');
                assert.equal(f.search(inner,plan),plan);
                f.propagate(plan);
            });
        }catch(thrown){
            assert.equal(thrown,e);
            const plan=f.search(outer,thrown);
            assert.equal(plan.owner,outer);
            assert.equal(plan.handler,99);
            trace.push('handler');
        }
    });
    assert.deepEqual(trace,['reject inner','select caller','cleanup','handler']);
    f.run((pc,_,next)=>{
        next.search=()=>3;
        assert.equal(f.search(next,e).handler,3);
        assert.throws(()=>f.search(next,Error('host failure')),/host failure/);
    });
});
