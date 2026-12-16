import {readFileSync} from 'node:fs';
import {clothFrames} from '../tools/cloth-traces.mjs';

export function clothViewer(write){
    const proof=JSON.parse(readFileSync('Validation/simulator/cloth-50.json'));
    const sheets=clothFrames(proof);
    const choices=proof.cloth.rows.map((r,i)=>{
        write('reports/cloth/sheet-'+i+'.bin',sheets[i]);
        const label=r.name[0].toUpperCase()+r.name.slice(1);
        return `<option value="${i}" data-frame="${r.peakFrame}" data-peak="${r.peakMm}" data-vertex="${r.peakVertex}"${i===1?' selected':''}>${label}</option>`;
    }).join('');
    return `<section class="cloth-replay" data-cloth aria-label="Cloth mesh comparison">
      <header>
        <select aria-label="Cloth test" data-sheet>${choices}</select>
        <div class="cloth-modes" role="group" aria-label="Surface">
          <button type="button" data-surface="lens" aria-pressed="true">Lens</button>
          <button type="button" data-surface="unity" aria-pressed="false">Unity</button>
          <button type="button" data-surface="gap" aria-pressed="false">Distance</button>
        </div>
      </header>
      <div class="cloth-stage">
        <canvas data-mesh width="1200" height="800" aria-label="Recorded sheet with thirteen fixed vertices" role="img"></canvas>
        <div data-loading role="status">Loading recorded positions…</div>
        <span class="cloth-key"><i></i>13 pins</span>
        <span class="cloth-ramp" data-ramp hidden>0 <i></i><span data-scale></span></span>
      </div>
      <fieldset data-controls disabled>
        <div class="cloth-player">
          <button data-play type="button">Play</button>
          <input data-scrub aria-label="Recorded frame" type="range" min="1" max="110" step="1" value="55">
          <span data-stamp></span>
        </div>
        <div class="cloth-player">
          <label for="cloth-angle">Orbit</label>
          <input id="cloth-angle" data-orbit type="range" min="-85" max="85" step="1" value="32">
          <span data-angle></span>
        </div>
        <footer>
          <div><span>Mean distance</span><strong data-mean></strong></div>
          <div><span>Max distance</span><strong data-max></strong></div>
          <button type="button" data-peak>Jump to peak</button>
        </footer>
      </fieldset>
    </section>`;
}
