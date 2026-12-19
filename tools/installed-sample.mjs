// Explicit opt-in for a local ConsumerTrials run. Only execute the reviewed
// build whose signed package and script match the corresponding Simulator run.
import assert from 'node:assert/strict';
import {readFileSync,realpathSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,dirname} from 'node:path';
import {fromProject,play} from './runtime.mjs';

const read=path=>JSON.parse(readFileSync(path,'utf8'));
export const consumerBuilds=()=>realpathSync('.work/Unity67/SampleLab/Builds');
export function verifyCapture(source,expected,label='Rally'){
    for(const key of ['courseSha256','packageSha256','captureSha256']){
        assert.match(expected[key],/^[a-f0-9]{64}$/);
        assert.equal(source[key],expected[key],
            label+' capture mismatch ('+key+'). Run '+label+'CaptureChecks again with the installed export.');
    }
}

export function checkCourseCapture(file,receipt,key='rally'){
    assert(['rally','port'].includes(key));
    const builds=consumerBuilds(),project=dirname(builds);
    const saved=readFileSync(join(builds,'latest-'+key+'-scene.txt'),'utf8').trim();
    assert.match(saved,key==='port'?/^Assets\/PolySpecs Arcade\/Port Shift(?: [0-9]+)?\/Port Shift\.unity$/:
        /^Assets\/PolySpecs Arcade\/Dusk Rally(?: [0-9]+)?\/Dusk Rally\.unity$/);
    const course=join(project,saved);
    assert.equal(realpathSync(course),course);
    const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
    verifyCapture(read(file+'.source'),{
        courseSha256:hash(course),packageSha256:receipt.packageSha256,captureSha256:hash(file)
    },key==='port'?'Port':'Rally');
}

export function sampleRunner(slug,kit){
    if(!process.argv.includes('--consumer'))return (options={})=>play(slug,new Map(),options);
    const builds=consumerBuilds();
    const root=realpathSync(readFileSync(join(builds,'latest-consumer.txt'),'utf8').trim());
    assert.equal(dirname(root),builds);
    assert(/\/Consumer-[0-9a-f]{32}$/.test(root));
    const dir=join(root,kit),project=join(dir,'Project');
    const proof=read('Validation/simulator/'+kit+'.json'),report=read(join(dir,'report.json'));
    const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
    assert(report.accepted&&report.signatureVerified&&proof.signatureVerified&&!proof.errors);
    assert.equal(hash(join(dir,'PolySpecs.spk')),proof.packageSha256);
    assert.equal(hash(join(project,'Assets/Bridge.js')),proof.scriptSha256);
    assert.equal(hash(join(dir,'methods.js')),hash('Examples/'+slug+'/methods.js'));
    console.log('Using the installed SDK build',proof.packageSha256);
    const open=(options={})=>fromProject(project,options);
    open.receipt={runner:'Installed SDK · exported Bridge.js on the desktop host',unity:proof.unity,
        packageSha256:proof.packageSha256,scriptSha256:proof.scriptSha256,
        sceneSha256:hash(join(dir,'scene.json')),methodsSha256:hash(join(dir,'methods.js'))};
    return open;
}
