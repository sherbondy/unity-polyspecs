// Run a trusted local Unity validation build, then check the desktop recording
// before starting Lens Studio. No scene files or traces leave the machine.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {observations} from './alloy-measures.mjs';

const checkout=fileURLToPath(new URL('../',import.meta.url));
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const profiles=read(join(checkout,'Validation/Players/probes.json'));
function checked(file,directory=false){
    const s=lstatSync(file);
    assert.equal(realpathSync(file),file,'Unexpected symbolic link in '+file);
    assert(directory?s.isDirectory():s.isFile(),file);
    return s;
}

export function playerFlags(name){
    assert(Object.hasOwn(profiles,name)||name==='Alloy','Unknown player');
    const profile=profiles[name];
    const [width,height]=profile?.window??[800,450];
    for(const n of [width,height])assert(Number.isSafeInteger(n)&&n>=100&&n<=2048);
    return [profile?.foreground?'-poly'+name+'Reference':'-batchmode',
        '-screen-width',String(width),'-screen-height',String(height),'-screen-fullscreen','0','-noaudio'];
}

export function measurements(name,bytes,log){
    playerFlags(name);
    assert(!log.includes('Exception:'),'Check capture.log for Unity exceptions');
    const prefix=name+' measurements ';
    const lines=log.split(/\r?\n/).filter(l=>l.startsWith(prefix));
    let marker;
    if(name==='Alloy'){
        const total=observations(bytes).length;
        marker=String(total);
    }else{
        const n=bytes.readUInt32LE(),checks=bytes.readUInt32LE(4);
        assert.equal(n,profiles[name].sections,'Unexpected number of recorded stages');
        assert(checks>0,'No checks completed');
        let total=0;
        for(let i=0;i<n;i++){
            const end=bytes.readUInt32LE(8+4*i);
            assert(end>total&&end<=1_000_000,'Missing data in stage '+(i+1));
            total=end;
        }
        const header=8+n*4;
        assert.equal(bytes.length,header+4*total,'Truncated or trailing player data');
        for(let i=0;i<total;i++)
            assert(Number.isFinite(bytes.readFloatLE(header+i*4)),'Non-finite measurement '+i);
        marker=checks+' '+total;
    }
    assert.deepEqual(lines.map(l=>l.trimEnd()),[prefix+marker+' True'],'Check Unity measurement counts');
    return name+' | '+(name==='Alloy'?marker+' observations':marker.replace(' ',' checks, ')+' measurements')+' PASS';
}

export function playerFolder(root,name,shared=false){
    playerFlags(name);
    const label=name.toLowerCase();
    const project=shared?profiles[name]?.project:name;
    assert.equal(typeof project,'string','No shared project for '+name);
    assert.match(project,/^[A-Z][a-zA-Z0-9]+$/);
    const base=resolve(root,'.work/Unity67',project,'Builds');
    const latest=join(base,'latest-'+label+'.txt');
    assert(checked(latest).size<=16384);
    const folder=readFileSync(latest,'utf8').trim();
    assert(folder.startsWith(join(base,name+'-'))&&/^[a-f0-9]{32}$/.test(folder.slice(join(base,name+'-').length)));
    checked(folder,true);
    const reportFile=join(folder,'report.json');
    checked(reportFile);
    const report=read(reportFile);
    assert.equal(report.packageId,'dev.polyspecs.tests.'+label);
    assert.equal(report.unity,'6000.7.1f1');
    // The local reference always runs on macOS. The Lens can use a
    // different set of Unity player assemblies and preprocessor symbols.
    const expected=profiles[name]?.scriptTarget??'StandaloneOSX';
    assert(['StandaloneOSX','Android'].includes(expected),'Unknown managed code target');
    assert.equal(report.playerTarget,expected,'Wrong Unity player assemblies for '+name);
    assert.equal(report.mode,'Standalone');
    assert(report.accepted===true&&report.signatureVerified===true,'Export a signed build first');
    const file=join(folder,'PolySpecs.spk');
    assert(checked(file).size===report.packageBytes&&report.packageBytes>0&&report.packageBytes<=25_000_000);
    assert.equal(digest(readFileSync(file)),report.sha256,'Signed package changed');
    return folder;
}

import {readReferenceInputs} from './reference-clock.mjs';
export {checkRecordedClock,checkRecordedDisplay} from './reference-clock.mjs';

export function recordPlayer(root,name,run=false,shared=false){
    const folder=playerFolder(root,name,shared);
    if(profiles[name]?.recordClock){
        assert(!run,'The editor captured this reference before signing. Use --verify or export a fresh pair.');
        const path=resolve(folder,'../../Inputs/'+name+'Trace.js');
        assert(checked(path).size<=65536,'Clock template is too large');
        readReferenceInputs(folder,readFileSync(path,'utf8'),profiles[name].recordDisplay);
    }
    const log=join(folder,'capture.log'),file=join(folder,name.toLowerCase()+'.values');
    if(run){
        assert.equal(process.platform,'darwin','Use macOS to run the paired player');
        for(const path of [log,file]){
            assert(!lstatSync(path,{throwIfNoEntry:false}),'Existing recording. Export a new signed build to repeat.');
        }
        const mac=join(folder,name+'.app','Contents','MacOS');
        checked(mac,true);
        const candidates=readdirSync(mac).filter(s=>!s.startsWith('.'));
        assert.equal(candidates.length,1,'Expected one Unity executable');
        const command=join(mac,candidates[0]);
        assert(checked(command).mode&0o111,'Expected an executable');
        const result=spawnSync(command,[...playerFlags(name),'-logFile',log],{
            cwd:folder,timeout:180000,stdio:'ignore',killSignal:'SIGKILL'});
        if(result.error)throw result.error;
        assert.equal(result.status,0,'Player stopped. Inspect '+log);
    }
    assert(checked(file).size<=4_100_000&&checked(log).size<=32*1024*1024);
    const bytes=readFileSync(file);
    return {directory:folder,desktopSha256:digest(bytes),
        expectedMarker:measurements(name,bytes,readFileSync(log,'utf8'))};
}

export async function checkProfile(name,bytes){
    assert(Object.hasOwn(profiles,name),'Unknown player profile');
    const {playerTrial}=await import('./player-trials.mjs');
    const trial=playerTrial(name.toLowerCase());
    if(trial?.module==='paired-probes'){
        const {comparisons}=await import('./probe-comparisons.mjs');
        comparisons.reader(name).checkLayout(bytes);
        return;
    }
    const {checkLayout}=await import('./'+name.toLowerCase()+'-measures.mjs');
    checkLayout(bytes);
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const [mode,name,flag]=process.argv.slice(2);
    const shared=flag==='--shared';
    if(!['--run','--verify'].includes(mode)||process.argv.length!==(shared?5:4)){
        console.error('Usage: node tools/record-player.mjs --run|--verify <lab> [--shared]');
        process.exitCode=2;
    }else{
        const record=recordPlayer(checkout,name,mode==='--run',shared);
        if(name!=='Alloy'){
            const bytes=readFileSync(join(record.directory,name.toLowerCase()+'.values'));
            assert.equal(digest(bytes),record.desktopSha256,'Desktop recording changed during verification');
            await checkProfile(name,bytes);
        }
        console.log(JSON.stringify(record,null,2));
    }
}
