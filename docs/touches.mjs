import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {comparisons} from '../tools/probe-comparisons.mjs';

// LateUpdate records pad axes and buttons, keyboard keys, UI anchors, then
// primaryTouch.press. UI anchors can move a frame before the device changes.
export function readTouches(proof){
    const stages=comparisons.reader('Touchpad').verify(proof,'Validation');
    assert.equal(stages.length,12);
    assert(stages.every(s=>s.count===104&&s.missed===0));
    return ['desktop','lens'].map(source=>{
        const values=Buffer.from(proof.touchpad[source],'base64').subarray(4*(2+stages.length));
        assert.equal(values.length,96*13*4);
        return Array.from({length:96},(_,i)=>Array.from({length:13},(_,k)=>{
            const x=values.readFloatLE((i*13+k)*4);
            if(k<4)assert(Math.abs(x)<=1);
            if(k>=4&&k<=7||k===12)assert(x===0||x===1);
            return x;
        }));
    });
}

function stick(side){
    return `<div class="tc-stick" data-stick="${side.toLowerCase()}">
        <b>${side} stick</b>
        <svg viewBox="-58 -58 116 116" fill="none" aria-hidden="true">
            <circle r="49" stroke="#607781" fill="#192732"/>
            <circle r="27" stroke="#536573" stroke-dasharray="2 4"/>
            <path d="M-49 0H49M0-49V49" stroke="#374956"/>
            <path d="M-4-48H4M-4 48H4M-48-4V4M48-4V4" stroke="#a8bac6" stroke-width="2"/>
            <line x1="0" y1="0" stroke="#78f6cb" stroke-width="2" data-arm/>
            <circle r="8" fill="#78f6cb" stroke="#101821" stroke-width="2" data-dot/>
        </svg>
        <span data-axis></span>
        <small data-anchor></small>
    </div>`;
}

export function touchChart(){
    const proof=JSON.parse(readFileSync('Validation/simulator/touchpad.json'));
    const rows=readTouches(proof);
    const trace=JSON.stringify(rows);
    assert(/^[\[\]0-9.,e+-]+$/.test(trace));
    return `<section class="flights touches" aria-label="Two simultaneous touches" data-touch-trace="${trace}">
        <div class="fl-head"><strong>On-Screen Controls</strong>
            <select aria-label="Recording" disabled>
                <option>Unity player</option>
                <option selected>SPECS Simulator</option>
            </select>
        </div>
        <div class="tc-stage" aria-hidden="true">
            ${stick('Left')}
            <div class="tc-center">
                <b>Gamepad</b>
                <div><span>West</span><span>North</span></div>
                <b>Keyboard</b>
                <div><span>A</span><span>B</span></div>
            </div>
            ${stick('Right')}
        </div>
        <div class="tc-info"><span data-touch></span><span data-comparison></span></div>
        <div class="fl-scrub">
            <button type="button" aria-label="Previous input sample" data-prev disabled>←</button>
            <input type="range" min="1" max="96" step="1" value="39" aria-label="Touch sample" disabled>
            <button type="button" aria-label="Next input sample" data-next disabled>→</button>
            <output></output>
        </div>
        <div class="fl-foot">
            <button type="button" data-sample="27" disabled>Stick + North</button>
            <button type="button" data-sample="39" disabled>Both sticks</button>
            <button type="button" data-sample="43" disabled>Lift left</button>
            <button type="button" data-sample="59" disabled>Two keys</button>
            <button type="button" data-sample="87" disabled>Cancel</button>
        </div>
        <details class="tc-values">
            <summary>Compare values at this sample</summary>
            <table aria-label="Recorded values, nine significant digits">
                <thead><tr><th scope="col">Control</th><th scope="col">Unity</th><th scope="col">Simulator</th></tr></thead>
                <tbody>${['Left X','Left Y','Right X','Right Y','West','North','A','B','Left UI X','Left UI Y','Right UI X','Right UI Y','Press'].map(label=>
                    `<tr><th scope="row">${label}</th><td></td><td></td></tr>`).join('')}</tbody>
            </table>
            <p>A mark beside the control means its values differ within the test tolerance. Numbers show up to nine significant digits.</p>
        </details>
        <p role="status">Use the slider or jump to a recorded event.</p>
    </section>`;
}
