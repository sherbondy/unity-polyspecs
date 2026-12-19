// Stage and verify the exact source blocks published in the manual.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,realpathSync,lstatSync,existsSync,statSync} from 'node:fs';
import {basename,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {requireComparison} from './simulator-receipt.mjs';
import {verifyUsage} from './usage-evidence.mjs';

const lab=resolve('.work/SampleLab'),text=p=>readFileSync(p,'utf8');
const digest=content=>createHash('sha256').update(content).digest('hex');
const marker='Guide | 25 points, GPU total 72, cancelled 0 PASS';
function code(manual,language,section){
    let source=text('Manual/'+manual+'.md');
    if(section){
        const sections=source.split('\n## '+section+'\n');
        assert.equal(sections.length,2,'Expected one '+section+' section in '+manual);
        source=sections[1].split('\n## ')[0];
    }
    const parts=source.split('```'+language+'\n');
    assert.equal(parts.length,2,'Choose an unambiguous example in '+manual);
    const end=parts[1].indexOf('\n```');
    assert(end>0);
    return parts[1].slice(0,end)+'\n';
}
function inputs(){
    return {
        'Assets/CanvasLab/RoundGate.cs':code('Async','csharp','Advance a round'),
        'Assets/CanvasLab/BufferScore.cs':code('GPU','csharp'),
        'Assets/CanvasLab/Score.compute':code('GPU','hlsl'),
        'Assets/CanvasLab/CancelRound.cs':text('Validation/Runtime/CancelRound.cs'),
        'Assets/CanvasTests/GuideChecks.cs':text('Validation/PlayMode/GuideChecks.cs'),
        'Inputs/GuideTrace.js':text('Validation/Interop/GuideTrace.js'),
        'AgentScripts/GuideTrials.cs':text('Validation/Editor/GuideTrials.cs')
    };
}
function sources(){
    return Object.fromEntries(Object.entries(inputs()).map(([file,body])=>[basename(file),digest(body)]));
}
export function verifyGuide(proof){
    requireComparison(proof,'guideexamples','guideexamples');
    verifyUsage(proof);
    assert(proof.nativeBytes>0);
    assert(proof.diagnostics.includes('PS347'));
    assert.deepEqual(proof.comparison.sources,sources());
    assert.equal(proof.comparison.playMode,'RunGuideScripts');
    assert.equal(proof.checkpoints.filter(line=>line===marker).length,1);
}
export function captureGuide(lines,proof,folder){
    const path='.work/nunit31/guide.xml',xml=text(path);
    assert.match(xml,/<test-case [^>]*fullname="PolySpecs.Measurements.GuideChecks.RunGuideScripts"[^>]*result="Passed"/);
    assert(xml.includes('Guide reference | 25 points, GPU total 72, cancelled 0'));
    for(const [file,body] of Object.entries(inputs())){
        const local=join(lab,file);
        assert.equal(digest(text(local)),digest(body),'Update '+basename(file));
        if(file.startsWith('Assets/'))assert(statSync(local).mtimeMs<=statSync(path).mtimeMs);
    }
    const source=text(join(folder,'Assets/Bridge.js'));
    assert(source.includes(inputs()['Inputs/GuideTrace.js']));
    assert(lines.includes(marker));
    proof.comparison={sources:sources(),playMode:'RunGuideScripts'};
    verifyGuide(proof);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    if(process.argv[2]==='--stage'){
        assert.equal(realpathSync(lab),lab);
        assert(existsSync(join(lab,'ProjectSettings/ProjectVersion.txt')));
        for(const [file,body] of Object.entries(inputs())){
            const path=join(lab,file);
            assert.equal(realpathSync(resolve(path,'..')),resolve(path,'..'));
            const status=lstatSync(path,{throwIfNoEntry:false});
            if(status){
                assert(status.isFile()&&status.nlink===1,'Refusing non-regular guide file');
                if(text(path)===body)continue;
            }
            writeFileSync(path,body);
        }
    }else verifyGuide(JSON.parse(text('Validation/simulator/guideexamples.json')));
}
