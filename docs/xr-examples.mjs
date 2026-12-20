import {readFileSync} from 'node:fs';
import {verifyStation} from '../tools/station-measures.mjs';
import {esc} from './design.mjs';

const stations=[
    ['04','Pegboard','front',3],
    ['01','Controls','top',6],
    ['02','Grabs','front',6],
    ['03','Two hands','top',3],
    ['08','Claw','top',3],
    ['09','Door','front',7]
];

export function stationViewer(){
    const examples=stations.map(([id,name,plane,initial])=>{
        const proof=JSON.parse(readFileSync('Validation/simulator/station'+id+'.json','utf8'));
        const {checks,frames,fps,p95Ms}=verifyStation(proof);
        const {microseconds,input}=proof.comparison;
        const results=proof.comparison.checks.map(([,order,at,label,value])=>({order,at,label,value}));
        return {id,name,plane,initial,checks,frames,rate:fps.toFixed(2),p95:p95Ms.toFixed(2),results,
            mb:(proof.packageBytes/1e6).toFixed(2),late:microseconds.filter(n=>3*n>100000).length,input};
    });
    const options=examples.map(q=>`<option value="${q.id}"${q.id==='08'?' selected':''}>${q.id} · ${esc(q.name)}</option>`).join('');
    const table=examples.map(q=>`<tr><th scope="row"><a href="/reports/station${q.id}.json">${q.name}</a></th>
        <td>${q.checks}</td><td>${q.mb}</td><td>${q.rate}</td><td>${q.p95}</td><td>${q.late} / ${q.frames}</td></tr>`).join('');
    return `<section class="action-record game-lab xr-lab" data-xr-lab="${esc(JSON.stringify(examples))}" aria-label="XR hand input viewer">
        <div class="ar-head"><span>Hand paths</span><span>Generated input · Simulator</span></div>
        <div class="gl-fields">
            <label>Station<select data-xr-selected>${options}</select></label>
            <label>View<select data-xr-plane>
                <option value="top">From above</option><option value="front">From the front</option><option value="side">From the side</option>
            </select></label>
        </div>
        <div class="gl-legend"><span>○ Left hand</span><span>◇ Right hand</span><span>Filled while pinched</span></div>
        <svg class="gl-map" data-xr-map viewBox="0 0 440 252" role="img" aria-label="Hand positions relative to the starting camera"></svg>
        <div class="gl-scrub"><button type="button" aria-label="Previous XR check" data-xr-prev>←</button>
            <input type="range" min="1" max="1" value="1" aria-label="XR check" data-xr-step>
            <button type="button" aria-label="Next XR check" data-xr-next>→</button></div>
        <div aria-live="polite" aria-atomic="true">
            <div class="ar-time"><b data-xr-title></b><span data-xr-index></span></div>
            <div data-xr-result></div>
            <div class="xr-readings" data-xr-values></div>
        </div>
        <div class="gl-links"><span data-xr-stats></span><a data-xr-proof href="/reports/station08.json">View recording ↗</a></div>
    </section>
    <p>The diagram fits each scene to the available space. Distances are measured from the starting camera in centimetres. Lines show the supplied poses up to the selected check. A break means the replay moved to another object or stopped sending a pose. The two hands can act on the same frame.</p>
    <h3>Read the frame times</h3>
    <p>The replay advances gameplay by 1/30 second per update. The measured frame rate uses elapsed time. The last column counts intervals longer than the 30 fps budget. Select a station name to inspect its data.</p>
    <div class="table-wrap" tabindex="0"><table><thead><tr>
        <th>Station</th><th>Checks</th><th>SPK (MB)</th><th>Mean fps</th><th>p95 (ms)</th><th>Over budget</th>
    </tr></thead><tbody>${table}</tbody></table></div>`;
}
