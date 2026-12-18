// Keep the Play Mode reference outside the Lens. Read both signed variants
// at the same camera positions and require a complete, ordered frame series.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';
import {readFrameLog,frameSummary} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const sha=data=>createHash('sha256').update(data).digest('hex');
const packageRoot='Playground/Packages/com.polyspecs.bridge/';
const references='Validation/Fixtures/sprite-press/reference.json';
const script='Playground/Assets/BridgeChecks/Runtime/SpritePressTrial.cs';
const capture='Playground/Assets/BridgeChecks/PlayMode/SpritePressChecks.cs';
const observer='Validation/Interop/SpritePressTrace.js';
const inputs=[script,capture,observer,'Validation/Editor/SpritePressTrials.cs'];
const images=['libpolyspecsimages.dylib','libpolyspecsimages.so'];
const assets=images.map(name=>packageRoot+'Native~/prebuilt/'+name);
const signatures=()=>Object.fromEntries([...inputs,...assets].map(file=>[file,sha(read(file))]));
const phases=[15,30,60,75,90,120];
const weights=[45,90,0,45,90,0];
const points=22;
const marker='Sprite Press | atlas, sprite change, override and blend PASS';
const isByte=x=>Number.isInteger(x)&&x>=0&&x<=255;

export function readSpritePress(lines,prints){
    const start='Sprite Press sample ',end='Sprite Press data ';
    const messages=lines.filter(s=>s.startsWith('Sprite Press '));
    assert.equal(messages.length,phases.length+2);
    assert.equal(messages.at(-1),marker);
    assert(messages.at(-2).startsWith(end),'Missing C# values');
    const samples=messages.slice(0,-2).map(line=>{
        assert(line.startsWith(start),'Expected a camera sample');
        return JSON.parse(line.slice(start.length));
    });
    const values=JSON.parse(messages.at(-2).slice(end.length));
    const at=prints.findIndex(p=>p.includes(marker));
    assert(at>0&&prints.slice(0,at).every(p=>!p.includes('clock fault')),'Missing end marker or stopped clock');
    const {source,clock,entries}=readFrameLog(prints.slice(0,at),{simulator:true});
    return {samples,values,timing:{source,clock,entries}};
}

export function compareSpritePress(reference,observed){
    const {samples,values,timing}=observed;
    const {measurements,checks,changes}=reference;
    assert.equal(reference.trial,sha(read(script)));
    assert.equal(reference.capture,sha(read(capture)));
    assert.deepEqual([reference.width,reference.height],[1024,768]);
    assert.equal(changes,1);
    assert.equal(checks,44);
    assert.equal(measurements.length,69);
    assert(measurements.every(Number.isSafeInteger));
    assert.deepEqual(values,{measurements,checks,changes});
    assert.equal(reference.samples.length,phases.length*points*3);
    assert(reference.samples.every(isByte));
    assert.deepEqual(samples.map(s=>s.frame),phases);
    assert.deepEqual(samples.map(s=>s.weight),weights);
    const errors=[];
    let maximum=0,total=0,exact=0;
    for(const [i,s] of samples.entries()){
        assert.deepEqual([s.width,s.height],[reference.width,reference.height]);
        assert.equal(s.pixels.length,points*3);
        assert(s.pixels.every(isByte));
        for(let p=0;p<points;p++){
            let delta=0;
            for(let c=0;c<3;c++){
                const j=p*3+c;
                const diff=Math.abs(s.pixels[j]-reference.samples[i*points*3+j]);
                delta=Math.max(delta,diff);total+=diff;
            }
            if(!delta)exact++;
            if(delta>2)errors.push({frame:s.frame,point:p,delta});
            maximum=Math.max(maximum,delta);
        }
    }
    assert.match(timing.source,/^Simulator [1-9]\d*$/);
    assert.equal(timing.clock,'ns');
    assert.equal(timing.entries.length,384);
    for(const entry of timing.entries){
        assert.equal(entry.length,2);
        const [wall,cpu]=entry;
        assert(entry.every(Number.isSafeInteger)&&wall>0&&cpu>0&&wall>=cpu);
    }
    const frames=frameSummary(timing,{count:360});
    // The six camera readbacks stop at update 120. Record the whole
    // animation and a second view of the four remaining cycles.
    const active=frameSummary(timing,{skip:120,count:240});
    return {checks,changes,measurements:measurements.length,points:phases.length*points,
        exact,maximum,mean:total/reference.samples.length,errors,withinTwo:errors.length===0,frames,active};
}

export function verifySpritePress(proof){
    const {label,comparison:c}=proof;
    assert(['sprite-layers','sprite-default'].includes(label));
    requireComparison(proof,label,'spritepress');
    const reference=JSON.parse(read(references));
    assert.equal(proof.unity,reference.version);
    assert.equal(c.unity,sha(read(references)));
    assert.deepEqual(c.sources,signatures());
    assert.equal(proof.checkpoints.filter(x=>x===marker).length,1);
    assert.equal(c.linearTransparency,label==='sprite-layers');
    const result=compareSpritePress(reference,c.observed);
    assert.deepEqual(c.result,result);
    return result;
}

export function captureSpritePress(label,lines,prints,proof,folder){
    const linearTransparency=label==='sprite-layers';
    const file=name=>join(folder,'Assets',name);
    const code=readFileSync(file('Bridge.js'),'utf8');
    assert.equal(sha(code),proof.scriptSha256);
    assert(code.includes(read(observer).toString().trim()));
    assert.equal(code.includes('// @input Asset.Material graphicLayer\n'),linearTransparency);
    assert.equal(code.includes('// @input Asset.Material spriteColor\n'),!linearTransparency);
    assert.equal(existsSync(file('spriteColor.graphShader')),!linearTransparency);
    assert.equal(existsSync(file('graphicLayer.graphShader')),linearTransparency);
    for(const [i,name] of images.entries())
        assert.equal(sha(readFileSync(file('NativeModules/'+name))),sha(read(assets[i])));
    const ref=JSON.parse(readFileSync(join(folder,'..','reference.json')));
    assert.deepEqual(ref,JSON.parse(read(references)));
    const observed=readSpritePress(lines,prints);
    proof.comparison={sources:signatures(),unity:sha(read(references)),linearTransparency,
        observed,result:compareSpritePress(ref,observed)};
    return verifySpritePress(proof);
}
