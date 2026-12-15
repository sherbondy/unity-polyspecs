export function stride(){
    return `<section data-stride class="stride" aria-label="Stride Sync race">
        <div class="stride-score"><span data-prompt>Launch mint first</span><span data-clock>READY</span></div>
        <canvas width="1140" height="622" role="img" aria-label="Amber on the upper lane and Mint below. Both walkers face right."></canvas>
        <div class="stride-console">
            <div class="stride-dial" aria-hidden="true"><b></b><i></i></div>
            <div class="stride-keys"><button type="button" data-runner="0">Mint</button><button type="button" data-runner="1">Amber</button><button type="button" data-runner="2">Reset</button></div>
        </div>
        <div class="stride-details">
            <div class="stride-stat"><span>Mint <output data-mint>0.000 m</output></span><span>Amber <output data-amber>0.000 m</output></span></div>
            <div class="stride-play"><button type="button" data-watch>Watch test run</button>
                <button type="button" data-pause disabled>Pause</button><button type="button" data-step disabled>Step</button>
                <button type="button" data-bones aria-pressed="false">Bones</button></div>
            <span role="status" data-log aria-live="polite">Use Tab and Space to release a walker. Distances follow the roots.</span>
        </div>
        <noscript>Enable JavaScript to play here or open Stride Sync in Unity.</noscript>
    </section>`;
}
