// A small control surface for the compiled picker in Manual/Rebinding.md.
function hand(side){
    return `<svg viewBox="0 0 34 34" width="30" height="30" fill="none" aria-hidden="true">
      <g stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" ${side===1?'transform="translate(34 0) scale(-1 1)"':''}>
        <path d="M22 30c4-3.8 6-8 5-13l-2.1-7c-.75-2.2-3.95-1.45-3.4 1l1 4.1-2.7-9.25c-.8-2.7-4.1-1.8-3.6.95L18 15l-3.7-10c-1-2.6-4.45-1.2-3.55 1.25l3.65 10.4-1.8-2.5c-2.4-3.4-6-2.45-7.4.85-.45 1.2.65 2.35 1.65 1.8l1.35-.8c1.4-.9 2.5-.1 3.5 1.5l1.1 1.85c1.1 2.1-.9 3.4-2.35 2.25l-2.15-1.8c-1.8-1.6-4.1.25-2.4 2.15l4.3 4.5c1.6 1.8 2.9 2.75 4.4 3.55"/>
        <path d="M4.5 9 3 6.2M8.4 9l.1-2.2M3.2 12l-2-1"/>
      </g></svg>`;
}
export function picker(){
    const input=(name,label,mark)=>`<button type="button" data-inject="${name}">${mark}<span>${label}</span></button>`;
    return `<section class="control-picker" data-picker aria-label="Rebinding demo">
      <header><span>Flight <i>/</i> Launch</span><span class="picker-state" data-picker-state>Loading</span></header>
      <div class="picker-signal">
        <div><span>Current control</span><strong data-picker-control>Space</strong></div>
        <svg viewBox="0 0 132 94" class="flight-mark" aria-hidden="true" fill="none">
            <g stroke="#536185" stroke-width=".6"><circle cx="66" cy="47" r="36"/><circle cx="66" cy="47" r="43" stroke-dasharray="1.1 3.1"/><path d="M6 47h17m86 0h17M66 16v6m0 50v7"/></g>
            <g class="flight-ship"><path d="m66 21 23 42-23-9-23 9Z" fill="#64e8c0"/><path d="m66 21 0 33-23 9Z" fill="#c5ffed"/><path d="m55 64 11-4 11 4-11 10Z" fill="#ffdb52"/></g>
        </svg>
        <div><span>Launches</span><strong data-launches>0</strong></div>
      </div>
      <div class="picker-path"><span>effectivePath</span><samp data-picker-path>&lt;Keyboard&gt;/space</samp></div>
      <div class="picker-pad">
        ${input('space','Space','<kbd aria-hidden="true">␣</kbd>')}${input('q','Q','<kbd aria-hidden="true">Q</kbd>')}
        ${input('left','Left pinch',hand(1))}${input('right','Right pinch',hand(2))}
      </div>
      <div class="picker-options">
        <button type="button" data-picker-command="1">Change control</button><button type="button" data-picker-command="3">Save</button>
        <button type="button" data-picker-command="4" disabled>Reload</button><button type="button" data-picker-command="5">Defaults</button>
      </div>
      <output data-picker-note aria-live="polite" aria-atomic="true">Choose a control to test it.</output>
      <noscript>Enable JavaScript to run the C# example.</noscript>
    </section>`;
}
