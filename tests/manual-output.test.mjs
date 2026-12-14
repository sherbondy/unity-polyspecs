import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {stageManual} from '../docs/output.mjs';

test('Manual rebuilds leave a single copy and never replace the last usable output with a failed build',t=>{
    const base=mkdtempSync(join(tmpdir(),'polyspecs-output-'));
    t.after(()=>rmSync(base,{recursive:true,force:true}));
    const dist=join(base,'dist'),home=()=>readFileSync(join(dist,'index.html'),'utf8');
    const prepare=(output,text)=>{
        const path=join(output.path,'downloads');
        mkdirSync(path,{recursive:true});
        writeFileSync(join(path,'packages.json'),JSON.stringify({
            version:'test',bundle:'polyspecs-test.zip',packages:[{name:'com.polyspecs.bridge'}]
        }));
        if(text)writeFileSync(join(output.path,'index.html'),text);
    };
    const first=stageManual(base);
    prepare(first,'ready');
    first.publish();
    for(let pass=0;pass<3;pass++){
        const step=stageManual(base);
        assert.equal(home(),'ready');
        prepare(step,pass?'ready':null);
        if(pass===0){assert.throws(()=>step.publish());step.abort()}
        else step.publish();
        assert.equal(home(),'ready');
        assert.deepEqual(readdirSync(base),['dist']);
    }
    const last=stageManual(base);
    prepare(last,'new release');
    last.publish();
    assert.equal(home(),'new release');
    assert.deepEqual(readdirSync(base),['dist']);
    writeFileSync(join(dist,'.keep'),'');
    assert.throws(()=>stageManual(base));
    assert.ok(existsSync(join(dist,'.keep')));
});
