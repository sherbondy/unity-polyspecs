// Record only the test outcomes. Pairing data and live host files are private.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const json=file=>JSON.parse(readFileSync(file,'utf8'));
const dir=readFileSync('Playground/Builds/latest-live-geometry.txt','utf8').trim();
const report=json(join(dir,'report.json'));
assert(report.accepted&&report.signatureVerified);
assert.equal(report.mode,'Live');
assert.equal(report.packageId,'dev.polyspecs.player');
const binary=readFileSync(join(dir,'PolySpecs.spk'));
assert.equal(createHash('sha256').update(binary).digest('hex'),report.sha256);
assert.equal(binary.length,report.packageBytes);
const observer=readFileSync('Validation/Interop/LiveGeometryTrace.js','utf8').trim();
assert(readFileSync(join(dir,'Project/Assets/Bridge.js'),'utf8').includes(observer));
const result=json('Playground/Builds/live-geometry-check.json');
assert.equal(result.unnecessaryRestarts,0);
assert.equal(result.assetSnapshots,1);
assert(result.changedFrames>=6);
assert.equal(result.acknowledged,8);
assert.equal(result.vertices,4608);
const run=json(process.argv[2]);
assert.equal(run.status,'success');
assert.deepEqual(run.errors,[]);
assert.equal(run.deviceAppsSeen.length,0);
const messages=run.prints.map(l=>l.split('[PolySpecs] ')[1]||'');
assert(messages.some(l=>l.includes('NDK')));
const progress=messages.filter(l=>l.startsWith('Live geometry step '));
assert.deepEqual(progress,Array.from({length:8},(_,i)=>'Live geometry step '+(i+1)+' PASS'));
assert(messages.includes('Live shared geometry and vertex stream PASS'));
const labels=['Initial shared mesh and color override','Move a vertex on both copies','Update both positions and the overlay color',
    'Edit one color in the overlay','Add a second triangle','Recolor the shared mesh','Remove one renderer override','Edit the rebound shared mesh'];
const data={...result,runner:'Unity Play Mode and Lens Studio Simulator',transport:'Loopback',packageBytes:binary.length,
    signatureVerified:true,errors:0,steps:labels,observer:createHash('sha256').update(observer).digest('hex')};
if(process.argv.includes('--write'))writeFileSync('Validation/live-geometry.json',JSON.stringify(data,null,2)+'\n');
console.log(data);
