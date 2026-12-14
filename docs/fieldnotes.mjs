export function fieldNotes(){
    const birds=['Puffin','Finch','Owl'];
    return `<section class="field-notes" data-field-notes aria-label="Play Field Notes">
        <div class="fn-game">
            <div class="fn-title"><strong>Field Notes</strong><output data-score>0 / 3</output></div>
            <div class="fn-view">
                <canvas width="640" height="360" data-live aria-label="Three birds on perches in front of a forest at sunrise."></canvas>
                ${birds.map((bird,i)=>`<button data-bird="${i}" aria-label="Focus on ${bird}" disabled><span>${bird}</span></button>`).join('')}
                <div class="fn-focus" hidden></div>
                <div class="fn-flash"></div>
                <div class="fn-grid" hidden></div>
            </div>
            <div class="fn-album">
                ${birds.map((bird,i)=>`<div data-print="${i}"><span>${bird}</span><canvas width="256" height="144" aria-label="Saved picture of the ${bird.toLowerCase()}" hidden></canvas></div>`).join('')}
            </div>
            <div class="fn-row">
                <button data-wide disabled>Zoom out</button><button data-shutter disabled>Shutter</button><button data-reset>Reset</button>
            </div>
            <p role="status" data-hint>Choose a bird to zoom in</p>
        </div>
        <div class="fn-inspector">
            <dl>
                <div><dt>Live texture</dt><dd>640 × 360</dd></div>
                <div><dt>Ortho size</dt><dd data-size>3.38</dd></div>
                <div><dt>Color pixels</dt><dd data-pixels>230,400</dd></div>
            </dl>
            <div class="fn-actions">
                <button data-grid aria-pressed="false">Show thirds</button>
                <button data-motion>Pause</button>
                <button data-run>Watch test run</button>
            </div>
            <span data-status role="status" aria-live="polite">Choose a bird with a click, tap or Enter. Each print adds 36,864 pixels.</span>
        </div>
        <noscript>Enable JavaScript here or open Field Notes in Unity.</noscript>
    </section>`;
}
