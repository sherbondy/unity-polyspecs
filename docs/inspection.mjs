import {bindings} from './reference.mjs';
import {keySlug} from './render.mjs';

export function touchView(copy){
    copy('Validation/Fixtures/touches/reference.json','reports/touch-reference.json');
    return `<section class="inspect touch-view" data-touch-view aria-label="Unity touch recording">
        <div class="inspect-head">
            <label>Recorded sequence<select data-sequence>
                <option value="5">Two fingers</option>
                <option value="8">Cancel one contact</option>
                <option value="11">Tap in one frame</option>
                <option value="14">Move in one frame</option>
                <option value="19">Reuse a finger</option>
                <option value="23">Cancel in one frame</option>
                <option value="26">Two fast taps</option>
            </select></label>
            <div class="touch-clock"><span>Unity Input System</span><output data-clock>Waiting for data</output></div>
        </div>
        <div class="touch-paper">
            <svg viewBox="0 0 592 344" role="img" aria-label="Reported screen positions in pixels, with the origin at bottom left">
              <defs><pattern id="touch-grid" patternUnits="userSpaceOnUse" x="16" y="16" width="32" height="32"><circle cx="16" cy="16" r="1.35" fill="currentColor" opacity=".19"/></pattern></defs>
              <rect width="592" height="344" fill="url(#touch-grid)"/>
              <g class="touch-axis"><path d="M32 16V304H570"/><text x="30" y="327">0</text><text x="266" y="327">240</text><text x="502" y="327">480 px</text>
                <text x="6" y="189">120</text><text x="6" y="69">240</text></g>
              <g data-positions></g>
            </svg>
        </div>
        <div class="inspect-step">
            <button type="button" data-back aria-label="Previous frame">−1</button>
            <input aria-label="Recorded frame" type="range" min="0" max="28" value="5" data-frame>
            <button type="button" data-next aria-label="Next frame">+1</button>
        </div>
        <div class="touch-readout" aria-live="polite" aria-atomic="true">
            <p data-status>Loading recorded contacts…</p>
            <div data-contacts></div>
        </div>
        <details><summary>Raw controls and callbacks</summary><div data-raw></div></details>
    </section>`;
}

export function usageView(write){
    write('reports/catalog.json',JSON.stringify(Object.entries(bindings).map(([kind,methods])=>[kind,keySlug(kind),methods])));
    return `<section class="inspect usage-view" data-usage-view aria-label="Unity API usage explorer">
        <div class="inspect-head">
          <label>Source<select data-source><option value="">All pinned sources</option></select></label>
          <label>Binding list<select data-presence>
            <option value="any">All names</option>
            <option value="missing">Unlisted</option>
            <option value="listed">Listed</option>
          </select></label>
          <label>Namespace<select data-namespace><option value="">All namespaces</option></select></label>
          <label>Signed replay<select data-replay>
            <option value="any">All evidence</option>
            <option value="hit">Observed</option>
            <option value="bound">Binding reached</option>
            <option value="managed">C# body entered</option>
            <option value="none">No observation</option>
            <option value="idle">Compiled only</option>
            <option value="absent">No build</option>
            <option value="unmatched">No declaration</option>
            <option value="outside">Outside survey</option>
          </select></label>
          <label class="usage-search">Type or member<input type="search" autocomplete="off" placeholder="Try Transform" data-member></label>
        </div>
        <div class="usage-stats">
          <div><span>Script files</span><output data-scripts>—</output></div>
          <div><span>With errors</span><output data-errors>—</output></div>
          <div><span>Member names</span><output data-members>—</output></div>
          <div><span>Listed names</span><output data-listed>—</output></div>
        </div>
        <div class="usage-note"><p data-note></p><a data-browse hidden>Browse namespace ↗</a></div>
        <p data-range role="status">Opening the public report…</p>
        <div data-results></div>
        <div class="inspect-step">
          <button type="button" data-back>Previous</button>
          <span data-page></span>
          <button type="button" data-next>Next</button>
        </div>
        <p class="usage-key">Fractions count overloads observed out of those compiled in the signed test set. Source counts cover the full report. Selecting a source filters names only.</p>
        <details><summary>Open a local report</summary>
          <p>Choose the JSON from <code>tools/usage.py</code>. The viewer reads it in your browser. Your file stays on this device.</p>
          <input aria-label="Local usage report" type="file" accept=".json,application/json" data-file>
          <button type="button" data-default>Restore public report</button>
          <p data-file-message role="status"></p>
        </details>
    </section>`;
}
