export const inlineTool=()=>`<section class="byte-lab" aria-label="FixedString byte inspector" data-byte-lab>
    <div class="byte-head">
        <label>Text<textarea autocomplete="off" maxlength="8192" rows="1" data-input spellcheck="false">Orbit 12 / 雪 / 🚀</textarea></label>
        <label>Storage<select data-storage aria-label="FixedString capacity">
            <option value="32">32 bytes</option><option value="64">64 bytes</option>
            <option value="128">128 bytes</option><option value="512">512 bytes</option>
            <option value="4096">4,096 bytes</option>
        </select></label>
    </div>
    <div class="byte-options"><span>Try</span><button type="button" data-example="Orbit 12 / 雪 / 🚀">Mixed text</button><button type="button" data-example="1234567890123456789012345🚀">Exact fit</button><button type="button" data-example="1234567890123456789012345678雪">Split boundary</button></div>
    <div class="byte-body">
        <div class="byte-caption"><span data-kind>FixedString32Bytes</span><output data-size></output></div>
        <div class="byte-meter" aria-hidden="true"><span data-meter></span></div>
        <div class="byte-grid" data-bytes aria-hidden="true"></div>
        <div class="byte-key"><span>Stored bytes</span><span>Omitted bytes</span><span>Spare</span></div>
    </div>
    <div class="byte-footer" aria-live="polite">
        <p><code>CopyFromTruncated</code><strong data-result></strong></p>
        <output data-contents></output>
        <p data-description></p>
    </div>
</section>`;
