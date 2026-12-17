import {readFileSync} from 'node:fs';
import {verifyCamera} from '../tools/camera-evidence.mjs';

const styles=[['colorgamma','Gamma · LDR'],['colorlinear','Linear · LDR'],['colorhdr','Linear · HDR']];
const stages=[
    'Bypass','Outside the box','Blend distance','Inside the box','Neutral + vignette',
    'Mixer + wheels','Curves','Lower red midtones','Raise red midtones','Remove the red key',
    'Lookup at 65%','Lookup at 100%','ACES','Split toning','Shadows + highlights','Tint with ACES','Restore bypass'
];
export function volumeViewer(write){
    const data={};
    for(const [id] of styles){
        const proof=JSON.parse(readFileSync('Validation/simulator/'+id+'.json','utf8'));
        verifyCamera(proof,id);
        const {reference:{points,rgb:unity,exposure},rows:simulator,scores}=proof.comparison;
        data[id]={points,unity,simulator,exposure,peaks:scores.map(s=>s.peak)};
    }
    write('reports/volume-colors.json',JSON.stringify(data));
    return `<section class="color-lab volume-lab" data-volume-lab aria-label="Color grading measurements">
        <div class="color-tools">
            <label>Grading settings<select data-profile>${styles.map(([id,title])=>`<option value="${id}"${id==='colorlinear'?' selected':''}>${title}</option>`).join('')}</select></label>
            <label>Recorded step<select data-effect>${stages.map((title,i)=>`<option value="${i}"${i===11?' selected':''}>${String(i+1).padStart(2,'0')} · ${title}</option>`).join('')}</select></label>
        </div>
        <div class="color-desk">
            <div class="color-choices" role="group" aria-label="Compare samples">
                <button type="button" aria-pressed="true" data-grade-pair="input">Before / after</button>
                <button type="button" aria-pressed="false" data-grade-pair="unity">Unity / Simulator</button>
                <button type="button" aria-pressed="false" data-grade-pair="error">Error ×40</button>
            </div>
            <div class="volume-caption" data-legend>Loading the two recorded images…</div>
            <div data-swatches role="radiogroup" aria-label="24 color samples" aria-describedby="grade-help"></div>
            <div class="volume-points">
                <span id="grade-help">Select a tile or use arrow keys</span>
                <select aria-label="Sample within tile" data-grade-point>
                    <option value="0">Lower left</option>
                    <option value="1" selected>Center</option>
                    <option value="2">Upper right</option>
                </select>
            </div>
        </div>
        <div class="color-comparison" aria-live="polite" aria-atomic="true">${['Before','Unity','Simulator'].map(name=>`<div><i aria-hidden="true"></i><span>${name}</span><output>—</output></div>`).join('')}</div>
        <div class="volume-footer">
            <span data-readout></span>
            <button type="button" data-peak-point disabled>Find largest error</button>
        </div>
    </section>`;
}
