// Build the clock header from the matching Unity run. Never send recorded
// positions or decisions to the game. Running twice cannot overwrite a Lens.
import assert from 'node:assert/strict';
import {existsSync,lstatSync,mkdirSync,readFileSync,realpathSync,unlinkSync,writeFileSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sources} from './jobs-sources.mjs';

const here=realpathSync(new URL('..',import.meta.url));
export function readClock(buf,stage){
    assert(Number.isInteger(stage)&&stage>=1&&stage<=4);
    const stride=(2+3*(56+(stage>1?76:0)))*4;
    assert.equal(buf.length,16+180*stride);
    assert.deepEqual([0,4,8,12].map(i=>buf.readInt32LE(i)),[stage,20,36,180]);
    let first,delta;
    for(let i=0;i<180;i++){
        const offset=16+i*stride;
        assert.equal(buf.readInt32LE(offset),i+1);
        const t=buf.readFloatLE(offset+4);
        assert.equal(t,Math.fround(1/30));
        if(i===0)first=t;else if(i===1)delta=t;else assert.equal(t,delta);
    }
    return 'const polySeek='+JSON.stringify({stage,first,delta})+';\n';
}
function owned(dir){
    assert.equal(realpathSync(dir),dir);
    assert(lstatSync(dir).isDirectory());
    return dir;
}
function verifyLab(dir){
    assert.equal(dir,join(here,'.work/Unity67/Streams'));
    owned(dir);
    assert.match(readFileSync(join(dir,'ProjectSettings/ProjectVersion.txt'),'utf8'),/^m_EditorVersion: 6000\.7\.1f1\s/);
    assert.equal(sources(owned(join(dir,'Assets/JobsSource')),true).size,41);
}
function create(paths){
    for(const [path] of paths){
        owned(dirname(path));
        assert(!existsSync(path),'Choose a new destination. File exists at '+path);
    }
    const created=[];
    try{
        for(const [path,data] of paths){
            writeFileSync(path,data,{flag:'wx'});
            created.push(path);
        }
    }catch(e){
        for(const path of created.reverse())unlinkSync(path);
        throw e;
    }
}
export function prepareClient(){
    const lab=join(here,'.work/Unity67/Streams');
    verifyLab(lab);
    const files=new Map();
    for(const [folder,sub,list] of [
        ['Editor','AgentScripts',['SeekExport.cs','StreamExport.cs']],
        ['Runtime','Assets/StreamCases',['SeekCapture.cs','StreamCapture.cs','StreamTrial.cs']],
        ['Interop','Inputs',['StreamTrace.js','SeekTrace.js']]
    ]){
        const dir=join(lab,sub);
        if(!existsSync(dir))mkdirSync(dir);
        for(const f of list)files.set(join(dir,f),readFileSync(join(here,'Validation',folder,f)));
    }
    create(files);
}
export function prepareClocks(target,close=false){
    const root=owned(resolve(target));
    assert.match(basename(root),/^SeekCase-[a-f0-9]{32}$/);
    const lab=dirname(dirname(root));
    assert.equal(root,join(lab,'Builds',basename(root)));
    verifyLab(lab);
    const marker=join(owned(join(lab,'Inputs')),'seek-case.txt');
    if(close){
        assert.equal(realpathSync(marker),marker);
        assert.equal(readFileSync(marker,'utf8'),root);
        unlinkSync(marker);
        return;
    }
    const body=readFileSync(join(here,'Validation/Interop/SeekTrace.js'),'utf8');
    assert.equal(body,readFileSync(join(lab,'Inputs/SeekTrace.js'),'utf8'));
    const files=new Map();
    for(let i=1;i<=4;i++){
        const clock=readClock(readFileSync(join(root,'seek'+i+'.values')),i);
        files.set(join(root,'Step'+i+'.js'),clock+body);
    }
    files.set(marker,root);
    create(files);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const [mode,dir]=process.argv.slice(2);
    if(mode==='--client'&&!dir)prepareClient();
    else if((mode==='--clocks'||mode==='--finish')&&dir)prepareClocks(dir,mode==='--finish');
    else throw Error('Use --client, --clocks <SeekCase directory> or --finish <SeekCase directory>');
}
