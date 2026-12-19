import {readFileSync} from 'node:fs';
import {esc,icon} from './design.mjs';
import {verifyComposition,verifyKeyLayout} from '../tools/composition.mjs';

// Pin both widgets to the same verified player data as the linked reports.
// Escape all capture data before inserting it into the page.
export function typingReplay(){
    verifyComposition();
    const {frames}=JSON.parse(readFileSync('Validation/composition.json','utf8'));
    const at=3;
    const jumps=[['Japanese',3],['Korean',6],['Accent',8],['Hebrew',10],['Cancel',13],['Disable',16],['Emoji',19]];
    return `<section class="typing" data-typing aria-label="Unity IME Input playback">
      <div class="ty-head"><span><i aria-hidden="true"></i>IME Input</span><span>Unity 6.7 <b aria-hidden="true">·</b> Simulator</span></div>
      <div class="ty-jumps" role="group" aria-label="Jump to a recorded edit">${jumps.map(([s,n])=>
        `<button type="button" data-jump="${n}" aria-pressed="${n===at}">${s}</button>`).join('')}</div>
      <div class="ty-screen" role="status" aria-atomic="true">
       <div class="ty-line"><span>Draft</span><bdi data-draft>${esc(frames[at].composing)}</bdi></div>
       <div class="ty-line"><span>Committed</span><bdi data-value>—</bdi></div>
       <div class="ty-line"><span>Combined</span><bdi data-total>${esc(frames[at].combined)}</bdi></div>
      </div>
      <div class="ty-about"><span data-current>Compose</span><bdi data-detail>にほん</bdi></div>
      <div class="ty-scrub"><button type="button" data-back aria-label="Previous edit">${icon('arrow')}</button>
       <input aria-label="Recorded edit" type="range" min="1" max="${frames.length}" value="${at+1}" step="1">
       <span data-counter>${at+1} / ${frames.length}</span>
       <button type="button" data-step aria-label="Next edit">${icon('arrow')}</button>
      </div>
      <template data-edits>${esc(JSON.stringify(frames))}</template>
    </section>`;
}

export function keyFinder(){
    verifyKeyLayout();
    const {keys}=JSON.parse(readFileSync('Validation/composition.json','utf8'));
    const first=keys.find(k=>k.name==='leftShift');
    const binding=k=>'<Keyboard>/'+k.name;
    const options=keys.map(k=>`<option value="${k.index}" data-name="${esc(k.name)}" data-label="${esc(k.display)}" data-path="${esc(k.path)}"${k===first?' selected':''}>${esc(k.display)}</option>`).join('');
    return `<section class="ty-keys" data-keys aria-label="Keyboard control lookup">
      <div class="ty-filter">
       <label>Filter keys<input type="search" placeholder="Try shift or F12" autocomplete="off" spellcheck="false" data-key-query></label>
       <label>Key <span data-number>(${keys.length})</span><select aria-label="Choose a key">${options}</select></label>
      </div>
      <div class="ty-found" data-found>
       <div class="ty-keycap" aria-hidden="true"><span data-letter>${esc(first.display)}</span></div>
       <div class="ty-path"><span>Binding path</span><strong data-binding>${esc(binding(first))}</strong>
       <span data-control>Key ${first.index} · ${esc(first.path)}</span></div>
       <button type="button" class="ty-copy" aria-label="Copy keyboard binding" data-copy="${esc(binding(first))}">${icon('copy')}<span>Copy</span></button>
      </div>
      <div role="status" data-hint></div>
    </section>`;
}
