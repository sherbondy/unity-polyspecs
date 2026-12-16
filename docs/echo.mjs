// The browser loads the same compiled game as the downloadable sample.
export function echo(){
    return `<section class="echo" data-echo aria-label="Play Echo Keys" aria-describedby="echo-help">
        <div class="echo-top">
            <div><span class="echo-name">Echo Keys</span><span class="echo-score" data-score>FREE PLAY</span></div>
            <button type="button" data-mute aria-label="Mute sound" aria-pressed="false" disabled>
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true">
                    <path d="M2 7h3l5-4v14l-5-4H2z"/><path data-wave d="M13 7a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12"/><path data-cross d="m13 8 5 5m0-5-5 5"/>
                </svg><span>Sound on</span>
            </button>
        </div>
        <div class="echo-display">
            <div class="echo-instruction"><span data-prompt role="status" aria-live="polite">Tuning keys…</span>
                <div data-steps aria-label="Phrase progress" role="img">${'<i></i>'.repeat(5)}</div>
            </div>
            <div data-bands role="img" aria-label="Live spectrum of the exported notes">${'<i></i>'.repeat(14)}</div>
        </div>
        <div class="echo-keys">${['C','E','G','A'].map((note,i)=>
            `<button type="button" data-note="${i}" aria-label="Play ${note}" aria-keyshortcuts="${i+1}" disabled><span>${note}</span><kbd>${i+1}</kbd></button>`).join('')}</div>
        <div class="echo-actions">
            <button type="button" data-play disabled>Play</button>
            <button type="button" data-reset disabled>Reset</button>
            <span class="echo-caption">C# · 24 kHz</span>
        </div>
        <div class="echo-footer" id="echo-help">Try a key or press Play for a memory game. With the keyboard focused, use 1–4. Sound starts on interaction.</div>
    </section>`;
}
