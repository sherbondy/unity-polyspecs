// Compare one cold Unity player per signed Lens. Run from the repository
// root after building the isolated Hall project. This launches a local app.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {hallControls} from './player-measures.mjs';

assert.equal(process.platform,'darwin','Build the standalone macOS reference on a Mac');
assert([3,4].includes(process.argv.length),'Pass a fresh Hall export and optionally showroom or builtin');
const directory=resolve(process.argv[2]);
const root=resolve('.work/Unity67/Hall/Builds');
assert.equal(dirname(directory),root);
assert.match(basename(directory),/^Hall-[a-f0-9]{32}$/);
const check=path=>assert.equal(realpathSync(path),path,'Unexpected path '+path);
const exe=join(directory,'Hall.app/Contents/MacOS/Hall');
check(exe);
const digest=data=>createHash('sha256').update(data).digest('hex');
const inputs=hallControls(process.argv[3]);
const output=join(directory,'capture.log');
assert(!existsSync(output),'Choose a fresh Hall export');
const folders=readdirSync(directory).filter(k=>existsSync(join(directory,k,'analysis.json')));
assert.deepEqual(folders.sort(),Object.keys(inputs).sort());
for(const label of folders){
    const path=join(directory,label);
    check(path);
    const report=JSON.parse(readFileSync(join(path,'report.json')));
    assert(report.signatureVerified&&report.accepted&&report.unity==='6000.7.1f1',label);
    assert.equal(report.packageId,'dev.polyspecs.tests.'+label);
    const spk=readFileSync(join(path,'PolySpecs.spk'));
    assert.equal(report.packageBytes,spk.length);
    assert(spk.length<=25000000);
    assert.equal(report.sha256,digest(spk));
    const files=readdirSync(path);
    for(const key of ['player.values','player.phases','reference.log'])
        assert(!files.includes(key),'Use a fresh export, found '+join(path,key));
}

const logs=[];
for(const [label,{checks,count,phases,digest:expected}] of Object.entries(inputs)){
    const path=join(directory,label);
    const log=join(path,'reference.log');
    const child=spawnSync(exe,['-batchmode','-force-metal','-noaudio','-hall-scene',label,'-logFile',log],
        {timeout:75000,stdio:'ignore'});
    if(child.error)throw child.error;
    assert.equal(child.status,0,'Unity reference failed. Inspect '+log);
    const message='Hall | '+[label,phases.length,checks,count].join(' ');
    const lines=readFileSync(log,'utf8');
    assert.deepEqual(lines.split(/\r?\n/).filter(s=>s.startsWith('Hall | ')),[message]);
    const bytes=readFileSync(join(path,'player.values'));
    assert.equal(bytes.length,4+4*count);
    assert.equal(bytes.readInt32LE(),checks);
    assert.equal(digest(bytes.subarray(4)),expected,'Changed Unity reference for '+label);
    const offsets=readFileSync(join(path,'player.phases'));
    assert.equal(offsets.length,phases.length*8);
    phases.forEach(([n,total],i)=>{
        assert.equal(offsets.readInt32LE(8*i),n);
        assert.equal(offsets.readInt32LE(8*i+4),total);
    });
    logs.push(lines);
    console.log(message);
}
writeFileSync(output,logs.join('\n'),{flag:'wx'});
