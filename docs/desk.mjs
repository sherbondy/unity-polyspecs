export function ferryDesk(){
    const button=(id,label)=>`<button type="button" data-desk="${id}">${label}</button>`;
    const rows=Array.from({length:5},(_,i)=>`<button type="button" data-route="${i}" aria-pressed="false"><time></time><span></span></button>`).join('');
    return `<section class="desk" data-ferry-desk aria-label="Play Ferry Desk" data-phase="loading">
        <div class="desk-game">
            <div class="desk-mast"><strong>Ferry Desk</strong><canvas width="756" height="144" aria-hidden="true"></canvas>
                <span>${button('reset','Reset')}${button('theme','Day')}</span></div>
            <div class="desk-layout">
                <div class="desk-request" role="status"><span data-heading>First booking</span><strong data-ticket>Loading…</strong></div>
                <div class="desk-form">
                    <label>Passenger<input data-desk="passenger" type="text" maxlength="8" autocomplete="off" spellcheck="false" placeholder="Name"></label>
                    <label>Seats<input data-desk="party" type="text" inputmode="numeric" maxlength="4" autocomplete="off"></label>
                </div>
                <div class="desk-routes">
                    <div><span>Sailings</span><span data-window></span></div>
                    <div class="desk-rows" role="group" aria-label="Select a sailing">${rows}</div>
                    <div class="desk-pages">${button('earlier','Earlier')}${button('later','Later')}</div>
                </div>
                <div class="desk-order">
                    <div class="desk-receipt" role="status" aria-atomic="true"><strong data-selected></strong><span data-message></span></div>
                    ${button('board','Issue pass')}
                </div>
            </div>
        </div>
        <div class="desk-help"><span data-mode aria-live="polite">Loading game…</span>${button('watch','Watch test run')}</div>
        <noscript>Enable JavaScript or open Ferry Desk in the Unity starter.</noscript>
    </section>`;
}
