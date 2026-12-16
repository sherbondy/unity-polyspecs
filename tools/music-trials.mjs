// Run after the four private Unity exports and their signed Simulator replays.
// Keep only package identity, codec totals and the measured budget decisions.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {checkClips} from './track-check.mjs';

const validation=resolve(dirname(fileURLToPath(import.meta.url)),'..','Validation');
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const output=join(validation,'music.json');
const trials={adaptive:['Adaptive',48000,1],balanced:['Balanced',24000,1],compact:['Compact',24000,0],pcm:['Pcm',48000,0]};
const simulator=key=>read(join(validation,'simulator','music-'+key+'.json'));
const budget=key=>key==='balanced'?3000000:25000000;
function measure(project,key){
    const root=realpathSync(join(project,'Builds'));
    const dir=realpathSync(readFileSync(join(root,'latest-play'+key+'.txt'),'utf8').trim());
    assert.equal(dirname(dir),root);
    const report=read(join(dir,'report.json'));
    const sim=simulator(key);
    assert(report.accepted&&report.signatureVerified);
    assert.equal(report.packageId,sim.packageId);
    assert.equal(hash(join(dir,'PolySpecs.spk')),report.sha256);
    assert.equal(hash(join(dir,'Project/Assets/Bridge.js')),sim.scriptSha256);
    assert.equal(report.packageBytes,sim.packageBytes);
    const {metadata,content,streams}=checkClips(dir,key==='pcm'?1:3,report,{requireVorbis:key!=='pcm'});
    assert(streams);
    const attempts=report.sizeChecks.map(({audio,bytes,withinBudget})=>({audio,bytes,withinBudget}));
    return {key,packageSha256:report.sha256,budget:budget(key),attempts,metadata,content};
}

export function verifyMusic(rows=read(output)){
    assert.deepEqual(rows.map(r=>r.key),Object.keys(trials));
    for(const {key,packageSha256,budget:limit,attempts,metadata:m,content} of rows){
        const [coding,rate,stereo]=trials[key],count=key==='pcm'?1:3,sim=simulator(key);
        assert.match(content,/^[a-f0-9]{64}$/);
        assert.equal(sim.packageId,'dev.polyspecs.tests.audiosource');
        assert.equal(sim.label,'music-'+key);
        assert.equal(sim.runner,'Lens Studio Simulator');
        assert.equal(sim.mode,'Standalone');
        assert.equal(sim.packageSha256,packageSha256);
        assert(sim.signatureVerified&&sim.errors===0&&sim.warningCount===0&&sim.nativeBytes>0);
        assert(sim.checkpoints.includes('60 frames | '+(count+1)+' objects'));
        assert(sim.checkpoints.includes('Tracks | validated '+count+' muted channels, durations and advancing queues PASS'));
        assert.equal(m.clips,count);
        assert.equal(m.encoding,coding);
        assert.equal(m.rate,rate);
        assert.equal(m.stereo,stereo);
        assert.equal(m.vorbis,key==='pcm'?0:count);
        assert.equal(m.pcm,count-m.vorbis);
        assert(Number.isSafeInteger(m.bytes)&&m.bytes>0);
        assert.equal(limit,budget(key));
        assert.deepEqual(attempts.map(a=>a.audio),key==='balanced'?['Adaptive','Balanced']:[coding]);
        for(const a of attempts){
            assert(Number.isSafeInteger(a.bytes)&&a.bytes>0);
            assert.equal(a.withinBudget,a.bytes<=limit);
            assert.equal(a.withinBudget,a===attempts.at(-1));
        }
        assert.equal(attempts.at(-1).bytes,sim.packageBytes);
        assert.equal(sim.diagnostics.includes('PS363'),key==='balanced');
    }
    assert(rows[0].metadata.bytes>rows[1].metadata.bytes&&rows[1].metadata.bytes>rows[2].metadata.bytes);
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
    const [mode,project]=process.argv.slice(2);
    if(mode==='--record'&&project){
        const rows=Object.keys(trials).map(k=>measure(project,k));
        verifyMusic(rows);
        writeFileSync(output,JSON.stringify(rows,null,2)+'\n');
    }else assert(mode===undefined||mode==='--verify');
    verifyMusic();
    console.log('Four audio exports match the signed Simulator runs and the configured byte budgets.');
}
