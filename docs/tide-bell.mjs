export function harbor(){
    return `<section class="tide" data-tide aria-label="Tide Bell practice board">
    <div class="tide-head">
        <div><span class="tide-label">Practice board</span><strong data-course>Tide Bell</strong></div>
        <div class="tide-steps" aria-hidden="true"><i></i><i></i><i></i></div>
    </div>
    <div class="tide-stage" data-surface>
        <canvas width="920" height="674" aria-label="Steer by pressing or dragging across the water. Three bell targets are also keyboard buttons."></canvas>
        ${['left','middle','right'].map((side,i)=>`<button type="button" data-bell="${i}" aria-label="Sail to bell ${i+1} on the ${side}"></button>`).join('')}
    </div>
    <div class="tide-line">
        <span data-call role="status" aria-live="polite">Loading the course…</span>
        <button type="button" data-again hidden>Play again</button>
    </div>
    <div class="tide-deck">
        <div class="tide-slot" role="group" aria-label="Hand ray">
            <button type="button" data-slot="1" aria-pressed="true">Left hand</button>
            <button type="button" data-slot="2" aria-pressed="false">Right hand</button>
        </div>
        <button type="button" data-chimes aria-pressed="false">Sound off</button>
    </div>
    </section>`;
}
