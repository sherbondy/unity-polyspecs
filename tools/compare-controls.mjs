// Compare the generated bridge and the signed-project Simulator checks
// against the original XRI classes in Unity Play Mode. Publish only numbers.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {runInNewContext} from 'node:vm';
import {fromProject} from './runtime.mjs';

const root=resolve('.work/SampleLab/Builds');
const read=file=>readFileSync(file,'utf8');
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const schedules=[[30],[60],[90],[90,24,80,15,72]];
for(const [kind,length,fields] of [['Controls',46,59],['Sockets',10,26],['Focus',25,28]]){
    const slug=kind.toLowerCase();
    const dir=read(resolve(root,'latest-'+slug+'.txt')).trim();
    assert.equal(resolve(dir,'..'),root);
    const reference=JSON.parse(read(resolve(root,slug+'-proof.json')));
    assert.equal(reference.length,length);
    for(const row of reference){
        assert.equal(row.values.length,fields);assert(row.values.every(Number.isFinite));
    }
    const proof=JSON.parse(read('Validation/simulator/'+slug+'.json'));
    assert(proof.signatureVerified&&proof.errors===0&&proof.packageBytes<25000000);
    assert.equal(proof.packageSha256,digest(resolve(dir,'PolySpecs.spk')));
    assert.equal(proof.scriptSha256,digest(resolve(dir,'Project/Assets/Bridge.js')));
    const expected=proof.checkpoints.find(line=>line.includes(length*fields+' comparisons'));
    assert(expected&&expected.endsWith('PASS'));
    const source=read('Validation/Interop/'+kind+'Trace.js');
    function run(hz){
        const {tick,state:s}=fromProject(resolve(dir,'Project'));
        const prints=[];
        const step=runInNewContext(source+'\npolyExtension.beforeTick',{[slug+'Reference']:reference,print:s=>prints.push(s)});
        for(let i=0;i<145;i++){
            step(s);tick(1,1/hz[i%hz.length]);
        }
        assert.equal(prints.length,1);
        const peak=Number(/peak ([^ ]+) PASS/.exec(prints[0])?.[1]);
        assert(peak<.00015);
        return {hz,peak};
    }
    const report={unity:proof.unity,runner:'Unity Play Mode, exported script and Lens Studio Simulator',
        scriptSha256:proof.scriptSha256,packageSha256:proof.packageSha256,
        inputs:length,fields,comparisons:length*fields,schedules:schedules.map(run)};
    if(kind==='Controls'){
        report.snapshots=reference.map(({values})=>({
            slider:values[0],lever:!!values[1],knob:values[2],joystick:values.slice(3,5),push:values[5],
            presses:values[6],releases:values[7],activations:values[8],deactivations:values[9],
            hovered:values.filter((v,i)=>i>=11&&(i-11)%8===0).map(Boolean),
            selected:values.filter((v,i)=>i>=12&&(i-12)%8===0).map(Boolean)
        }));
    }else if(kind==='Focus'){
        report.snapshots=reference.map(({left,right,action,values})=>({left,right,action,
            groups:values.slice(0,2),focused:values.slice(2,4).map(Boolean),holders:values.slice(4,6),
            last:values[8],gains:values[11],losses:values[12],cancels:values[13],
            changed:values.slice(25,28).map(Boolean)}));
    }else{
        report.snapshots=reference.map(({values})=>({grid:values[0],single:values[1],
            selected:values.filter((v,i)=>i>=2&&(i-2)%4===0).map(Boolean)}));
    }
    if(process.argv.includes('--write'))
        writeFileSync('Validation/xri-'+slug+'.json',JSON.stringify(report,null,2)+'\n');
    console.log(kind,report.comparisons,report.schedules);
}
