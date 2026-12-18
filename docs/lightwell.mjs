// A compact view of the scene. The exported game owns the board and actions.
export function lightwell(){
    return `<section class="well" data-lightwell aria-label="Lightwell circuit game" aria-describedby="well-help">
        <div class="well-top">
            <div class="well-title"><span aria-hidden="true"><svg width="22" height="22" viewBox="0 0 22 22"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M2 15h18M4 18h14M8 21h6"/><path d="M3 12a8 8 0 1 1 16 0" fill="currentColor"/></svg></span> Lightwell</div>
            <div class="well-modes" role="group" aria-label="Simulated input">
                <button type="button" data-mode="ray" aria-pressed="true">Ray</button>
                <button type="button" data-mode="poke" aria-pressed="false">Poke</button>
            </div>
        </div>
        <div class="well-console">
            <div class="well-screen">
                <div class="well-score"><span data-stage>PUZZLE 1 / 3</span><span data-stars>0 / 3 stars</span></div>
                <div class="well-board" role="group" aria-label="Five by five circuit. Rotate a path clockwise."></div>
            </div>
            <div class="well-side">
                <div class="well-readout">
                    <div class="well-eyebrow">Connect the sun</div>
                    <div data-status role="status" aria-atomic="true">Loading paths…</div>
                </div>
                <div class="well-actions">
                    <button type="button" data-action="hint" disabled>Hint</button>
                    <button type="button" data-action="undo" disabled>Undo</button>
                    <button type="button" data-action="reset" disabled>Reset</button>
                </div>
                <div class="well-counts" aria-label="C# collection sizes">
                    <div><span>Powered tiles</span> <b data-powered>–</b></div>
                    <div><span>Undo depth</span> <b data-depth>–</b></div>
                </div>
            </div>
        </div>
        <div id="well-help">Select a path to turn it clockwise. Use Tab or the arrow keys to move between paths, then Enter or Space to turn.</div>
    </section>`;
}
