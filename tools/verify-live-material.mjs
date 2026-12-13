// Record only the test outcomes. Pairing data and live host files are private.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const json=file=>JSON.parse(readFileSync(file,'utf8'));
const dir=readFileSync('Playground/Builds/latest-live-material.txt','utf8').trim();
const report=json(join(dir,'report.json'));
assert(report.accepted&&report.signatureVerified);
assert.equal(report.mode,'Live');
assert.equal(report.packageId,'dev.polyspecs.player');
const binary=readFileSync(join(dir,'PolySpecs.spk'));
assert.equal(createHash('sha256').update(binary).digest('hex'),report.sha256);
assert.equal(binary.length,report.packageBytes);
const result=json('Playground/Builds/live-surface-check.json');
assert.equal(result.unnecessaryRestarts,0);
assert.equal(result.assetSnapshots,3);
assert(result.changedFrames>=16);
assert.equal(result.acknowledged,27);
assert.deepEqual([result.contactDown,result.contactMove,result.contactUp,result.contactCanceled],[4,1,1,3]);
const run=json(process.argv[2]);
assert.equal(run.status,'success');
assert.deepEqual(run.errors,[]);
assert.equal(run.deviceAppsSeen.length,0);
const messages=run.prints.map(l=>l.split('[PolySpecs] ')[1]||'');
assert(messages.some(l=>l.includes('NDK')));
const progress=messages.filter(l=>/^Live lit step (?:[1-9]|1[0-9]|2[0-7]) PASS$/.test(l));
assert.deepEqual(progress,Array.from({length:27},(_,i)=>i+1).map(i=>'Live lit step '+i+' PASS'));
assert(messages.includes('Live touch, material, graphic, indexed override, light and asset replacement PASS'));
const labels=['Renderer override on the initial snapshot','Indexed override and spotlight','Remove indexed block and adjust point light','Replace the normal map','Remove the normal mapping keyword','Enable wrist fade and finger highlights through a block','Clear the fade and restore the authored thumb',
    'Change a radial fill','Hide an empty graphic','Tile the disabled button sprite','Switch to sliced borders',
    'Restore the main sprite','Upload an uncached image',
    'Emit one folded particle','Rescale, rotate and move the particle','Clear the particle mesh',
    'Open a motion vignette','Change edge color at constant aperture','Narrow the aperture','Remove the vignette',
    'Start a screen contact','Press a second finger','Move the second finger','Release the first finger','Cancel the second finger',
    'Press both hand rays','Lose tracking on both hands'];
const data={...result,runner:'Unity Play Mode and Lens Studio Simulator',transport:'Loopback',packageBytes:binary.length,
    signatureVerified:true,errors:0,steps:labels};
if(process.argv.includes('--write'))writeFileSync('Validation/live-material.json',JSON.stringify(data,null,2)+'\n');
console.log(data);
