import test from 'node:test';
import assert from 'node:assert/strict';
import {gameWindow,runningGame} from '../tools/game-window.mjs';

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

const project='/test/own project';
const opened='I 07:00:00.004 Studio Open '+project+'/PolySpecs.esproj';
const reset='I 07:00:00.220 Studio [Simulator 17] Lens has been reset';
const source=[opened,reset,reset,ready,menu,lap];
const observe=(events=source,extra={})=>{
    const bytes=Buffer.from(events.map(row=>row.replace(' [Simulator',' Preview [Simulator')).join('\r\n')+'\r\n');
    const tail=window([menu,lap],bytes.length-180,bytes.length,{unrelated:'private text',...extra});
    return runningGame(bytes,project,tail,'finish','entered');
};

test('A reattached observer checks all events before its tail and keeps a continuous byte range',()=>{
    const run=observe(['I 07:00:00.001 private text',...source]);
    assert(run.contains('ready'));
    assert(!run.contains('finish'));
    run.append(window([lap,finish],300,900));
    const result=run.finish();
    assert.deepEqual(result.prints,[ready,menu,lap,finish]);
    assert.equal(result.byteOffset,0);
    assert.equal(result.newBytes,900);
    assert(!JSON.stringify(result).includes('private text'));
    assert(!JSON.stringify(result).includes(project));
});
test('An observer cannot credit another project, launch, previous finish or incomplete run',()=>{
    for(const events of [
        source.slice(1),[opened,ready,menu,lap],[opened,reset,menu,lap],[opened,reset,ready,lap],
        [opened.replace(project,'/another'+project),...source.slice(1)],
        [opened.replace(project,'/another'),...source],[...source,opened],[...source,reset],
        [reset,...source],[finish,...source],[opened,reset,ready,reset,menu,lap],
        [opened,reset,ready,finish,menu,lap],[opened,reset,ready,line('07','FAIL'),menu,lap],
        [opened,reset,ready,line('07','second',18),menu,lap],[opened,reset,ready,ready,menu,lap],
        ...['W','E','F'].map(type=>[opened,reset,ready,type+' 07:00:01.800 issue',menu,lap])
    ])assert.throws(()=>observe(events));
    for(const extra of [
        {rotated:true},{truncated:true},{printsCapped:true},{errorsCapped:true},
        {mode:'refresh'},{errors:['warning']},{byteOffset:0},{newBytes:5},
        {prints:[lap]},{prints:[menu,finish]},{prints:[lap,menu]},{prints:[ready,lap]}
    ])assert.throws(()=>observe(source,extra));
    assert.throws(()=>observe(source,{prints:[line('07','private text'),lap]}),error=>
        error.message==='MCP differs from Studio log'&&!String(error).includes('private text'));
});
