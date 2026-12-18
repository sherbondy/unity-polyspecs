// Verify the isolated light controller against the Unity editor and macOS
// player. Keep the full game's unhandled exceptions in the separate farm test.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync,statSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requireComparison} from './simulator-receipt.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const base=join(root,'Validation');
const data=p=>JSON.parse(readFileSync(p,'utf8'));
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const missing='System.NullReferenceException';
// Keep the full-game 1.61 control separate from the independent 1.62 run.
const legacy={
    project:'.work/TwoD/Harvest',binary:'Harvest',label:'house',file:'house-reference.json',
    sample:{
        scene:'2d6a21cd70e6ee761f0285548b4d1cefbb66fe8b75127e5d61febe87d61b1b38',
        script:'bfba2370b942ba38edffaf954abd88792514162f2e7729eaeaa08381af2a0e0c'
    }
};
const current={
    project:'.work/Unity67/Harvest',binary:'2d-game-farming',label:'house67',file:'house-reference67.json',
    sample:{
        scene:'8c78bb01d55942c379ebe12e4a7bc919a720e37ccb819b1383ea2d13fcb0b587',
        script:'4acaa80840f456bbfbca59b8fe4d3988d48af6413feac4458987fcdfad17027f'
    }
};
function buildSource(profile){
    // The batch driver refuses to move project assets outside the selected private copy.
    const source=readFileSync(join(base,'Editor/HouseReferenceBuild.cs'),'utf8');
    assert(source.includes('/'+legacy.project+'/Assets'));
    return source.replace('/'+legacy.project+'/Assets','/'+profile.project+'/Assets');
}
const sources=profile=>({
    'Runtime/HouseReference.cs':sha(join(base,'Runtime/HouseReference.cs')),
    'Editor/HouseReferenceBuild.cs':createHash('sha256').update(buildSource(profile)).digest('hex'),
    'Interop/HouseTrace.js':sha(join(base,'Interop/HouseTrace.js'))
});
const lens=profile=>data(join(base,'simulator',profile.label+'.json'));

export function validateHouse(record,proof){return validate(legacy,record,proof)}
export function validateHouse67(record,proof){return validate(current,record,proof)}
function validate(profile,record=data(join(base,profile.file)),proof=lens(profile)){
    const {sample,label}=profile;
    requireComparison(proof,label,'house');
    assert.deepEqual(record.source,sources(profile));
    if(profile===current){
        const audit=data(join(base,'sample-imports67.json')).samples.find(r=>r.name==='Happy Harvest');
        assert.equal(audit.packageSha256,'58fb92bc957ed3e0b493a93bc20090d78fc2af2fe55bbaa78cdca05e12a5bff3');
        assert.match(record.unity,/^6000\.7\./);
        assert.equal(audit.exactByType['.cs'],68);
        assert.equal(audit.exactByType['.unity'],4);
        assert.equal(audit.exactByType['.prefab'],97);
    }
    assert.deepEqual(record.sample,sample);
    assert.equal(record.unity,proof.unity);
    assert.equal(record.packageSha256,proof.packageSha256);
    assert.equal(record.scriptSha256,proof.scriptSha256);
    assert.equal(record.scope,'Isolated UpdateLight call, original fields followed by three cumulative controls');
    assert.deepEqual(record.controls,['none','AmbientLight','SunRimLight','MoonRimLight']);
    assert.deepEqual(record.editor,Array(4).fill('completed'));
    assert.deepEqual(record.macOS,[missing,missing,missing,'completed']);
    const prefix='House probe | '+sample.scene+' '+sample.script+' ';
    const lines=proof.checkpoints.filter(l=>l.startsWith('House probe | '));
    assert.equal(lines.length,1);
    assert(lines[0].startsWith(prefix)&&lines[0].endsWith(' PASS'));
    const tags=lines[0].slice(prefix.length,-5).split(' ');
    const observed=tags.map(tag=>tag==='ok'?'completed':tag==='null'?missing:'unexpected');
    assert.deepEqual(observed,record.simulator);
    assert.deepEqual(record.simulator,record.macOS);
    return record;
}

function capture(profile){
    const {sample}=profile,work=join(root,profile.project);
    const builds=realpathSync(join(work,'Builds'));
    function latest(name){
        const dir=realpathSync(readFileSync(join(builds,'latest-'+name+'.txt'),'utf8').trim());
        assert.equal(dirname(dir),builds);
        return dir;
    }
    const dir=latest('house-reference'),game=latest('house'),proof=lens(profile),source=sources(profile);
    assert.match(dir,/HouseReference-[a-f0-9]{32}$/);
    assert.equal(game,dir.replace(/HouseReference-([a-f0-9]+)$/,'HouseLens-$1'));
    const binary=join(dir,'HouseReference.app/Contents/MacOS',profile.binary);
    const built=statSync(binary);
    assert(built.isFile()&&built.size);
    const [unity,scene,script,editor,runner,build,trace,hash]=readFileSync(join(dir,'reference.txt'),'utf8').trim().split(/\r?\n/);
    assert.deepEqual({scene,script},sample);
    assert.deepEqual([runner,build,trace],Object.values(source));
    for(const [p,h] of [['Assets/HouseReference.cs',runner],['AgentScripts/HouseReferenceBuild.cs',build],
        ['Inputs/HouseTrace.js',trace],['Assets/HappyHarvest/Scenes/House_Interior.unity',scene],
        ['Assets/HappyHarvest/Scripts/DayCycleHandler.cs',script]]){
        const installed=join(work,p);
        assert.equal(sha(installed),h);
        assert(statSync(installed).mtimeMs<=built.mtimeMs,'Rebuild after editing '+p);
    }
    const log=join(dir,'player.log');
    assert(statSync(log).mtimeMs>=built.mtimeMs);
    const lines=readFileSync(log,'utf8').split(/\r?\n/);
    assert(lines.some(s=>s.startsWith('Initialize engine version: '+unity+' ')));
    assert(lines.some(s=>s.includes('Initializing Metal device caps')));
    assert(!lines.some(s=>/Exception:|Assertion failed|Fatal Error/.test(s)));
    const run=lines.filter(s=>s.startsWith('PolySpecsHouse '));
    assert.equal(run.length,1);
    const prefix='PolySpecsHouse '+scene+' '+script+' ';
    assert(run[0].startsWith(prefix));
    const report=data(join(game,'report.json'));
    assert(report.accepted&&report.signatureVerified&&report.playerPrepared&&report.packageId===proof.packageId);
    assert.equal(report.sha256,hash);
    assert.equal(sha(join(game,'PolySpecs.spk')),hash);
    const bridge=join(game,'Project/Assets/Bridge.js');
    assert(readFileSync(bridge,'utf8').includes(readFileSync(join(base,'Interop/HouseTrace.js'),'utf8')));
    const mark=proof.checkpoints.find(l=>l.startsWith('House probe | '));
    assert(mark);
    return validate(profile,{scope:'Isolated UpdateLight call, original fields followed by three cumulative controls',
        unity,sample:{scene,script},controls:['none','AmbientLight','SunRimLight','MoonRimLight'],
        editor:editor.split(','),macOS:run[0].slice(prefix.length).split(','),
        simulator:mark.split(' ').slice(5,-1).map(tag=>tag==='null'?missing:tag==='ok'?'completed':'unexpected'),
        source,packageSha256:hash,scriptSha256:sha(bridge)},proof);
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const profile=process.argv.includes('--unity67')?current:legacy;
    if(process.argv.includes('--driver')){
        process.stdout.write(buildSource(profile));
    }else{
        if(process.argv.includes('--record'))
            writeFileSync(join(base,profile.file),JSON.stringify(capture(profile),null,2)+'\n');
        validate(profile);
        console.log('House light controller matched Unity player in four isolated calls, including three exceptions.');
    }
}
