import {recordedFilters} from '../tools/compare-filters.mjs';

const options=[
    ['palettecombined','Curve + filter'],
    ['palettecurve','Color curve'],
    ['palettekernel','Neighbor filter'],
    ['paletteedge','Color mix'],
    ['paletteinput','Unfiltered input'],
    ['classiccombined','Curve + filter · compatibility'],
    ['classiccurve','Curve · compatibility'],
    ['classickernel','Filter · compatibility'],
    ['classicedge','Mix · compatibility'],
    ['palettedial','Animated strength'],
    ['classicdial','Animated · compatibility'],
    ['palettegrade','Harbor Grade'],
    ['classicgrade','Harbor · compatibility'],
    ['palettedouble','Two color passes'],
    ['palettegreen','Green channel'],
    ['palettebypass','Toggle effect'],
    ['palette','Copy only']
];
export function filterViewer(write){
    const rows=recordedFilters();
    const samples={};
    for(const [id] of options){
        const {unity,simulator}=rows[id];
        samples[id]={unity,simulator};
        const {images,points,peaks}=rows[id];
        if(images)Object.assign(samples[id],{images,points,peaks});
    }
    write('reports/renderer-colors.json',JSON.stringify(samples));
    return `<section data-color-grid class="color-lab" aria-label="Camera color comparison">
      <div class="color-tools">
        <label>Renderer pass<select data-grade>${options.map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select></label>
        <label>Captured frame<select data-frame><option value="0">14</option><option value="1" selected>48</option><option value="2">84</option></select></label>
      </div>
      <div class="color-desk">
        <div class="color-bar">
        <div class="color-choices" aria-label="Image to inspect" role="group">
          ${['Source','Unity','Simulator'].map((k,i)=>`<button type="button" data-plane="${i}" aria-pressed="${i===2}">${k}</button>`).join('')}
        </div>
        <div class="color-choices" aria-label="Sampling area" role="group" data-areas>
          <button type="button" data-area="image" aria-pressed="true">Image</button>
          <button type="button" data-area="center" aria-pressed="false">Centers</button>
          <button type="button" data-area="edge" aria-pressed="false">Edges</button>
        </div>
        </div>
        <div data-pixel-view>
            <canvas width="96" height="64" tabindex="0" aria-label="Inspect individual pixels. Select a pixel or move with the arrow keys." aria-describedby="color-instructions"></canvas>
            <i aria-hidden="true"></i>
        </div>
        <div data-swatches role="radiogroup" aria-label="Sampled colors"></div>
        <div class="color-help" id="color-instructions">Select a pixel or move with the arrow keys. Coordinates start at the bottom left.</div>
        <div class="color-key"><span data-setting>Loading measurements…</span><span data-peak></span></div>
      </div>
      <div class="color-comparison" aria-live="polite" aria-atomic="true">
        ${['Source','Unity','Simulator'].map(k=>`<div><i aria-hidden="true"></i><span>${k}</span><output>—</output></div>`).join('')}
      </div>
      <div class="color-foot"><span data-swatch></span><a data-proof href="/reports/urp-palettecombined.json">View report ↗</a></div>
    </section>`;
}
