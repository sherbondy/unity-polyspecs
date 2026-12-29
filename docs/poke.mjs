import {readFileSync} from 'node:fs';
import {verifyKeystone} from '../tools/keystone-measures.mjs';

// Keystone records both IUIInteractor models at the start of Update, before
// issuing the next input. Keep selection, pointer edges and onClick distinct.
function samples(data, start, end, ray=false){
    const read=(i,col)=>data.readFloatLE((i*81+col)*4);
    return Array.from({length:end-start+1},(_,n)=>{
        const i=start+n;
        const value=col=>read(i,col);
        const delta=col=>value(col)-read(start-1,col);
        const distance=ray?value(50)*1000:(1-value(75))*1000;
        const over=ray?value(40)===1:value(63)===1;
        if(!ray&&value(20)!==Number(start===52))throw Error('Keystone click mode');
        return [i+1,Math.round(distance*10)/10,Number(over),value(ray?38:19),delta(9),delta(10),delta(11)];
    });
}

export function pokeChart(){
    const proof=JSON.parse(readFileSync('Validation/simulator/keystone.json'));
    const stages=verifyKeystone(proof);
    const pairs=['desktop','lens'].map(source=>{
        const data=Buffer.from(proof.keystone[source],'base64').subarray(4*(2+stages.length));
        if(stages.length!==75||data.length!==4*75*81)throw Error('Incomplete Keystone recording');
        return [samples(data,40,50),samples(data,52,60),samples(data,24,29,true)];
    });
    const trace=JSON.stringify(pairs);
    if(!/^[[\]0-9.,-]+$/.test(trace))throw Error('Expected only finite measurements');
    return `<section class="flights poke" aria-label="Recorded XRI button events" data-poke="${trace}">
        <div class="fl-head"><strong>World-space button</strong>
            <select aria-label="Interaction" disabled>
                <option value="0">Poke · click on release</option>
                <option value="1">Poke · click on down</option>
                <option value="2">Ray · release outside</option>
            </select>
        </div>
        <div class="pk-board">
            <div class="pk-stage">
                <svg viewBox="0 0 360 162" fill="none" stroke="currentColor" role="img" aria-label="Side view of the poke">
                    <g data-probe>
                        <path d="M37 87H303M39 81v12M299 81v12" stroke="#64787f" stroke-dasharray="3 4"/>
                        <path d="M300 29v111" stroke-dasharray="2 4" stroke="#a8c7d0"/>
                        <rect x="300" y="46" width="13" height="82" rx="3" class="pk-target"/>
                        <g data-tip>
                            <path d="M-400 68h357q34 0 41 13Q1 87-2 93q-6 13-27 13h-371" stroke="#a5cbda" fill="#243744" stroke-width="1.5"/>
                            <path d="M-32 73q16 0 23 8h-20q-7 0-3-8Zm-37-4 3 8m-3 28 3-10m-9 10 3-6" stroke="#87a9bb"/>
                            <circle r="10" cy="87" stroke="#7babff" stroke-width="2.5"/>
                        </g>
                        <circle data-second cy="87" r="4.3" stroke="#101821" fill="#78f6cb"/>
                    </g>
                    <g data-beam visibility="hidden">
                        <path d="M21 88H338" stroke="#62747e" stroke-dasharray="3 4"/>
                        <rect x="31" y="64" width="91" height="48" rx="4" class="pk-target"/>
                        <g data-aim stroke="#7babff">
                            <path d="M-16 88H16M0 72v32"/>
                            <circle cy="88" r="11" stroke-width="2.5"/>
                        </g>
                        <circle data-hit cy="88" r="4.3" stroke="#101821" fill="#78f6cb"/>
                    </g>
                    <g fill="#c7d5df" stroke="none" font-size="13">
                        <text x="20" y="27" data-view>Side view</text>
                        <text x="339" y="27" text-anchor="end" fill="#fff" data-readout></text>
                        <text x="20" y="145" font-size="14" font-weight="550" fill="#78f6cb" data-contact></text>
                    </g>
                </svg>
            </div>
            <div class="pk-events" role="group" aria-label="Button events since the start of each sequence">
                <div><span>Events</span><span>Down</span><span>Up</span><span>Click</span></div>
                <div data-player><span><i class="pk-player"></i>Unity</span><b></b><b></b><b></b></div>
                <div data-lens><span><i class="pk-lens"></i>Simulator</span><b></b><b></b><b></b></div>
            </div>
        </div>
        <div class="fl-scrub">
            <button type="button" aria-label="Previous observation" data-prev disabled>←</button>
            <input type="range" min="1" value="6" step="1" aria-label="Interaction step" disabled>
            <button type="button" aria-label="Next observation" data-next disabled>→</button>
            <output></output>
        </div>
        <div class="fl-foot">
            <button type="button" data-cue="over" disabled>Hover</button>
            <button type="button" data-cue="select" disabled>Select</button>
            <button type="button" data-cue="down" disabled>Down</button>
            <button type="button" data-cue="up" disabled>Up</button>
            <button type="button" data-cue="out" disabled>Exit</button>
        </div>
        <p role="status">Step through the Unity and Simulator recordings.</p>
    </section>`;
}
