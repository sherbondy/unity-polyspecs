// Keep connection details, host source and signing credentials local.
// Record only results collected in a completed private Simulator run.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const json=path=>JSON.parse(readFileSync(path,'utf8'));
const directory=readFileSync('Playground/Builds/latest-live-wing.txt','utf8').trim();
const report=json(join(directory,'report.json'));
assert(report.accepted&&report.signatureVerified&&report.packageBytes<=25_000_000);
assert.equal(report.mode,'Live');
assert.equal(report.packageId,'dev.polyspecs.player');
const buffer=readFileSync(join(directory,'PolySpecs.spk'));
assert.equal(createHash('sha256').update(buffer).digest('hex'),report.sha256);
assert.equal(buffer.length,report.packageBytes);
const playMode=json('Playground/Builds/live-wing-check.json');
assert.deepEqual(playMode,{steps:28,epochs:0,score:5,restarted:1});
const sim=json(process.argv[2]);
assert.equal(sim.status,'success');
assert.deepEqual(sim.errors,[]);
assert.equal(sim.deviceAppsSeen.length,0);
const lines=sim.prints.map(entry=>entry.split('[PolySpecs] ')[1]||'');
assert(lines.some(line=>line.includes('NDK')));
const trace=['begin','pinch','cancel','restore'];
for(let i=0;i<5;i++)trace.push(...(i===2?['near','touch','positions','near']:['pinch','pinch','positions','release']));
trace.push('near','touch','near','complete');
assert.deepEqual(lines.filter(line=>line.startsWith('Live Glasswing step ')),
    trace.map((name,i)=>'Live Glasswing step '+(i+1)+' '+name+' PASS'));
assert(lines.includes('Glasswing live native tips, five pairs and restart PASS'));
const summary={runner:'Unity Play Mode and Lens Studio Simulator',unity:report.unity,transport:'Loopback',
    scene:'Glasswing',signatureVerified:true,packageBytes:buffer.length,errors:0,acknowledged:playMode.steps,
    unexpectedSnapshots:playMode.epochs,score:playMode.score,restarted:!!playMode.restarted,trace};
if(process.argv.includes('--write'))writeFileSync('Validation/live-wing.json',JSON.stringify(summary,null,2)+'\n');
console.log(summary);
