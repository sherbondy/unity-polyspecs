import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyRecorder,verifyPlayback} from '../tools/input-recording-evidence.mjs';

for(const [name,verify,topic] of [
    ['recorder',verifyRecorder,'the original Input Recorder scene and script'],
    ['playback',verifyPlayback,'state packets, managed subscribers, remapped controls and XR devices']
]){
    test(name+' compares Unity and signed Lens Studio traces for '+topic,()=>{
        const proof=JSON.parse(readFileSync('Validation/simulator/'+name+'.json'));
        const error=verify(proof);
        assert(error>=0&&error<=1e-6);
        for(const edit of [
            x=>x.inputRecorder.version='0.0.0',
            x=>delete x.inputRecorder.files['InputRecorder.cs'],
            x=>x.inputRecorder.files['InputRecorderSample.unity']='0'.repeat(64),
            x=>x.usage.entered=0,
            x=>x.comparison.sources={},
            x=>x.comparison.count--,
            x=>x.comparison.checks--,
            x=>x.signatureVerified=false,
            x=>x.checkpoints=x.checkpoints.filter(s=>!s.startsWith('60 frames |')),
            x=>x.checkpoints=x.checkpoints.filter(s=>!s.endsWith(' PASS')),
            x=>x.comparison.reference=x.comparison.reference.slice(4),
            x=>x.comparison.simulator=x.comparison.simulator.slice(4),
            x=>{
                const buffer=Buffer.from(x.comparison.reference,'base64');
                buffer.writeFloatLE(-11,buffer.length-4);
                x.comparison.reference=x.comparison.simulator=buffer.toString('base64');
            }
        ]){
            const sample=structuredClone(proof);
            edit(sample);
            assert.throws(()=>verify(sample));
        }
    });
}
