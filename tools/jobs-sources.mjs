// Install only verified Jobs101 assets and the Boids job into an empty
// validation folder. The SDK and the public evidence carry no sample code.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,realpathSync,writeFileSync,lstatSync} from 'node:fs';
import {basename,dirname,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const revision=JSON.parse(readFileSync(new URL('../Validation/jobs101.json',import.meta.url),'utf8'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export function assetName(path){
    const step=/^Dots101\/Jobs101\/Assets\/TargetsAndSeekers\/(Step [1-4]|Common)\/([a-zA-Z0-9_]+\.(?:cs|mat|prefab|unity)(?:\.meta)?)$/.exec(path);
    if(step)return join(step[1].replace(' ',''),step[2]);
    assert.equal(path,'EntitiesSamples/Assets/Boids/Scripts/MergeSharedKeyIndicesJob.cs');
    return join('Merge',basename(path));
}
export function sources(root,installed=false){
    const base=realpathSync(root);
    const files=new Map();
    for(const [path,expected] of Object.entries(revision.files)){
        const name=assetName(path);
        const file=resolve(base,installed?name:path);
        assert.ok(!files.has(name)&&relative(base,file).split(sep)[0]!=='..');
        assert.equal(realpathSync(file),file);
        assert.ok(lstatSync(file).isFile());
        const bytes=readFileSync(file);
        assert.equal(hash(bytes),expected,'Use '+path+' from '+revision.repository+' at '+revision.ref);
        files.set(name,bytes);
    }
    return files;
}
export function install(root,target){
    const files=sources(root);
    assert.ok(!existsSync(target),'Use a new JobsSource folder');
    const dir=resolve(realpathSync(dirname(target)),basename(target));
    mkdirSync(dir);
    for(const [name,bytes] of files){
        const path=join(dir,name);
        mkdirSync(dirname(path),{recursive:true});
        writeFileSync(path,bytes,{flag:'wx'});
    }
    return sources(dir,true).size;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const [root,target]=process.argv.slice(2);
    assert.ok(root,'Supply the original local checkout and a new destination, or --check and the imported folder.');
    const count=root==='--check'?sources(target,true).size:install(root,target);
    console.log(count+' verified Unity assets, scripts and metadata files at '+revision.ref);
}
