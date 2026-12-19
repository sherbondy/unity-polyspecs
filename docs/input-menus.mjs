import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {verifyRemapping,verifyInputValues} from '../tools/remapping.mjs';
import {esc} from './design.mjs';

// Labels describe the driver. Values and key legends come from the two runs.
const steps=[
    ['play','Start','Both maps are loaded. Gameplay receives input.'],
    ['move','Press W','The movement action reads up.'],
    ['menu','Open settings','Escape opens the menu. Focus starts on Move.'],
    ['nav-slider','Select sensitivity','Down moves focus from the first button to the slider.'],
    ['nav-value','Adjust sensitivity','Right adds one step to the slider.'],
    ['nav-fire','Select Fire','The directional pad moves focus to the next button.'],
    ['fire-wait','Start capture','The south face button opens the keyboard and mouse prompt.'],
    ['wrong-device','Try a shoulder button','The gamepad button falls outside the binding group. Capture continues.'],
    ['fire-bound','Change Fire','F replaces the left mouse button. Gameplay stays disabled.'],
    ['up','Select Move','The composite asks for its first direction.'],
    ['down','Assign I','Up is bound. The next key sets down.'],
    ['left','Assign K','Down is bound. The next key sets left.'],
    ['right','Assign J','Left is bound. The next key sets right.'],
    ['move-bound','Assign L','All four parts are set. The label uses their keyboard layout.'],
    ['reset','Reset','After saving, Reset All restores the original bindings.'],
    ['load','Reload','The save component restores both custom bindings.'],
    ['cancel-wait','Start again','The player starts a second capture for Fire.'],
    ['cancel','Cancel','The cancel button closes the prompt. F remains bound.'],
    ['resume','Resume','Escape returns input to the gameplay map.'],
    ['shot','Fire a shot','Pressing F starts Fire and activates a projectile.'],
    ['release','Release F','Fire returns to rest.'],
    ['old-key','Try W','The original key leaves the movement action at zero.'],
    ['new-key','Press L','The new key moves the player to the right.'],
    ['defaults','Restore defaults','Reset All brings back the mouse and the original keys.'],
    ['original','Press D','The original right key works again.']
];

export function controlReplay(){
    const game=verifyRemapping();
    verifyInputValues();
    const {frames}=JSON.parse(readFileSync('Validation/remapping.json','utf8'));
    assert.deepEqual(frames.map(r=>r.step),steps.map(r=>r[0]));
    // Copy both sets to keep the displayed equality test reproducible offline.
    const data=steps.map(([step,label,note],index)=>({label,note,unity:frames[index],lens:game.comparison.observed.frames[index]}));
    const start=8;
    const chip=(i,label)=>`<button type="button" data-jump="${i}" aria-pressed="${i===start}">${label}</button>`;
    return `<section class="map-run" data-control-demo aria-label="Rebinding UI comparison">
        <div class="map-top"><span>Rebinding UI</span><span data-match>Unity 6.7 · Simulator</span></div>
        <div class="map-jump" role="group" aria-label="Jump to a checkpoint">
            ${chip(4,'Sensitivity')}${chip(8,'Change Fire')}${chip(13,'Move')}${chip(14,'Reset')}${chip(15,'Reload')}${chip(19,'Fire a shot')}
        </div>
        <div class="map-result" role="status" aria-atomic="true">
            <div class="map-keys">
                <div><span>Move</span>
                    <div class="map-pad" data-move aria-label="Movement keys">
                        ${['Up','Left','Down','Right'].map((dir,i)=>`<kbd data-key="${i}" aria-label="${dir}"></kbd>`).join('')}
                    </div>
                </div>
                <div><span>Fire</span><div class="map-fire"><kbd data-fire></kbd></div></div>
                <div class="map-action"><span data-owner></span><strong data-response></strong><small data-detail></small></div>
            </div>
            <div class="map-description"><b data-step></b><span data-note></span></div>
        </div>
        <div class="map-nav">
            <button type="button" data-prev aria-label="Previous checkpoint">←</button>
            <select data-step-select aria-label="Choose a checkpoint">${steps.map(([,label],i)=>
                `<option value="${i}"${i===start?' selected':''}>${String(i+1).padStart(2,'0')} · ${esc(label)}</option>`).join('')}</select>
            <button type="button" data-next aria-label="Next checkpoint">→</button>
        </div>
        <details><summary>Compare recorded values</summary>
            <div class="map-table" role="table" aria-label="Recorded input values">
                <div role="row"><span role="columnheader">Value</span><span role="columnheader">Unity</span><span role="columnheader">Lens</span></div>
                <div data-values role="rowgroup"></div>
            </div>
        </details>
        <script type="application/json" data-samples>${JSON.stringify(data).replaceAll('<','\\u003c')}</script>
        <noscript>Open the Unity and Simulator reports below to compare the values.</noscript>
    </section>`;
}
