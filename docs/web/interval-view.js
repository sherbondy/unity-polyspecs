// A rounded 30.00 can describe a missed target. Preserve the side of the
// threshold the measured interval actually landed on.
export function formatRate(fps){
    if(fps===30||Math.abs(fps-30)>=.005)return fps.toFixed(2);
    const label=fps.toFixed(4);
    return label==='30.0000'?(fps<30?'&lt;30':'&gt;30'):label;
}

export function intervalView({entries,summary:s,first:start=1},score=false){
    const n=entries.length,first=s.slowest-1,budget=1000/s.target;
    const peak=Math.ceil(s.frameMs.peak/10)*10;
    const max=Math.max(50,peak);
    const top=ms=>100*(1-ms/max);
    const pct=ms=>top(ms).toFixed(3)+'%';
    const x=i=>(i+.5)/n*100;
    const y=ns=>top(ns/1e6).toFixed(3);
    const shape=k=>entries.map((pair,i)=>`M${i} 100V${y(pair[k])}h1V100Z`).join('');
    const ms=value=>(value/1e6).toFixed(2);
    const result=s.meetsRate&&s.meetsP95?'Met both targets':'Missed '+(!s.meetsRate&&!s.meetsP95?'both targets':s.meetsRate?'the frame time target':'the rate target');
    return `<div class="flight" data-flight data-series="${JSON.stringify(entries)}" data-peak="${s.slowest}" data-start="${start}">
    <div class="flight-stats"><div><strong>${formatRate(s.fps)} fps</strong><span>${result}</span></div>
        <div><strong>${s.frameMs.p95.toFixed(2)} ms</strong><span>Frame p95</span></div>
        <div><strong>${s.tickMs.p95.toFixed(2)} ms</strong><span>Bridge p95</span></div></div>
    <div class="flight-plot">
        <span class="flight-scale" style="top:0">${max} ms</span>
        <span class="flight-scale budget" style="top:${pct(budget)}">33.3</span>
        <span class="flight-scale" style="top:100%">0</span>
        <svg viewBox="0 0 ${n} 100" preserveAspectRatio="none" role="img" aria-label="${n} recorded intervals. ${s.missed} exceeded the frame budget. The slowest was interval ${start+first}.">
            <path class="flight-frame" d="${shape(0)}"/>
            <path class="flight-work" d="${shape(1)}"/>
        </svg>
        <i class="flight-budget" style="top:${pct(budget)}"></i>
        <i class="flight-hair" style="left:${x(first)}%"></i>
        <input type="range" min="1" max="${n}" step="1" value="${s.slowest}" aria-label="Inspect frame interval">
    </div>
    <div class="flight-axis"><span>${start}</span><span>${n} intervals · ${(s.elapsedNs/1e9).toFixed(2)} s</span><span>${start+n-1}</span></div>
    <div class="flight-inspect">
        <span data-index>Interval ${start+first}</span>
        <span>Frame <b data-ms>${ms(entries[first][0])} ms</b></span>
        <span>Bridge <b data-cost>${ms(entries[first][1])} ms</b></span>
        <button type="button">Slowest</button>
    </div>
    ${score?`<div class="flight-caption" data-caption></div>`:''}
    <div class="flight-foot">Move across the chart or use the arrow keys. ${s.missed} of ${n} intervals exceeded 33.3 ms.</div>
</div>`;
}
