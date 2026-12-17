import test from 'node:test';
import assert from 'node:assert/strict';
import {gameWindow} from '../tools/game-window.mjs';

const line=(t,body,n=17)=>'I 07:00:'+t+'.022 [Simulator '+n+'] [Bridge.js:101] [PolySpecs] '+body;
const ready=line('01','Start ready | 8 objects | 1 meshes | 2 methods | portable');
const menu=line('09','entered');
const lap=line('15','lap');
const finish=line('28','finish');
function window(prints,start=100,end=200,extra={}){
    return {mode:'tail',status:'success',prints,logFile:'test',byteOffset:start,newBytes:end-start,errors:[],...extra};
}
const start=prior=>gameWindow(window([ready,menu],100,200,{mode:'refresh'}),prior);
test('A single Simulator run can span multiple overlapping log windows',()=>{
    const old='W 05:15:15.090 project change';
    const run=start([old]);
    run.append(window([line('00','before refresh',5),ready,menu,lap],50,320,{errors:[old]}));
    run.append(window([menu,lap],130,328));
    run.append(window([lap,finish],290,502));
    assert(!run.contains('before refresh'));
    assert(run.contains('finish'));
    const outcome=run.finish();
    assert.throws(()=>run.append(window([finish],492,505)));
    assert.throws(()=>run.finish());
    assert.deepEqual(outcome.prints,[ready,menu,lap,finish]);
    assert.equal(outcome.newBytes,402);
});
test('Long-running checks fail on incomplete, restarted or failed previews',()=>{
    for(const row of [
        window([menu,lap],201,260),window([menu],65,195),window([menu,menu,lap]),
        window([ready,lap]),window([menu,ready]),window([menu,line('10','reloaded',18)]),
        window([menu,line('10','FAULT')]),window([menu,line('10','Exception')]),
        ...[{rotated:true},{logFile:'elsewhere'},{errorsCapped:true},{printsCapped:true},
            {errors:['E 07:00:10.021 failure']},{errors:['W 07:00:10.021 warning']}]
            .map(extra=>window([menu,lap],101,310,extra))
    ])assert.throws(()=>start().append(row));
    assert.throws(()=>gameWindow(window([menu])));
    assert.throws(()=>gameWindow(window([ready,menu],100,200,{errors:['startup']})));
});
