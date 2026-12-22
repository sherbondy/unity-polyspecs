import {readFileSync} from 'node:fs';
import {flockViewerData} from '../tools/flock-measures.mjs';

export function flockChart(write){
    const proof=JSON.parse(readFileSync('Validation/simulator/flock.json'));
    const data=flockViewerData(proof,readFileSync('Validation/flock.bin.gz'));
    const url='reports/flock-view-'+data.source.slice(0,16)+'.json';
    write(url,JSON.stringify(data));
    return `<section class="flights" data-flights data-source="${data.source}" data-url="/${url}" aria-label="Compare flock paths">
        <div class="fl-head"><strong>Recorded flight</strong>
            <span><i class="fl-player"></i>Unity player</span><span><i class="fl-lens"></i>Simulator</span></div>
        <div class="fl-body">
            <div class="fl-plane">
                <canvas role="img" aria-label="Two flight paths overlaid, with nearby agents" width="680" height="560"></canvas>
                <div class="fl-orientation">
                    <label>View <select data-view><option value="02">Top · XZ</option><option value="01">Side · XY</option><option value="21">Side · ZY</option></select></label>
                    <label>Agent <select data-select>${Array.from({length:data.agents},(_,i)=>'<option value="'+i+'">'+String(i+1).padStart(2,'0')+'</option>').join('')}</select></label>
                </div>
            </div>
            <dl>
                <div><dt>Position gap</dt><dd data-gap>…</dd></div>
                <div><dt>Heading gap</dt><dd data-angle>…</dd></div>
                <div><dt>Neighbors</dt><dd data-count>…</dd></div>
                <div><dt>Within 1 cm and 1°</dt><dd data-met>…</dd></div>
            </dl>
        </div>
        <div class="fl-scrub">
            <button type="button" aria-label="Previous frame" data-back disabled>←</button>
            <input type="range" min="1" max="${data.frames}" value="1" step="1" aria-label="Recorded frame" disabled>
            <button type="button" aria-label="Next frame" data-forward disabled>→</button>
            <output>1 / ${data.frames}</output>
        </div>
        <div class="fl-foot"><p role="status">Loading the two recordings…</p>
            <button type="button" data-split disabled>First split</button></div>
        <noscript>Enable JavaScript to inspect the two runs frame by frame.</noscript>
    </section>`;
}
