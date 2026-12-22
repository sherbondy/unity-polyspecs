// Stage package samples only in the local validation project. Require
// every package source and destination to match before copying any file.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {constants,copyFileSync,existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const overrides=new Map([
    ['MultiAnchorTeleportReticle.cs','DemoAssets/Scripts'],
    ['XRPokeFollowAffordance.cs','Scripts']
]);
function packagePath(file){
    const match=/^Assets\/Samples\/(SimpleDemo|InGameHints|GamepadMouseCursor|XRStarter)\/(.+)$/.exec(file);
    if(!match)return null;
    const [,group,name]=match;
    if(group!=='XRStarter')return ['input',join(group,name)];
    const part=overrides.get(name.replace(/\.meta$/,''));
    assert(part,'Unexpected Starter Asset '+name);
    return ['xr',join('Starter Assets',part,name)];
}

const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
function checked(path,kind){
    const entry=lstatSync(path);
    assert.equal(realpathSync(path),path,'Expected local path '+path);
    assert(kind==='dir'?entry.isDirectory():entry.isFile(),path);
    return path;
}
function samples(root,name,version){
    const cache=checked(join(root,'Library/PackageCache'),'dir');
    const installed=readdirSync(cache).filter(k=>k.startsWith(name+'@'));
    assert.equal(installed.length,1,'Resolve a single '+name+' version in Unity first');
    const src=checked(join(cache,installed[0]),'dir');
    const info=JSON.parse(readFileSync(checked(join(src,'package.json'))));
    assert.equal(info.name,name);
    assert.equal(info.version,version);
    return checked(join(src,'Samples~'),'dir');
}

export function stageInputs(root,inputs,copy=false){
    checked(root,'dir');
    assert(!existsSync(join(root,'Temp/UnityLockfile')),'Close the Hall project first');
    const assets=checked(join(root,'Assets'),'dir');
    const bases=copy?{input:samples(root,'com.unity.inputsystem','6.7.0'),xr:samples(root,'com.unity.xr.interaction.toolkit','3.7.0')}:{};
    const pending=[];
    for(const [file,digest] of Object.entries(inputs)){
        assert(/^Assets\/(Samples|TextMesh Pro)\//.test(file)&&!/[\\\x00]/.test(file));
        assert(file.split('/').every(k=>k&&k!=='.'&&k!=='..'),'Invalid input path');
        assert.match(digest,/^[a-f0-9]{64}$/);
        const dest=join(root,file);
        // Check existing parents individually, including dangling links.
        for(let d=dest;d!==assets;d=dirname(d)){
            try{checked(d,d===dest?'file':'dir')}
            catch(e){
                if(e.code!=='ENOENT'||lstatSync(d,{throwIfNoEntry:false}))throw e;
            }
        }
        const mapping=packagePath(file);
        if(existsSync(dest)){
            assert.equal(hash(dest),digest,'Changed input '+file);
        }else{
            assert(copy&&mapping,'Missing input '+file);
            const src=checked(join(bases[mapping[0]],mapping[1]));
            assert.equal(hash(src),digest,'Wrong package source '+file);
            pending.push([src,dest]);
        }
    }
    for(const [src,dest] of pending){
        mkdirSync(dirname(dest),{recursive:true});
        checked(dirname(dest),'dir');
        copyFileSync(src,dest,constants.COPYFILE_EXCL);
    }
    return pending.length;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    assert(process.argv.length===2||process.argv.length===3&&process.argv[2]==='--copy','Use --copy to install missing package samples');
    const inputs=JSON.parse(readFileSync('Validation/Fixtures/showroom-inputs.json'));
    const project=resolve('.work/Unity67/Hall');
    const copied=stageInputs(project,inputs,process.argv.length===3);
    if(copied)stageInputs(project,inputs);
    console.log('Verified',Object.keys(inputs).length,'inputs and copied',copied,'package files.');
}
