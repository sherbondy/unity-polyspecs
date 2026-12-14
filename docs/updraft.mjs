export function updraft(){
    return `<section class="updraft" data-updraft aria-label="Updraft interactive XRI sample">
        <div class="up-toolbar">
            <div class="up-source" role="group" aria-label="Hand input">
                <button type="button" data-mode="ray" aria-pressed="true">Ray</button>
                <button type="button" data-mode="poke" aria-pressed="false">Poke</button>
            </div>
            <button type="button" class="up-run" data-run>Run two-hand test</button>
        </div>
        <div class="up-valley">
            <canvas width="880" height="680" aria-label="Balloon valley, Wind dial, Lift rail and flight controls"></canvas>
            <div class="up-keys">
                <div role="slider" tabindex="0" data-key="Heading" aria-label="Wind" aria-valuemin="1"
                    aria-valuemax="5" aria-valuenow="3" aria-describedby="up-help"></div>
                <div role="slider" tabindex="0" data-key="Lift" aria-label="Lift" aria-valuemin="1"
                    aria-valuemax="5" aria-valuenow="1" aria-describedby="up-help"></div>
                <button type="button" data-key="Launch" aria-label="Fly" aria-disabled="true"></button>
                <button type="button" data-key="Reset" aria-label="Reset flight"></button>
            </div>
        </div>
        <div class="up-read">
            <dl>
                <div><dt>Wind</dt><dd data-wind>3 → 1</dd></div>
                <div><dt>Lift</dt><dd data-lift>1 → 4</dd></div>
                <div><dt>Balloon</dt><dd data-detail>LOD 0</dd></div>
            </dl>
            <div class="up-strip"><span data-hand="1">Left</span><span data-hand="2">Right</span></div>
            <p role="status" data-result>Match both gold marks</p>
            <p id="up-help">Drag or tap either gauge. On a keyboard, Tab to a gauge and use the arrow keys. Escape cancels a drag.</p>
        </div>
        <noscript>Open Updraft in the Unity starter to play without JavaScript.</noscript>
    </section>`;
}
