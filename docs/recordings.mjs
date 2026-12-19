import assert from 'node:assert/strict';
import {libraryPacing} from '../tools/library-pace.mjs';
import {verifyFlight} from '../tools/particle-trails.mjs';
import {verifyShot} from '../tools/rebinding-shot.mjs';
import {verifyRemapping,verifyInputValues} from '../tools/remapping.mjs';
import {verifyComposition,verifyKeyLayout} from '../tools/composition.mjs';
import {verifyBadge} from '../tools/badge.mjs';
import {boardResult,catalogResults,drivingResults,wellResult,tableRuns} from '../tools/route-results.mjs';
import {frameSummary} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';
import {intervalView} from './web/interval-view.js';

function windowFor(run,name,part){
    const src=run.comparison;
    const slice=part?(src.sections??src)[part]:(src.summary??src.full);
    const {skip,count}=slice;
    const entries=src.entries.slice(skip,skip+count);
    // The slider addresses a local slice. Its visible interval numbers
    // stay aligned with the full report, including scene transitions.
    const summary=frameSummary({entries,clock:src.clock,source:slice.source});
    assert.equal(summary.elapsedNs,slice.elapsedNs);
    assert.equal(summary.slowest+skip,slice.slowest);
    assert.equal(summary.missed,slice.missed);
    assert.match(run.label,/^[a-z0-9-]+$/);
    return {name,entries,summary,report:run.label,first:skip+1};
}
function stages(run,labels){
    return [windowFor(run,'Entire recording'),...Object.entries(labels).map(([k,v])=>windowFor(run,v,k))];
}

export function recordings(){
    const [script,native]=drivingResults(),gem=boardResult();
    const trails=verifyFlight(),shot=verifyShot();
    const game=verifyRemapping(),params=verifyInputValues();
    const edits=verifyComposition(),keys=verifyKeyLayout(),badge=verifyBadge();
    const {runs,timing}=catalogResults();
    const rally={startup:'Start',driving:'Drive and park',overshoot:'Overshoot the first stop',recovery:'Reverse and recover',
        middle:'Second stop',finish:'Final stop',poke:'Poke to reset'};
    const board={startup:'Load and select',transition:'Open the board',play:'Play the first move',
        interaction:'Swipe and resolve',cascade:'Resolve the cascade'};
    const circuit={play:'Play all three boards',controls:'Hint, undo and reset',first:'First puzzle',
        second:'Second puzzle',third:'Third puzzle'};
    const [tide,installed,...tracking]=tableRuns();
    const scenes=runs.flatMap(p=>Object.keys(p.comparison.sections).map(name=>windowFor(p,name,name)));
    const compare='Select a stage, then switch between the two Box2D solvers. The chart keeps the same stage so you can compare the cost of driving, braking and resetting.';
    const sets=[
        {name:'Dusk Rally · Native',hint:compare,rows:stages(native,rally)},
        {name:'Dusk Rally · Script',hint:compare,rows:stages(script,rally)},
        {name:'Gem Hunter Match',hint:'Choose Play the first move, then Slowest. Compare the bridge time during the swipe with the time it takes the board to settle.',rows:stages(gem,board)},
        {name:'Lightwell',hint:'Try Hint, undo and reset, then select a puzzle. Each puzzle includes the turn that lights the third star. The full recording includes the return to the first board.',rows:stages(wellResult(),circuit)},
        {name:'Tide Bell',hint:'Choose a round or the restart. Play begins after 24 warmup intervals. Compare with a fresh Package Manager import using the same course.',rows:[...stages(tide.report,
            {play:'Play both rounds',first:'First crossing',restart:'Win and restart',second:'Second crossing'}),
            windowFor(installed.report,'Imported sample','play'),windowFor(installed.report,'Imported sample with startup')]},
        {name:'AR Foundation',hint:'The four placement runs use a controlled surface. Anchor storage uses the Lens service. The tracker did not localize a pose in this recording.',
            rows:tracking.flatMap(({name,report})=>[windowFor(report,name,'play'),windowFor(report,name+' with startup')])},
        {name:'Keyboard and text',hint:'Compare composition after 24 warmup intervals with the complete run. Key lookup and TMP edits begin at the first interval. The tests drive keyboard callbacks in the Simulator.',rows:[
            windowFor(edits,'Compose and commit','play'),windowFor(edits,'IME Input with startup'),
            windowFor(keys,'Read 126 keys','browse'),windowFor(keys,'All keyboard intervals'),
            windowFor(badge,'Validate three fields','play'),windowFor(badge,'All TMP intervals')]},
        {name:'Input System menus',hint:'Choose Change controls or the parameter survey. Look at the full frame and bridge times when the game resets its labels.',rows:[
            windowFor(game,'Change controls','play'),windowFor(game,'Game with startup'),
            windowFor(params,'Check parameters','play'),windowFor(params,'Parameter survey with startup')]},
        {name:'PhysicsExamples2D',hint:`Of ${scenes.length} PhysicsExamples2D scenes, ${timing.meanPass} averaged at least 30 fps and ${timing.p95Pass} kept 95% of intervals within 33.3 ms. Each scene runs for 60 updates. The first scene in each batch starts after its first update. Later scenes include the switch.`,rows:scenes},
        {name:'Particle trails',hint:'Inspect the hit and cleanup in Rebinding UI. Compare the 50-particle burst with two passes of Ribbon Flight.',rows:[
            windowFor(shot,'Fire a shot','play'),windowFor(shot,'Impact and cleanup','impact'),windowFor(shot,'Shot with startup'),
            windowFor(trails,'Ribbon Flight','play'),windowFor(trails,'Ribbon Flight with startup')]},
        {name:'Library scenes',hint:'Choose a scene to inspect 240 intervals after startup. The longer recording includes the first 60 intervals. These runs use the live Simulator clock and no input.',
            rows:libraryPacing().flatMap(({name,proof})=>[
                windowFor(proof,name),windowFor(proof,name+' with startup','all')])}
    ];
    return {sets,timing};
}

export function recordingView(){
    const {sets}=recordings();
    const first=sets[0].rows[0];
    const names=sets.map((g,i)=>`<option value="${i}">${g.name}</option>`).join('');
    const windowNames=sets[0].rows.map((d,i)=>`<option value="${i}">${d.name}</option>`).join('');
    return `<div class="recordings" data-recordings>
        <div class="run-select">
            <label>Recording<select data-run>${names}</select></label>
            <label><span data-stage-label>Stage</span><select data-stage>${windowNames}</select></label>
        </div>
        <div data-chart>${intervalView(first)}</div>
        <div class="run-source"><span aria-live="polite" data-summary>Intervals 1–${first.entries.length}</span>
            <a href="/reports/${first.report}.json" data-receipt>Open the run report</a></div>
        <p data-run-hint>${sets[0].hint}</p>
        <script type="application/json" data-timing>${JSON.stringify(sets).replaceAll('<','\\u003c')}</script>
    </div>`;
}
