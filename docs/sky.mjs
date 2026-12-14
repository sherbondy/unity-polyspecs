export function skyDial(){
    const dial=(side,label)=>`<span class="sky-dial ${side}" data-dial="${side}" tabindex="0" role="slider" aria-label="${label} signal" aria-describedby="sky-keys" aria-valuemin="0" aria-valuemax="359" aria-valuenow="0"></span>`;
    return `<section class="sky-play" data-sky aria-label="Interactive Sky Dial sample">
        <div class="sky-display">
            <canvas aria-hidden="true" width="1920" height="1200"></canvas>
            ${dial('west','West')}${dial('east','East')}
            <button class="sky-reset" type="button" aria-label="Reset signals"></button>
        </div>
        <div class="sky-tools"><span><i></i> <span data-sky-kind>Starting the sample</span></span>
            <span><button type="button" data-sky-restart>Reset</button><button type="button" data-sky-demo>Watch test run</button></span></div>
        <div class="sky-details"><span><i></i> West <samp data-west>…</samp></span><span><i></i> East <samp data-east>…</samp></span>
            <span>Links <samp data-score>0 / 3</samp></span></div>
        <p data-sky-hint></p>
        <p id="sky-keys">Tab to a dial and use the arrow keys to turn it. Hold Shift for larger steps.</p>
        <div class="sky-live" role="status" aria-live="polite" aria-atomic="true"></div>
        <noscript>Enable JavaScript to play here, or open Sky Dial in the Arcade starter.</noscript>
    </section>`;
}
