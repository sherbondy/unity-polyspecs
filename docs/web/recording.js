for(const card of document.querySelectorAll('[data-recording]')){
    const data=JSON.parse(card.dataset.recording);
    const captions=[
        ['Start recording','R starts the capture. Its own press happened before recording began.'],
        ['Release R','The first frame marker and the key release add two events to the buffer.'],
        ['Press A','The keyboard state now contains A. The marker and state bring the total to four events.'],
        ['Hold A','A stays down without a new keyboard packet. A frame marker keeps the hold in the recording.'],
        ['Release A','The next state clears A. The buffer now holds seven events.'],
        ['Stop recording','R stops the recorder. The last marker fits in the capture, while the stop press stays out.'],
        ['Ready to play','The recording contains eight events. Releasing R leaves the buffer untouched.'],
        ['Start playback','P starts replay. The cursor points to the beginning of the recording.'],
        ['First update','The player reads a marker and the recorded R release. The cursor advances to two.'],
        ['Replay the press','A goes down at the fourth event, although the driver has stopped sending keys.'],
        ['Replay the hold','The next marker advances time without changing A. Compare this with update 4.'],
        ['Replay the release','The seventh event releases A. One final marker remains.'],
        ['Playback complete','The sample closes the replay controller and keeps the recording for another run.'],
        ['Ready for another run','The three keys are up. The capture still contains the original eight events.']
    ];
    const select=s=>card.querySelector(s);
    const all=s=>Array.from(card.querySelectorAll(s));
    const picker=all('.ir-source button');
    const [back,next]=all('.ir-seek button');
    const cursor=select('.ir-seek input');
    const order=[6,5,7];
    let source=1;
    function show(value){
        const rows=data[source],i=Math.max(0,Math.min(rows.length-1,value));
        const row=rows[i];
        cursor.value=i+1;
        cursor.setAttribute('aria-valuetext','Update '+(i+1)+' of '+rows.length+', '+captions[i][0]);
        back.disabled=!i;
        next.disabled=i===rows.length-1;
        picker.forEach((button,j)=>button.setAttribute('aria-pressed',String(j===source)));
        all('.ir-key').forEach((key,j)=>{
            const down=row[order[j]];
            key.classList.toggle('ir-down',!!down);
            key.querySelector('span').textContent=down?'Down':'Up';
        });
        const values=[row[1],row[2]+' B',row[3]?row[4]+' / '+row[1]:'–'];
        all('.ir-stats b').forEach((b,j)=>b.textContent=values[j]);
        all('.ir-lane').forEach((lane,k)=>lane.querySelectorAll('i').forEach((slot,j)=>{
            slot.classList.toggle('ir-signal',!!rows[j][order[k]]);
            slot.classList.toggle('ir-now',j===i);
        }));
        select('.ar-time b').textContent=captions[i][0];
        select('.ar-time span').textContent=(row[0]?'Recording':row[3]?'Playing':'Idle')+' · '+(i+1)+' / '+rows.length;
        select('.ir-note').textContent=captions[i][1];
    }
    const index=()=>Number(cursor.value)-1;
    cursor.addEventListener('input',()=>show(index()));
    picker.forEach((button,j)=>button.addEventListener('click',()=>{source=j;show(index())}));
    back.addEventListener('click',()=>show(index()-1));
    next.addEventListener('click',()=>show(index()+1));
    show(index());
    card.hidden=false;
}
