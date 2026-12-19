import {readFileSync} from 'node:fs';
import {esc} from './design.mjs';
import {verifyRecorder} from '../tools/input-recording-evidence.mjs';

export function recordingViewer(){
    const proof=JSON.parse(readFileSync('Validation/simulator/recorder.json'));
    verifyRecorder(proof);
    const samples=['reference','simulator'].map(key=>{
        const raw=Buffer.from(proof.comparison[key],'base64');
        return Array.from({length:14},(_,i)=>
            Array.from({length:8},(_,j)=>raw.readFloatLE(4*(8*i+j))));
    });
    const keys=['R','A','P'].map(k=>`<div class="ir-key"><b>${k}</b><span></span></div>`).join('');
    const metrics=['Events','Data','Cursor'].map(k=>`<div><span>${k}</span><b></b></div>`).join('');
    const lanes=['R','A','P'].map(k=>`<div class="ir-lane"><b>${k}</b>${'<i></i>'.repeat(14)}</div>`).join('');
    return `<figure class="action-record ir" aria-label="Input Recorder timeline" data-recording="${esc(JSON.stringify(samples))}" hidden>
        <div class="ar-head"><span>Record a keystroke</span><span>Unity Input Recorder</span></div>
        <div class="ar-links ir-source" role="group" aria-label="Data source">
            <button type="button">Unity Play Mode</button>
            <button type="button">Lens Studio</button>
        </div>
        <div class="ir-body">
            <div class="ir-keys">${keys}</div>
            <div class="ir-stats">${metrics}</div>
        </div>
        <div class="ir-timing" aria-hidden="true">
            <div class="ir-guide"><span>Record</span><span>Replay</span></div>
            ${lanes}
        </div>
        <div class="ir-seek">
            <button aria-label="Previous update" type="button">←</button>
            <input aria-label="Input update" min="1" max="14" step="1" value="3" type="range">
            <button aria-label="Next update" type="button">→</button>
        </div>
        <div class="ar-time"><b></b><span></span></div>
        <div class="ir-note" role="status" aria-live="polite"></div>
    </figure>`;
}
