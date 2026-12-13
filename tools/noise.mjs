// Compare the actual standalone program with the originating editor. The
// editor-specific gradient field and reference samples remain in Builds.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fromProject} from './runtime.mjs';
const folder=readFileSync('Playground/Builds/latest-noise.txt','utf8').trim();
const {points,plane,line}=JSON.parse(readFileSync(join(folder,'reference.json')));
const {state:s,tick,script,logs}=fromProject(join(folder,'Project'));
const report=JSON.parse(readFileSync(join(folder,'report.json')));
assert(report.accepted&&report.signatureVerified);
assert.equal(points.length,8192);
tick(60);
const probe=script('NoiseProbe');
assert(Math.abs(probe.line-line)<1e-6&&Math.abs(probe.plane-plane)<1e-6);
assert.deepEqual(logs,[]);
let maxPlane=0,maxLine=0;
for(const [x,y,p,l] of points){
    maxPlane=Math.max(maxPlane,Math.abs(s.call('Mathf','PerlinNoise',null,[x,y])-p));
    maxLine=Math.max(maxLine,Math.abs(s.call('Mathf','PerlinNoise1D',null,[x])-l));
}
assert(maxPlane<1e-6&&maxLine<1e-6,[maxPlane,maxLine].join(', '));
const result={reference:'Unity Mathf.PerlinNoise and Mathf.PerlinNoise1D',samplesPerFunction:points.length,
    maxPlane,maxLine,packageBytes:report.packageBytes,sha256:report.sha256};
console.log(result);
if(process.argv.includes('--write'))writeFileSync('Validation/noise.json',JSON.stringify(result,null,2)+'\n');
