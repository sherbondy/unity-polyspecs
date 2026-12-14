export function rail(){
    return `<section class="rail-player" data-rail aria-label="Play the exported Pocket Rail game">
        <div class="rail-stage">
            <div class="rail-top"><strong>POCKET RAIL</strong><span data-rail-count>0 / 5</span></div>
            <canvas width="1540" height="915" aria-label="A small railway with gold parcels above and blue parcels below"></canvas>
            <p class="rail-hint" role="status"></p>
            <div class="rail-keys">
                <button type="button" data-line="sun" aria-pressed="false">Sun</button>
                <button type="button" data-line="moon" aria-pressed="false">Moon</button>
                <button type="button" data-line="reset">Reset</button>
            </div>
        </div>
        <div class="rail-panel">
            <div class="rail-window">
                <span>Clip time <output data-time>0.128</output></span>
                <span>Sun <output data-bright>1.00</output></span>
                <span>Moon <output data-dark>0.00</output></span>
            </div>
            <div class="rail-bar" aria-hidden="true"><div></div></div>
            <div class="rail-tools"><button type="button" data-demo>Watch test run</button>
                <span><button type="button" data-pause disabled>Pause</button><button type="button" data-step disabled>Step</button></span>
            </div>
            <span data-rail-status role="status" aria-live="polite">Tab to a line and press Space to switch.</span>
        </div>
        <noscript>Enable JavaScript to play here or open Pocket Rail in the Arcade starter.</noscript>
    </section>`;
}
