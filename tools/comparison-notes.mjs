// Show complete player measurements and keep timing independent of correctness.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyAlloy} from './alloy-measures.mjs';
import {verifyCanopy} from './canopy-measures.mjs';
import {verifyCrosswire} from './crosswire-measures.mjs';
import {verifyDockyard} from './dockyard-measures.mjs';
import {verifyFlare} from './flare-measures.mjs';
import {verifyKeel} from './keel-measures.mjs';
import {verifyOverlook} from './overlook-measures.mjs';
import {verifyPrintshop} from './printshop-measures.mjs';
import {verifyRavine} from './ravine-measures.mjs';
import {verifyRidgeline} from './ridgeline-measures.mjs';
import {verifyScoreboard} from './scoreboard-measures.mjs';
import {verifyStarlane} from './starlane-measures.mjs';
import {verifySwitchback} from './switchback-measures.mjs';
import {verifyTincture} from './tincture-measures.mjs';
import {verifyTypeset} from './typeset-measures.mjs';
import {verifyWaterline} from './waterline-measures.mjs';
import {verifyWindbreak} from './windbreak-measures.mjs';

const timed=[
    ['ridgeline','Starter Assets jump and camera',verifyRidgeline],
    ['starlane','Space Shooter wave and score',verifyStarlane],
    ['crosswire','Robodash movement and dash',verifyCrosswire]
];
const tests=[
    ['canopy','Sprite Land sheets and atlases',verifyCanopy],
    ['switchback','Physics Examples 2D movement',verifySwitchback],
    ['ravine','Procedural terrain workers and meshes',verifyRavine],
    ['waterline','Boat Attack reflection camera and sky',verifyWaterline],
    ['tincture','VR Alchemy Lab shaders and texture blending',verifyTincture],
    ['overlook','Camera optics and render order',verifyOverlook],
    ['printshop','Game View textures and PNG pixels',verifyPrintshop],
    ['windbreak','Terrain trees, details and texture updates',verifyWindbreak],
    ['keel','Moving platforms, mass and 2D triggers',verifyKeel],
    ['dockyard','RectTransform offsets, pivots and anchors',verifyDockyard],
    ['typeset','Text edits and selection',verifyTypeset],
    ['scoreboard','UTF-8 labels and collection operations',verifyScoreboard],
    ['flare','Assertions, custom logging and pools',verifyFlare],
    ['alloy','Conversions and LINQ queries',verifyAlloy]
];
const number=n=>n.toLocaleString('en-US');
const heading='## Compare two players';
const after='## Compare Simulator runs';

export function exportDiagnostics(proof,id){
    const warnings=new Map();
    assert(Array.isArray(proof.diagnostics),id+' export diagnostics');
    for(const code of proof.diagnostics){
        assert.equal(typeof code,'string');
        assert(/^PS[0-9]{3}$/.test(code),id+' diagnostic code');
        warnings.set(code,(warnings.get(code)||0)+1);
    }
    const links=Array.from(warnings,([code,n])=>'['+code+'](https://polyspecs.dev/diagnostics/#'+code+')'+
        (n===1?'':' ×'+n));
    return links.join(', ')||'None';
}

export function playerComparisons(read,programs){
    const rows=[],values=[],warnings=[];
    let total=0,exact=0;
    for(const entry of timed.concat(tests)){
        const [key,title,verify]=entry;
        const p=read(key);
        assert.equal(p.label,key);
        assert.match(p.packageSha256,/^[a-f0-9]{64}$/);
        assert.equal(p.packageSha256,programs[key].packageSha256,'Signed recording changed for '+key);
        const result=verify(p);
        const codes=exportDiagnostics(p,key);
        if(p.diagnostics.length)warnings.push('| '+title+' | '+p.diagnostics.length+' | '+codes+' |');
        const timing=p[key].timing?.summary;
        let note;
        if(key==='alloy'){
            note=number(result.cases)+' conversions, '+number(result.query)+' query results';
        }else{
            const count=result.reduce((sum,s)=>sum+s.count,0);
            const same=result.reduce((sum,s)=>sum+s.equal,0);
            total+=count;
            exact+=same;
            note=number(count)+' values';
        }
        const label='['+title+'](../Validation/simulator/'+key+'.json)';
        const size=(p.packageBytes/1e6).toFixed(2)+' MB';
        if(timed.includes(entry)){
            assert(timing?.frames>0);
            const {fps,p95,worst,frames,late}=timing;
            rows.push('| '+[label,size,note,fps.toFixed(2),p95.toFixed(2)+' ms',number(worst.toFixed(2))+' ms',late+' / '+frames].join(' | ')+' |');
        }else{
            assert.equal(timing,undefined,'Report new timed comparisons with their frame intervals.');
            values.push('| '+[label,size,note].join(' | ')+' |');
        }
    }
    return {total,exact,rows,values,warnings};
}

export function playerGuide(text,results){
    const start=text.indexOf(heading+'\n'),end=text.indexOf(after+'\n');
    assert(start>=0&&end>start&&start===text.lastIndexOf(heading+'\n')&&end===text.lastIndexOf(after+'\n'));
    const {total,exact,rows,values,warnings}=results;
    const content=[
        heading,'',
        'Start with the [Starter Assets jump](Animation.md#compare-a-jump). Compare the movement frame by frame, then check the time taken to draw those frames. A match can still feel slow on glasses.','',
        'Each row links to the recording for a signed standalone Lens and its Unity 6.7 macOS reference. Size is the signed package. The Simulator timings include every interval in the recorded window. **Late** counts intervals longer than 1/30 s. Check p95 and the slowest interval for stalls.','',
        '| Interaction | Size | Compared | Mean fps | Frame p95 | Slowest | Late |',
        '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
        ...rows,'',
        'These are scripted inputs. Space Shooter loads local prefabs before firing. Robodash covers the opening movement and dash. The tests leave the rest of each game and on-device performance unverified.','',
        '### Check individual systems','',
        'The following comparisons have no frame-rate measurement. For example, Waterline checks the reflection and sky components in isolation. It does not measure a race.','',
        '| Test | Size | Compared |','| --- | ---: | ---: |',...values,'',
        'Across the 16 numeric tests, '+number(exact)+' of '+number(total)+' values were equal. The remaining values met each test’s declared limits. Counts include repeated observations and individual color channels. Alloy separately compares conversion results, exceptions and query output. [Reproduce these tests](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#reproduce-a-paired-player-test).','',
        '### Review export warnings','',
        'These warnings come from the PolySpecs exporter in Unity. They can point to differences outside the recorded values, even when the comparison passes. A repeated code can identify multiple assets or listeners.','',
        '| Test | Warnings | Codes |','| --- | ---: | --- |',...warnings,'',
    ];
    return text.slice(0,start)+content.join('\n')+'\n'+text.slice(end);
}
