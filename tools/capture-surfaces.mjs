// Run only generated material and uGUI fixtures. The secondary camera
// sees virtual objects on the chart layer. It never requests passthrough.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync,writeFileSync,realpathSync,openSync,readSync,closeSync} from 'node:fs';
import {homedir} from 'node:os';
import {resolve,join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const preview=fileURLToPath(new URL('./lens-preview.mjs',import.meta.url));
const layers=process.argv.includes('--layers');
const pictures=process.argv.includes('--pictures');
const masks=process.argv.includes('--masks');
assert(!(masks&&pictures));
const group=masks?'canvas-masks':pictures?'pictures':'lit';
const tag=group+(layers?'-layers':'');
const source=readFileSync('Playground/Builds/latest-'+tag+'.txt','utf8').trim();
const references=readFileSync('Playground/Builds/latest-'+group+'.txt','utf8').trim();
const project=resolve(source,'Project');
const dest='Validation/Fixtures/'+group;
const proof=JSON.parse(readFileSync('Validation/simulator/'+tag+'.json','utf8'));
assert.equal(proof.packageId,'dev.polyspecs.tests.'+group.replaceAll('-','')+(layers?'layers':''));
if(layers&&!pictures&&!masks)assert(proof.checkpoints.some(line=>line.endsWith('Linear background sampling PASS')));
assert.equal(proof.scriptSha256,createHash('sha256').update(readFileSync(join(project,'Assets/Bridge.js'))).digest('hex'));
assert.ok(readFileSync(join(source,'scene.json')).equals(readFileSync(join(dest,'scene.json'))));
function tool(opts){
    return JSON.parse(execFileSync(process.execPath,[preview,project,'RunAndCollectLogsTool',
        JSON.stringify({previewName:'Simulator',...opts})],{encoding:'utf8',maxBuffer:8*1024*1024,timeout:120000}));
}
const charts=masks?['nested','visible','moved']:pictures?['sweep','slice','tint']:['directional','point','spot'];
try{
    const run=tool({mode:'refresh',maxWindowMs:65000,untilText:masks?'Three mask captures PASS':pictures?'Three graphic captures PASS':'Three lighting captures PASS'});
    assert.equal(run.status,'success',run.reason);
    assert.deepEqual(run.errors,[]);
    let lines=run.prints;
    if(run.printsCapped||run.truncated){
        // The tool can truncate the returned log, while retaining a
        // matching byte range in the current macOS Lens Studio log.
        const dir=realpathSync(join(homedir(),'Library/Preferences/Snap/Lens Studio/logs'));
        const path=realpathSync(run.logFile);
        assert.equal(dirname(path),dir);
        assert.match(path.slice(dir.length+1),/^LensStudioLog-[\w-]+\.txt$/);
        assert(!run.rotated&&run.newBytes>0&&run.newBytes<32*1024*1024&&Number.isSafeInteger(run.byteOffset));
        const buffer=Buffer.alloc(run.newBytes);
        const fd=openSync(path,'r');
        try{assert.equal(readSync(fd,buffer,0,buffer.length,run.byteOffset),buffer.length)}
        finally{closeSync(fd)}
        lines=buffer.toString().split(/\r?\n/).filter(line=>line.includes('['+run.logTag+']'));
    }
    const parts=charts.map(()=>[]);
    for(const line of lines){
        if(!line.includes(masks?'[MaskChart]':pictures?'[UGUIChart]':'[LitChart]'))continue;
        const m=line.match(/\[(?:UGUI|Lit|Mask)Chart\] ([012]) (\d+) ([a-zA-Z0-9+/]+=*)$/);
        if(!m)continue;
        const list=parts[+m[1]];
        assert.equal(+m[2],list.length);
        list.push(m[3]);
    }
    function checked(data){
        assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
        assert.equal(data.readUInt32BE(16),768);assert.equal(data.readUInt32BE(20),576);
        assert.equal(data.subarray(-8).toString('hex'),'49454e44ae426082');
        return data;
    }
    const files=charts.flatMap((label,i)=>[
        [label+'-unity.png',checked(readFileSync(join(references,label+'-unity.png')))],
        [label+(layers?'-layer.png':'-simulator.png'),checked(Buffer.from(parts[i].join(''),'base64'))]
    ]);
    for(const [name,data] of files){
        if(process.argv.includes('--write')&&!(layers&&name.endsWith('-unity.png')))writeFileSync(join(dest,name),data);
        else assert.ok(readFileSync(join(dest,name)).equals(data),name+' changed');
        console.log(name,data.length);
    }
}finally{tool({mode:'close'})}
