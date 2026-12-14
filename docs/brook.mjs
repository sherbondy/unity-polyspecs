export function brook(){
    return `<section class="brook" data-brook aria-label="Play Glowbrook">
        <div class="brook-game">
            <header><strong>GLOWBROOK</strong><span><output data-count>0 / 3</output> lights</span></header>
            <div class="brook-table">
                <canvas width="1368" height="756" aria-label="Three lily islands connected by two drawbridges. Choose a numbered firefly or go Home."></canvas>
                <button type="button" data-lily="1" aria-label="Lily 1">1</button>
                <button type="button" data-lily="2" aria-label="Lily 2">2</button>
                <button type="button" data-lily="3" aria-label="Lily 3">3</button>
                <button type="button" data-lily="0">Home</button>
            </div>
            <p role="status" data-hint>Choose a firefly to start</p>
            <div class="brook-row"><button type="button" data-swap>Swap bridges</button><button type="button" data-reset>Reset</button></div>
        </div>
        <div class="brook-panel">
            <div class="brook-state"><span>Open bridge<output data-gate>Left</output></span>
                <span>Route<output data-path>Ready</output></span><span>Crossings<output data-crossings>0</output></span>
            </div>
            <div class="brook-tools">
                <button type="button" data-floor aria-pressed="false">Show NavMesh</button>
                <button type="button" data-run>Watch test run</button>
                <button type="button" data-hold disabled>Pause</button>
                <button type="button" data-next disabled>Step</button>
            </div>
            <span data-message role="status" aria-live="polite">Hover or focus a lily to inspect the route. Press Enter to travel.</span>
        </div>
        <noscript>Enable JavaScript to play here or open Glowbrook in the Arcade starter.</noscript>
    </section>`;
}
