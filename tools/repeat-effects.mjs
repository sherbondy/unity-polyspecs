// Run only on the mounted, privately exported GemTrace companion project.
// Persist numeric observations. No source paths, preview logs or assets.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {boardAction,boardIdle} from './route-intervals.mjs';

const [path,cycles='6']=process.argv.slice(2);
assert(path&&Number.isInteger(+cycles)&&+cycles>=1&&+cycles<=50,'Pass a mounted Project directory and 1 to 50 cycles');
const proof=JSON.parse(readFileSync('Validation/simulator/gem-swipe.json','utf8'));
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
assert(proof.signatureVerified&&proof.errors===0);
assert.equal(proof.scriptSha256,hash(join(path,'Assets','Bridge.js')));
assert.equal(proof.packageSha256,hash(join(path,'..','PolySpecs.spk')));
const cli=fileURLToPath(new URL('./lens-preview.mjs',import.meta.url));
function invoke(options){
    return JSON.parse(execFileSync(process.execPath,[cli,path,'RunAndCollectLogsTool',JSON.stringify(options)],
        {encoding:'utf8',timeout:Math.max(92000,(options.maxWindowMs||0)+65000),maxBuffer:8*1024*1024}));
}
const runs=[];
// Launching the NDK simulator also restarts the editor preview. Finish
// the portable group first so a refresh cannot cancel the previous
// preview's in-flight texture decodes when the simulator closes.
for(const previewName of ['Preview 1','Simulator']){
    for(let cycle=1;cycle<=+cycles;cycle++){
        let result;
        try{
            // The game still fails after 36 seconds of its clock. Allow
            // extra wall time for Lens Studio to reload a private project.
            // Reset has a separate deadline from log collection. A cold
            // import can take longer than the panel's default deadline.
            result=invoke({previewName,mode:'refresh',timeoutMs:55000,maxWindowMs:195000,untilText:'blocks PASS'});
            assert.equal(result.previewName,previewName);
            const progress=result.prints.map(x=>/\[PolySpecs\] Board step (\d+) frame (\d+) ms (\d+)/.exec(x))
                .filter(Boolean).map(m=>m.slice(1).map(Number));
            const last=progress[progress.length-1];
            const load=result.prints.some(x=>x.includes('ready | '+proof.objects+' objects'));
            const errorCount=result.errors.filter(line=>!line.startsWith('W ')).length;
            const failed=result.prints.find(x=>/FAULT|FAIL|Exception/.test(x));
            assert.equal(result.status,'success','Cycle '+cycle+' '+previewName+' '+result.status+
                ' loaded='+load+' last step/frame/ms='+(last?last.join('/'):'none')+' errors='+errorCount+' failed='+(failed||'none').replace(/\/Users\/\S+/g,'<local path>').slice(0,240));
            assert(result.untilTextSeen&&!result.truncated&&!result.errorsCapped&&!result.printsCapped);
            const errors=result.errors.filter(line=>!line.startsWith('W '));
            if(errors.length)throw Error('Cycle '+cycle+' '+previewName+' reported '+errors.length+
                ' errors. First message '+errors[0].replace(/\/Users\/\S+/g,'<local path>').slice(0,320));
            assert.equal(result.deviceAppsSeen?.length||0,0);
            const lines=result.prints.map(x=>x.split('[PolySpecs] ')[1]).filter(Boolean);
            const backend=previewName==='Simulator'?'NDK':'portable';
            assert.equal(lines.filter(l=>l.includes('ready | '+proof.objects+' objects')&&l.includes(proof.methods+' methods | '+backend)).length,1,'Expected one board startup');
            assert(!lines.some(x=>/FAULT|FAIL|Exception/.test(x)));
            const matches=lines.map(x=>/^Hold (\d+) and refraction (\d+) effect frames PASS$/.exec(x)).filter(Boolean);
            assert.equal(matches.length,1);
            assert.deepEqual([...new Set(progress.map(p=>p[0]))],[0,1,2,3,4,5,6,7]);
            assert(progress.every((p,i)=>!i||p[1]>progress[i-1][1]&&p[2]>=progress[i-1][2]),
                'Non-monotonic board progress in cycle '+cycle+' '+previewName+' '+JSON.stringify(progress));
            assert.equal(lines.filter(x=>boardAction.test(x)).length,1,'Expected one move');
            const idle=lines.filter(x=>boardIdle.test(x));
            assert.equal(idle.length,1,'Expected the next legal move search to finish');
            assert(lines.indexOf(idle[0])<lines.findIndex(x=>boardAction.test(x)));
            const legalMoves=Number(idle[0].split(' ')[3]);
            assert(Number.isSafeInteger(legalMoves)&&legalMoves>0);
            const holdFrames=Number(matches[0][1]),refractionFrames=Number(matches[0][2]);
            assert(holdFrames>0&&refractionFrames>0);
            runs.push({cycle,backend,holdFrames,refractionFrames,legalMoves,progress});
            console.log(cycle,backend,holdFrames,refractionFrames);
        }finally{
            if(previewName==='Simulator')invoke({mode:'close',previewName});
        }
    }
}
if(process.argv.includes('--write'))writeFileSync('Validation/gem-effects.json',JSON.stringify({
    unity:proof.unity,runner:'Lens Studio Preview and Simulator',scriptSha256:proof.scriptSha256,
    packageSha256:proof.packageSha256,cycles:+cycles,successfulSwipes:runs.length,runs},null,2)+'\n');
