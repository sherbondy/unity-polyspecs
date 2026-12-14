export function breakwater(){
    const names=['Bank 1','Bank 2','Bank 3','Hint','Sail','Reset'];
    const buttons=[0,1,2,5,3,4].map(id=>
        '<button type="button" data-key="'+id+'" aria-label="'+names[id]+'" aria-describedby="bay-help"><span>'+names[id].replace('Bank ','')+'</span></button>'
    ).join('');
    return `<section class="updraft bay" data-breakwater aria-label="Breakwater terrain and focus sample">
        <div class="up-toolbar">
            <div class="up-source" role="group" aria-label="Hand input">
                <button type="button" data-mode="ray" aria-pressed="true">Ray</button>
                <button type="button" data-mode="poke" aria-pressed="false">Poke</button>
            </div>
            <button type="button" class="up-run" data-run>Run two-hand test</button>
        </div>
        <div class="bay-frame"><div class="up-valley">
            <canvas width="1000" height="800" aria-label="Three shallow banks block the channel between two piers"></canvas>
            <div class="up-keys">${buttons}</div>
        </div></div>
        <div class="up-read">
            <div class="bay-caption">
                <p role="status" data-result>Preparing the harbor…</p>
                <span data-moves>0 flips</span>
            </div>
            <dl aria-label="Surface height relative to sea level, in Unity units">
                ${[1,2,3].map(i=>'<div><dt>Bank '+i+'</dt><dd data-depth>—</dd></div>').join('')}
            </dl>
            <div class="up-strip"><span data-hand="1">Left · idle</span><span data-hand="2">Right · idle</span></div>
            <p id="bay-help">Press a number to move its neighbors. Green readings have enough clearance. Amber bars mark focus. Press Escape to cancel a held key.</p>
        </div>
    </section>`;
}
