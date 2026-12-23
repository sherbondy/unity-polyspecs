import {readFileSync} from 'node:fs';
import {cutsceneViewerData} from '../tools/cutscene-measures.mjs';

export function timelineChart(write){
    const proof=JSON.parse(readFileSync('Validation/simulator/cutscene.json'));
    const {format,frames,source,series,clock,p95,fps,late}=cutsceneViewerData(proof,readFileSync('Validation/cutscene.bin.gz'));
    const url='reports/timeline-'+source.slice(0,16)+'.json';
    const buffer=Buffer.alloc(frames*(9+8*series.length)*4);
    let offset=0;
    for(const samples of [clock,...series.map(s=>s.frames)])
        for(const frame of samples)for(const value of frame){
            buffer.writeFloatLE(value,offset);
            offset+=4;
        }
    if(offset!==buffer.length)throw Error('Truncated Timeline chart');
    write(url,JSON.stringify({format,frames,source,data:buffer.toString('base64')}));
    return `<section class="flights timeline" data-timeline data-source="${source}" data-url="/${url}" aria-label="Compare recorded Timeline frames">
        <div class="fl-head"><strong>Timeline · 12 objects</strong>
            <span><i class="tl-reference"></i>Unity player</span>
            <span><i class="tl-sample"></i>Simulator</span></div>
        <div class="fl-body">
            <div class="fl-plane">
                <div class="fl-orientation">
                    <label>Target <select data-object disabled>${series.map(({label},i)=>'<option value="'+i+'">'+label+'</option>').join('')}</select></label>
                    <label>View <select data-view disabled><option value="02">Top · XZ</option><option value="01">Front · XY</option><option value="21">Side · ZY</option></select></label>
                </div>
                <canvas role="img" width="720" height="424" aria-label="Positions of the target in Unity and Lens Studio"></canvas>
                <div class="tl-caption"><span data-active></span><span data-clock></span></div>
            </div>
            <dl>
                <div><dt>Position gap</dt><dd data-distance>…</dd></div>
                <div><dt>Rotation gap</dt><dd data-angle>…</dd></div>
                <div><dt>Nested Timeline</dt><dd data-sub>…</dd></div>
                <div><dt>Simulator frame</dt><dd data-dt>…</dd></div>
            </dl>
        </div>
        <div class="tl-controls">
            <div class="tl-ruler" aria-hidden="true">
                <span>Active</span><div data-activity></div>
                <span>Nested</span><div data-nested></div>
                <span>Volume</span><div data-volume></div>
            </div>
            <div class="fl-scrub">
                <button type="button" aria-label="Previous Timeline frame" data-back disabled>←</button>
                <input type="range" min="1" max="${frames}" value="1" step="1" aria-label="Timeline frame" disabled>
                <button type="button" aria-label="Next Timeline frame" data-forward disabled>→</button>
                <output>1 / ${frames}</output>
            </div>
            <div class="fl-foot">
                <button type="button" data-peak disabled>Largest gap</button>
                <button type="button" data-child disabled>Nested start</button>
                <button type="button" data-signal disabled>Signal</button>
            </div>
            <p role="status">Loading the two recordings…</p>
        </div>
        <div class="tl-metrics">Simulator · ${fps.toFixed(1)} fps average · ${p95.toFixed(2)} ms p95 · ${late} of ${frames} frames over 33.33 ms</div>
        <noscript>Enable JavaScript to inspect the captured frames.</noscript>
    </section>`;
}
