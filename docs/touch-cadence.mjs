import {readFileSync} from 'node:fs';
import {verifyContact,verifyDigitizer} from '../tools/touch-samples.mjs';

// Short gameplay windows, with the load between each pair excluded.
// Show the measured interval tail even when the average crosses 30 fps.
export function touchCadence(){
    const results=name=>JSON.parse(readFileSync('Validation/simulator/'+name+'.json','utf8'));
    const proof=results('contact');
    verifyContact(proof);
    verifyDigitizer(results('digitizer'));
    const rows=proof.cadence;
    const limit=1000/30, span=Math.ceil(Math.max(40,...rows.map(r=>r.p95))/5)*5;
    const chart=r=>{
        const end=+(100*r.p95/span).toFixed(3),cut=+(100*limit/span).toFixed(3);
        return `<svg class="touch-tail" preserveAspectRatio="none" viewBox="0 0 100 10" aria-hidden="true">
            <path d="M0 5H100" stroke="#354058" stroke-width="3"/>
            <path d="M0 5H${Math.min(end,cut)}" stroke="#69d8bc" stroke-width="3"/>
            ${end>cut?`<path d="M${cut} 5H${end}" stroke="#ffbf78" stroke-width="3"/>`:''}
            <path d="M${cut} 1V9" stroke="#e8edf5" stroke-width=".65"/>
        </svg>`;
    };
    const body=rows.map(r=>`<tr>
        <th scope="row">${r.scene}</th>
        <td>${r.intervals}</td><td>${(r.intervals*1000/r.ms).toFixed(2)}</td>
        <td><span>${chart(r)}${r.p95.toFixed(2)} ms</span></td>
    </tr>`).join('');
    return `<figure class="touch-cadence">
        <figcaption>Touch Samples <span>Lens Studio Simulator</span></figcaption>
        <table aria-label="Average frame rate and 95th percentile time between updates">
            <thead><tr><th>Scene</th><th>Intervals</th><th>Avg fps</th><th>P95</th></tr></thead>
            <tbody>${body}</tbody>
        </table>
        <p>Each bar shows the 95th percentile of the time between updates. The marker is the 33.33 ms budget for 30 fps. Amber shows time over budget.</p>
    </figure>`;
}
