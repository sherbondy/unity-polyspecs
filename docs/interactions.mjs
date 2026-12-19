import {readFileSync} from 'node:fs';
import {verifyInteractionQueue} from '../tools/interaction-queue.mjs';
import {esc} from './design.mjs';
import {verifyPointerOwners} from '../tools/pointer-owners.mjs';
import {verifyShortcut} from '../tools/shortcut.mjs';

export function interactionViewer(){
    const proof=JSON.parse(readFileSync('Validation/simulator/interactionqueue.json'));
    verifyInteractionQueue(proof);
    // Index directly into the C# recorder. Keep Unity and Lens values
    // independent even on frames where the numbers are identical.
    function frames(source){
        const data=Buffer.from(proof.comparison[source],'base64');
        return Array.from({length:36},(_,i)=>{
            const read=k=>data.readFloatLE((i*144+k)*4);
            return {button:read(10),phase:read(8),performed:read(11),owner:read(43),progress:read(15),
                trigger:read(86),binding:read(87),control:read(96),
                multi:read(69),completed:read(72),total:read(76),
                locked:read(100),allow:read(108),disallow:read(116),free:read(124),inclined:read(103)};
        });
    }
    const shortcut=JSON.parse(readFileSync('Validation/simulator/shortcut.json'));
    verifyShortcut(shortcut);
    function shortcuts(source){
        const data=Buffer.from(shortcut.comparison[source],'base64');
        return Array.from({length:40},(_,i)=>{
            const read=k=>data.readFloatLE((i*136+k)*4);
            return {jump:read(4),select:read(13),confirm:read(22),inspect:read(31),clone:read(49),
                ranked:read(74),chords:read(75),charge:read(80),glow:read(89),pick:read(98),swap:read(107)};
        });
    }
    const pair=read=>[read('reference'),read('simulator')];
    const series=esc(JSON.stringify([pair(frames),pair(shortcuts)]));
    return `<figure class="action-record" data-action-record="${series}" aria-label="Replay the same binding in Unity and Lens Studio">
        <div class="ar-head"><span>Action playback</span><span data-frame-info>36 frames · 20 ms steps</span></div>
        <div class="ar-modes" role="group" aria-label="Choose a recording">
          <button type="button" aria-pressed="true">Tap or hold</button>
          <button type="button" aria-pressed="false">Trigger</button>
          <button type="button" aria-pressed="false">Double tap</button>
          <button type="button" aria-pressed="false">Stick sweep</button>
          <button type="button" aria-pressed="false">Shared button</button>
          <button type="button" aria-pressed="false">Two bindings</button>
        </div>
        <div class="ar-plot" aria-hidden="true">
            <div data-strips></div>
            <div class="ar-index"><span>0 ms</span><span data-end>700 ms</span></div>
        </div>
        <div class="ar-row">
            <button type="button" data-prev aria-label="Previous frame">←</button>
            <input type="range" min="0" max="35" step="1" value="8" aria-label="Recording frame">
            <button type="button" data-next aria-label="Next frame">→</button>
        </div>
        <div class="ar-links" role="group" aria-label="Jump to a moment"></div>
        <div class="ar-read" aria-live="polite" aria-atomic="true">
            <div class="ar-time"><b data-state></b><span data-clock></span></div>
            <div data-detail></div>
            <div class="ar-pair">
                <div>Unity <span data-unity></span></div>
                <div>Simulator <span data-lens></span></div>
            </div>
        </div>
        <figcaption>Each column is one input update. Compare both readings at the selected time.
            <a data-record-source href="/reports/interactionqueue.json">View all measurements</a></figcaption>
    </figure>`;
}

// Both traces come from the same receiver script, driven once by Unity
// InputTestFixture and once through the exported Lens touch surface.
export function pointerViewer(){
    const proof=JSON.parse(readFileSync('Validation/simulator/pointerowners.json'));
    verifyPointerOwners(proof);
    const rows=key=>{
        const bytes=Buffer.from(proof.comparison[key],'base64');
        return Array.from({length:proof.comparison.checks},(_,i)=>
            Array.from({length:17},(_,k)=>bytes.readFloatLE((17*i+k)*4)));
    };
    const data=esc(JSON.stringify([rows('reference'),rows('simulator')]));
    return `<figure class="action-record" data-pointer-record="${data}" aria-label="Pointer callback replay">
        <div class="ar-head"><span>Drag and release</span><span data-step>25 / 41</span></div>
        <div class="po-stage" aria-hidden="true">
            <div data-panel="1"><b>Image A</b><div data-contacts></div><span data-role></span></div>
            <div data-panel="2"><b>Image B</b><div data-contacts></div><span data-role></span></div>
        </div>
        <div class="ar-row">
            <button type="button" data-prev aria-label="Previous callback">←</button>
            <input type="range" min="1" max="${proof.comparison.checks}" value="25" step="1" aria-label="Callback number">
            <button type="button" data-next aria-label="Next callback">→</button>
        </div>
        <div class="ar-links" role="group" aria-label="Choose a release">
            <button type="button" data-jump="8">Two touches</button>
            <button type="button" data-jump="14">Click</button>
            <button type="button" data-jump="25">Drop</button>
            <button type="button" data-jump="34">Outside</button>
            <button type="button" data-jump="37">New touch</button>
        </div>
        <div class="ar-read" aria-live="polite" aria-atomic="true">
            <div class="ar-time"><b data-event></b><span data-owner></span></div>
            <div data-detail></div>
            <div class="ar-pair">
                <div>Unity <span data-unity></span></div>
                <div>Simulator <span data-lens></span></div>
            </div>
        </div>
        <figcaption>Numbers identify touches. The yellow outline marks the Image receiving the current callback. <a href="/reports/pointerowners.json">Run report</a></figcaption>
    </figure>`;
}
