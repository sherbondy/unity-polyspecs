// The graph is a measurement view, using the original position samples
// from the two independent recordings and no source game art.
export function arcMap(){
    return `<section class="arc-map" aria-label="Workshop Pinball comparison" data-arc-map>
    <div class="arc-head"><strong>Pinball</strong><span>Unity player and signed Lens</span></div>
    <div class="arc-main">
        <svg class="arc-plot" viewBox="0 0 244 244" role="img" aria-label="Measured body positions in world space">
            <defs>
                <pattern id="arc-grid" width="22" height="22" patternUnits="userSpaceOnUse" x="1" y="1">
                    <path d="M22 0H0V22" fill="none" stroke="currentColor" stroke-opacity=".12"/>
                </pattern>
                <linearGradient id="arc-track" x1="0" y1="0" x2="1" y2="1">
                    <stop stop-color="#b0faf0"/><stop offset="1" stop-color="#39cca4"/>
                </linearGradient>
            </defs>
            <rect width="244" height="244" fill="url(#arc-grid)"/>
            <g data-arc-bodies></g>
            <g fill="none" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round">
                <path data-arc-trace stroke="url(#arc-track)"/>
                <path data-arc-trace stroke="#ffbf82"/>
            </g>
            <g data-arc-mark></g>
        </svg>
        <div class="arc-results">
            <div class="arc-legend"><span>Ball 1</span><span>Ball 2</span></div>
            <div class="arc-stat"><span>Largest position gap</span><b data-arc-delta>—</b></div>
            <div class="arc-stat"><span>Contacts</span><b data-arc-hits>—</b></div>
            <div class="arc-stat"><span>Flippers</span><b data-arc-held>—</b></div>
            <div class="arc-stat"><span>Simulator interval</span><b data-arc-ms>—</b></div>
        </div>
    </div>
    <div class="arc-timeline">
        <label for="arc-cursor">Frame <output for="arc-cursor" data-arc-frame>—</output></label>
        <input id="arc-cursor" type="range" min="1" max="320" value="285" step="1" disabled>
    </div>
    <div class="arc-actions">
        <button type="button" data-arc-jump="182" disabled>Second ball</button>
        <button type="button" data-arc-jump="error" disabled>Largest gap</button>
        <button type="button" data-arc-jump="slow" disabled>Slowest frame</button>
    </div>
    <p data-arc-caption>Reading the Unity and Lens samples…</p>
</section>`;
}
