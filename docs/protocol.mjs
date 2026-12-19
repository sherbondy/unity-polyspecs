import {readFileSync} from 'node:fs';
import {esc} from './design.mjs';
import {verifyProtocol,protocolRows} from '../tools/protocol-evidence.mjs';

// The record contains the same five responses twice. Preserve both sides
// so that the labels always reflect measured values, including null fields.
export function protocolViewer(){
    const proof=JSON.parse(readFileSync('Validation/simulator/protocol.json'));
    verifyProtocol(proof);
    const [unity,lens]=['reference','simulator'].map(k=>protocolRows(proof.comparison[k]));
    const data=unity.map((u,i)=>[u,lens[i]]);
    const buttons=['Normal','Empty','Redirect','Error','Upload'].map((label,i)=>
        `<button type="button" data-case="${i}" aria-pressed="${!i}">${label}</button>`).join('');
    return `<figure class="action-record wire-record" data-protocol="${esc(JSON.stringify(data))}" aria-label="Recorded HTTP responses" hidden>
        <div class="ar-head"><span>Response inspector</span><span>Unity 6.7 · Lens Studio</span></div>
        <div class="ar-links" role="group" aria-label="Choose a server response">${buttons}</div>
        <div aria-live="polite" aria-atomic="true">
            <div class="wire-route"><strong data-route></strong><span data-code></span></div>
            <div class="wire-stages" aria-label="Response in transmission order">
                <div><span>Header</span><b data-header></b><small>X-Line</small></div>
                <div><span>Body</span><b data-size></b><small>Downloaded</small></div>
                <div><span>Trailer</span><b data-trailer></b><small>X-Line</small></div>
            </div>
            <div class="wire-caption" data-comment></div>
            <div class="wire-results" role="table" aria-label="Final fields from both runs">
                <div role="row"><span role="columnheader">Field</span><span role="columnheader">Unity</span><span role="columnheader">Simulator</span></div>
                ${[['duplicate','X-Dup'],['sent','X-Size'],['callback','X-Round¹']].map(([key,name])=>
                    `<div role="row"><span role="rowheader">${name}</span><span role="cell" data-unity="${key}"></span><span role="cell" data-lens="${key}"></span></div>`).join('')}
            </div>
        </div>
        <div class="wire-note">¹ Read in the completion callback. X-Size counts uploaded bytes.</div>
    </figure>`;
}
