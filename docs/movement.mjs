import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {verifyRidgeline} from '../tools/ridgeline-measures.mjs';

// Each row holds root, camera, controller and eight joint observations.
// Include only the verified floats in the viewer. Neither the character
// asset nor a copy of the third-party project is needed to inspect a pose.
export function movementChart(write){
    const proof=JSON.parse(readFileSync('Validation/simulator/ridgeline.json'));
    const stages=verifyRidgeline(proof);
    const header=4*(2+stages.length);
    const streams=['desktop','lens'].map(k=>Buffer.from(proof.ridgeline[k],'base64').subarray(header));
    if(stages.length!==60||streams.some(data=>data.length!==4*58*240))throw Error('Incomplete movement capture');
    const payload=Buffer.concat(streams);
    const id=createHash('sha256').update(payload).digest('hex').slice(0,20);
    const url='reports/movement-'+id+'.json';
    write(url,JSON.stringify({format:1,id,pairs:payload.toString('base64')}));
    return movementPanel(url,id);
}

export function movementPanel(url,id){
    if(!/^[a-f\d]{20}$/.test(id)||url!=='reports/movement-'+id+'.json')throw Error('Movement data URL');
    return `<section class="flights movement" data-movement data-id="${id}" data-url="/${url}" aria-label="Compare the starter character in Unity and Lens Studio">
        <div class="fl-head"><strong>Third-person controller</strong>
            <span><i class="fl-player"></i>Unity player</span><span><i class="mv-sample"></i>Simulator</span></div>
        <div class="fl-body">
            <div class="fl-plane">
                <div class="fl-orientation">
                    <label>Track <select data-track disabled>
                        <option value="0">Root path</option>
                        <option value="1">Hips</option><option value="2">Head</option>
                        <option value="3">Left hand</option><option value="4">Right hand</option>
                        <option value="5" selected>Left foot</option><option value="6">Right foot</option>
                        <option value="7">Left knee</option><option value="8">Right knee</option>
                    </select></label>
                    <label>View <select data-plane disabled>
                        <option value="01">Front</option><option value="21" selected>Side</option>
                        <option value="02">Top</option>
                    </select></label>
                </div>
                <canvas width="800" height="520" role="img" aria-label="Recorded joint positions"></canvas>
                <div class="mv-axis"><span data-axis></span><span data-span></span></div>
            </div>
            <dl>
                <div><dt>Controller</dt><dd data-state>…</dd></div>
                <div><dt>Root gap</dt><dd data-root>…</dd></div>
                <div><dt>Camera gap</dt><dd data-camera>…</dd></div>
                <div><dt data-label>Left foot gap</dt><dd data-joint>…</dd></div>
            </dl>
        </div>
        <div class="mv-arc">
            <span>Jump height</span><canvas role="img" width="1000" height="80" aria-label="Root height across all 240 frames"></canvas>
        </div>
        <div class="fl-scrub">
            <button type="button" data-prev aria-label="Previous frame" disabled>←</button>
            <input type="range" min="1" max="240" step="1" value="70" disabled aria-label="Controller frame">
            <button type="button" data-next aria-label="Next frame" disabled>→</button>
            <output>70 / 240</output>
        </div>
        <div class="fl-foot">
            <button type="button" data-cue="start" disabled>Sprint</button>
            <button type="button" data-cue="takeoff" disabled>Takeoff</button>
            <button type="button" data-cue="peak" disabled>Apex</button>
            <button type="button" data-cue="land" disabled>Landing</button>
        </div>
        <p role="status">Loading the Unity and Simulator recordings…</p>
    </section>`;
}
