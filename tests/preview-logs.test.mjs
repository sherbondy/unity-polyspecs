import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {hasRuntimeFailure,projectPrints} from '../tools/preview-lines.mjs';

test('binary samples can spell FAIL without hiding exceptions or malformed diagnostics',()=>{
    const data='1MIavA7/FAILfhZ/';
    for(const kind of ['Fabric','Pose data']){
        const line=kind+' 15 384 '+data;
        assert.equal(hasRuntimeFailure(line,kind),false);
        assert.equal(hasRuntimeFailure(line),true);
        for(const bad of [line+' FAIL',line+'!',line.slice(0,-1),line+'=',line.replace('384','383'),
            line.replace('15','111'),line.replace('384','0384'),line+data.repeat(32),'FAULT '+line,
            'ManagedException System.Exception','FAIL','[Bridge.js] '+line,'Exception '+kind])
            assert.equal(hasRuntimeFailure(bad,kind),true,bad);
    }
    assert.equal(hasRuntimeFailure('Pose data 2 0 1MIavA7/FAILfhZ/','Pose data'),true);
    assert.equal(hasRuntimeFailure('Fabric 15 0 1MIavA7/FAILfhZ/','Pose data'),true);
});

test('a short byte-limited reply requires the exact run prefix, complete frame window and a unique sentinel',()=>{
    const full=['ready | 321 objects','pose 1','60 frames | 321 objects','completed']
        .map(line=>'[Simulator 47] [Bridge.js:144] [PolySpecs] '+line);
    const result={prints:full.slice(0,2).map(line=>'I 16:30:22.123 '+line),printsCapped:false,
        byteOffset:120,newBytes:433555,untilTextSeen:true,status:'success'};
    assert.deepEqual(projectPrints(result,'completed',()=>full),full);
    for(const altered of [[...full,full.at(-1)],full.slice(0,-1),full.slice(1),
        full.map((s,i)=>i===1?s+' changed':s),full.map((s,i)=>i===2?s.replace('47','48'):s)])
        assert.throws(()=>projectPrints(result,'completed',()=>altered));
    for(const improper of [{rotated:true},{errorsCapped:true},{byteOffset:-2},{newBytes:4194305},{status:'failed'}])
        assert.throws(()=>projectPrints({...result,...improper},'completed',()=>full));
    const read=()=>assert.fail('a complete or timed-out reply must stay intact');
    const prints=full.map(s=>'I 16:30:22.123 '+s);
    assert.equal(projectPrints({...result,prints},'completed',read),prints);
    assert.equal(projectPrints({...result,untilTextSeen:false},'completed',read),result.prints);
});

test('only Lens Studio analytics authentication errors are unrelated to a capped Simulator trace',()=>{
    const dir=mkdtempSync(join(tmpdir(),'ps-preview-'));
    const logFile=join(dir,'LensStudioLog-test.txt');
    const lines=['ready | 1 objects','frame 60','done'].map(s=>'[Simulator 42] [Bridge.js:22] [PolySpecs] '+s);
    const stamp='I 12:00:00.000 ';
    const telemetry='E 12:00:00.010 StudioKit/Analytics/Src/Blizzard/Transmitter/OverNetworkTransmitter.cpp:69 Failed to send event, error: Host requires authentication';
    const input={prints:lines.slice(0,2).map(x=>stamp+x),status:'success',untilTextSeen:true,
        printsCapped:true,byteOffset:0,logFile};
    function read(message){
        const content=[...lines.slice(0,2).map(x=>stamp+x),message,stamp+lines[2]].join('\n')+'\n';
        writeFileSync(logFile,content);
        return projectPrints({...input,newBytes:Buffer.byteLength(content)},'done');
    }
    try{
        assert.deepEqual(read(telemetry),lines);
        for(const bad of [telemetry.replace(/^E/,'F'),telemetry.replace('authentication','attention'),
            telemetry.replace('StudioKit','[Simulator 42] StudioKit'),telemetry.replace('Failed','[Bridge.js:22] Failed'),
            telemetry.replace('Failed','[Simulator 42] Failed'),'E 12:00:00.002 Any other error'])
            assert.throws(()=>read(bad));
    }finally{rmSync(dir,{recursive:true,force:true});}
});
