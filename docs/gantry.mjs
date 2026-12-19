import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gantry} from '../tools/archive-evidence.mjs';
import {esc} from './design.mjs';

// Six measured states in GantryTrial.Sample. Keep the editor, standalone
// reference and simulator receipts together when rebuilding the offline site.
export function gantryViewer(){
    const proof=JSON.parse(readFileSync('Validation/simulator/gantry.json','utf8'));
    assert.equal(gantry.verify(proof),0);
    const payload=Buffer.from(proof.comparison.simulator,'base64');
    const samples=Array.from({length:72},(_,i)=>payload.readFloatLE(i*4));
    const steps=[
        [16,'First clone','Instantiate(original)','After the first frame, the root relay has started once. The door still takes deliveries.'],
        [24,'Five units','gate.Deliver(2)\ngate.Deliver(3)','Two deliveries move the sign to the right. A third delivery of three would exceed the limit, so the relay refuses it.'],
        [32,'At capacity','gate.Deliver(2)','The first relay reaches seven. The sign turns and the door collider switches off. The template is unchanged.'],
        [40,'Activate again','one.SetActive(false)\none.SetActive(true)','The same clone keeps its delivery count. OnEnable runs again. Awake and Start each ran just once.'],
        [56,'Second clone','Instantiate(source)','The second clone gets its own relay and door. Its delivery count starts at zero.'],
        [64,'Child relay','second.peer.Deliver(3)','The child has a capacity of three. Its delivery closes the shared door on the second clone. The root relay still has zero.']
    ].map(([offset,title,code,detail])=>{
        const [units,x,flip,collider,awake,enable,disable,start]=samples.slice(offset,offset+8);
        return {title,code,detail,units,x,flip,collider,awake,enable,disable,start,
            capacity:samples[offset===64?1:0],
            path:offset===64?'Clone B / Sign':offset===56?'Clone B / Station':'Clone A / Station'};
    });
    return `<section class="gantry" data-gantry="${esc(JSON.stringify(steps))}" aria-label="Inspect a recorded AssetBundle prefab" hidden>
        <div class="gantry-head"><span>Gantry</span><span>Simulator recording</span></div>
        <div class="gantry-rail">
            <div class="gantry-top"><span data-g-name></span><strong data-g-delivery></strong></div>
            <svg viewBox="0 0 480 117" aria-hidden="true" focusable="false">
                <g stroke="#394752" stroke-width="1" stroke-dasharray="3 5">
                    ${Array.from({length:8},(_,i)=>`<path d="M${30+i*60} 9v94"/>`).join('')}
                </g>
                <path d="M19 68H461" stroke="#85919f" stroke-width="2" />
                <path d="M18 61V76M462 61V76" stroke="#85919f" stroke-width="3" stroke-linecap="round" />
                <g data-g-sign>
                    <rect x="-22" y="13" width="44" height="32" rx="7" fill="#ffed46"/>
                    <path data-g-arrow d="M-11 29H10M3 22l7 7-7 7" fill="none" stroke="#16212b" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M0 45v20" stroke="#ffed46" stroke-width="3"/>
                    <circle cy="68" r="6" fill="#ffed46" stroke="#17212b" stroke-width="2"/>
                </g>
                ${Array.from({length:7},(_,i)=>`<rect data-g-box x="${36+i*60}" y="82" width="48" height="17" rx="3"/>`).join('')}
                <rect data-g-hit x="18" y="75" width="444" height="31" stroke="#59e5c9" stroke-width="2" stroke-dasharray="6 6" rx="6" fill="none"/>
            </svg>
            <div class="gantry-status"><span data-g-position></span><span data-g-collider></span></div>
        </div>
        <div role="group" aria-label="Prefab checkpoints" class="gantry-steps">
          ${steps.map((s,i)=>`<button type="button" data-g-step="${i}" aria-pressed="${i===0}">${i+1}. ${esc(s.title)}</button>`).join('')}
        </div>
        <div class="gantry-logic" aria-live="polite" aria-atomic="true">
            <div data-g-code></div><p data-g-detail></p>
        </div>
        <div class="gantry-counts">${['Awake','OnEnable','OnDisable','Start'].map(name=>`<span>${name}<b data-g-count></b></span>`).join('')}</div>
        <div class="gantry-foot"><span>Recorded steps · diagram</span><a href="https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/GantryTrial.cs">View C# on GitHub ↗</a></div>
    </section>`;
}
