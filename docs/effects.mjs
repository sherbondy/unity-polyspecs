import {readFileSync} from 'node:fs';
import {recordedSheets} from '../tools/compare-sheets.mjs';

// Publish only the recorded corner coordinates of our own trial. Keep both
// sets of Float32 values so a visitor can inspect the difference on each axis.
export function effectsPlot(write){
    const {unity,simulator,perMode}=recordedSheets();
    const proof=JSON.parse(readFileSync('Validation/simulator/sheets.json','utf8'));
    write('reports/billboards.json',JSON.stringify({scriptSha256:proof.scriptSha256,unity,simulator,perMode}));
    const modes=['View','Horizontal','Vertical','Stretch','Freeform','Freeform + rotate'];
    function select(name,key,labels,init=0){
        return `<label>${name}<select data-pick="${key}">${labels.map((label,i)=>
            `<option value="${i}"${i===init?' selected':''}>${label}</option>`).join('')}</select></label>`;
    }
    return `<section class="effect-plot" data-billboards aria-label="Compare billboard geometry">
      <div class="effect-settings">
        ${select('Renderer','mode',modes,3)}
        ${select('Position in meters','location',['0, 0, 0','0.8, 0, 0','−0.35, 0.6, 0.2'],2)}
        ${select('Velocity in m/s','speed',['0, 1, 0','1, 0, 0','0.7, 1.1, 0','−1, 0.5, 1'],2)}
        ${select('Rotation in degrees','turn',['0, 0, 0','0, 0, 30','30, 0, 0','10, 35, 25'],3)}
      </div>
      <div class="effect-stage">
        <div class="effect-scenes">
          <div><span>Unity</span><svg viewBox="0 0 300 245" role="img" aria-label="Unity baked particle" data-shape="unity"></svg></div>
          <div><span>Lens Studio</span><svg viewBox="0 0 300 245" role="img" aria-label="Simulator particle" data-shape="simulator"></svg></div>
        </div>
        <div class="effect-angle"><label for="orbit-angle">View angle</label><input id="orbit-angle" type="range" min="-90" max="90" step="1" value="19"><output for="orbit-angle">19°</output></div>
      </div>
      <div class="effect-readings">
        <div><span>Pose</span><output data-case>—</output></div>
        <div><span>Largest difference</span><output data-error>—</output></div>
        <button type="button" data-worst>Show largest gap</button>
      </div>
      <p data-caption role="status">Loading measured vertices…</p>
      <details><summary>Inspect the four UV corners</summary>
        <div class="table-wrap" tabindex="0"><table><thead><tr><th>UV</th><th>Axis</th><th>Unity (m)</th><th>Lens (m)</th><th>Gap (µm)</th></tr></thead><tbody></tbody></table></div>
        <a href="/reports/billboards.json" download>Download all 288 pairs</a>
      </details>
    </section>`;
}
