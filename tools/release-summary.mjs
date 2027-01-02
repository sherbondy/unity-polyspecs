// Keep workflow acceptance, original scenes and focused clients independent.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {libraryPacing} from './library-pace.mjs';
import {replayTotals} from '../docs/usage-evidence.mjs';
import {libraryPairs} from './library-pairs.mjs';
import {playthroughNote} from './playthroughs.mjs';
import {projectCoverage,navigationGuide,characterGuide} from './project-coverage.mjs';
import {cameraComparison,cameraNote,verifyCamera} from './rig-evidence.mjs';
import {verifyViews} from './view-measures.mjs';
import {verifyStation} from './station-measures.mjs';
import {verifySamples} from './player-measures.mjs';
import {showroom} from './showroom-controls.mjs';
import {compareCadence} from './preview-cadence.mjs';
import {verifyExample} from './example-measures.mjs';
import {verifyMatch} from './match-measures.mjs';
import {verifyTrackedNodes} from './node-measures.mjs';
import {verifyCarousel} from './carousel-measures.mjs';
import {playerGuide,playerComparisons,exportDiagnostics} from './comparison-notes.mjs';
import {verifyWarriors} from './warrior-measures.mjs';
import {verifySequence} from './sequence-evidence.mjs';
import {verifySceneOrder} from './scene-order.mjs';
import {flightNote} from './flight.mjs';
import {routeNote,performanceTable,boardResult} from './route-results.mjs';
import {editorOf,matchingEditor} from './unity-version.mjs';
import {fileURLToPath} from 'node:url';

const read=path=>JSON.parse(readFileSync(path,'utf8'));
const number=n=>n.toLocaleString('en-US');
const heading='## Compatibility at a glance';
const next='## Choose a download';
// Compare the player and Editor independently. Use measured frame intervals
// for the game, never the accelerated fixed-step solver checks.
export function playerNote(){
    const evidence=id=>read('Validation/simulator/'+id+'.json');
    const run=verifySequence(evidence('sequence'));
    const camera=verifyViews(evidence('relay'));
    const order=read('Validation/scene-order.json');
    verifySceneOrder(order,read('Validation/planar-player.json'),{
        native:evidence('bodies-native'),script:evidence('bodies-script')
    });
    const result=order;
    const sample=result.lensNative;
    for(const solver of ['lensNative','lensScript']){
        assert.equal(result[solver].passed,order.results.filter(q=>q[solver].pass).length);
        assert.equal(result[solver].samples,order.dynamic*order.checkpoints.length*order.runs);
    }
    assert.equal(sample.within,result.lensScript.within);
    assert.equal(sample.passed,result.lensScript.passed);
    const unit=x=>x/1000;
    return 'Against the **Unity macOS player**, one [Unity Playground run](Games.md#compare-the-runs) '+
        'across seven levels matched '+run.within+' of '+run.total+' checkpoints. Including scene changes, it averaged '+
        run.fps.toFixed(2)+' fps in the Simulator. Frame p95 was '+unit(run.p95Microseconds).toFixed(2)+' ms. '+
        'The [camera comparison](Multiplayer.md#read-the-camera-comparison) matched '+camera.matched+' of '+camera.views+
        ' views and selected the same camera in '+camera.selection+'.\n\n'+
        'With [saved scene order](Physics.md#match-a-desktop-player), both Box2D solvers matched '+
        sample.passed+' of '+order.scenes+' scenes against the player ('+number(sample.within)+' of '+
        number(sample.samples)+' measurements per solver). The fixed benchmark scores the separate Editor comparison.';
}

function runner(label,{rows,totals:t}){
    assert.equal(rows.length,t.total);
    assert.equal(t.total,84);
    assert.equal(new Set(rows.map(r=>r.id)).size,t.total);
    assert.equal(t.ran,rows.filter(r=>r.frames).length);
    assert.equal(t.blocked,rows.filter(r=>r.blocked).length);
    assert.equal(t.unavailable??0,rows.filter(r=>r.unavailable).length);
    assert.equal(t.ran+t.blocked+(t.unavailable??0),t.total);
    const matched=rows.filter(r=>r.frames&&r.matched).length;
    assert.equal(t.matched,matched);
    assert.equal(t.percent,Math.round(1000*matched/t.total)/10);
    return '| '+label+' | '+matched+' / '+t.total+' ('+t.percent+'%) | '+(t.ran-matched)+' | '+t.blocked+' | '+(t.unavailable??0)+' |';
}
// Keep direct measurements separate from game-specific success conditions.
export function interactionNote(){
    const xr=verifySamples(read('Validation/simulator/xr-selection.json'));
    const skin=verifySamples(read('Validation/simulator/deformation.json'));
    const warrior=verifyWarriors(read('Validation/simulator/warriors.json'));
    const scenes=['01','02','03','04','08','09'].map(id=>verifyStation(read('Validation/simulator/station'+id+'.json')));
    const sum=name=>scenes.reduce((total,row)=>total+row[name],0);
    const fps=scenes.map(r=>r.fps);
    return 'Six [XR Examples](Stations.md#follow-the-hands) completed '+sum('checks')+' interaction checks in '+
        number(sum('frames'))+' Simulator frames. The runs averaged '+Math.min(...fps).toFixed(2)+' to '+
        Math.max(...fps).toFixed(2)+' fps. The [XRI comparison](../Validation/simulator/xr-selection.json) checked '+
        number(xr.count)+' measurements against the Unity macOS player. These replays used generated input.'+
        '\n\n[Warriors](Animation.md#test-an-optimized-character) matched '+warrior.matched+' of '+warrior.compared+
        ' updates. Of '+number(warrior.vertexSamples)+' sampled vertex positions, '+number(warrior.withinMillimetre)+
        ' were within 1 mm of Unity. The run averaged '+warrior.fps.toFixed(2)+' fps. A separate '+
        '[mesh comparison](../Validation/simulator/deformation.json) checked '+number(skin.count)+' measurements.';
}
export function targetSummary(version,edit,play,arcade){
    matchingEditor([edit,play,...arcade],version);
    function count(results,label){
        assert.equal(results.mode,label);
        assert(results.checks.length && results.checks.every(c=>c.name&&c.result==='Passed'),label);
        assert.equal(new Set(results.checks.map(c=>c.name)).size,results.checks.length);
        return number(results.checks.length);
    }
    const sizes=arcade.map(a=>a.packageBytes);
    assert.equal(arcade.length,22);
    assert.equal(new Set(arcade.map(a=>a.slug)).size,arcade.length);
    assert(arcade.every(a=>a.signatureVerified===true&&Number.isSafeInteger(a.packageBytes)&&
        a.packageBytes>0&&a.packageBytes<=25_000_000&&a.frames>=60&&!a.issues.some(i=>i.severity==='error')));
    const mb=bytes=>(bytes/1e6).toFixed(2);
    return 'Unity '+version+' passed '+count(edit,'Edit Mode')+' [Edit Mode](../Validation/edit-mode.json) and '+
        count(play,'Play Mode')+' [Play Mode](../Validation/play-mode.json) checks. The '+
        arcade.length+' signed [Arcade builds](../Validation/arcade.json) range from '+mb(Math.min(...sizes))+
        ' to '+mb(Math.max(...sizes))+' MB. The benchmark also includes results from earlier Unity versions.';
}
export function releaseSummary(version,parity,projects,currentTarget){
    assert.match(projects.unity,/^6000\.\d+\.\d+[abfp]\d+$/);
    assert.equal(version,parity.version);
    assert.equal(version,projects.version);
    assert.equal(projects.schema,3);
    assert.match(projects.unity,/^6000\.7\./);
    const {total,benchmark}=parity,now=parity.releases[version],focus=parity.priorities[version];
    const checks=Object.values(parity.groups).flat();
    const ids=new Set(checks.map(row=>row.id));
    assert.equal(checks.length,total);
    const passed=new Set(now.passed);
    assert.equal(passed.size,now.passed.length);
    assert.equal(ids.size,total);
    assert(now.passed.every(id=>ids.has(id)));
    assert.equal(now.score,100*passed.size/total);
    const guides={
        box:'Physics.md#read-the-comparisons',farm:'Projects.md#happy-harvest',
        sustained:'Device.md#record-useful-evidence',wifi:'Device.md#compare-live-behavior',
        ime:'Text.md#check-the-specs-keyboard',anchors:'Device.md#check-alignment',
        platformer:'Projects.md#prepare-a-baseline',race:'Projects.md#prepare-a-baseline'
    };
    const priorities=Object.entries(focus).map(([id,name])=>{
        assert(ids.has(id)&&!passed.has(id));
        assert.match(name,/^[\w .+&()-]+$/);
        return '['+name+']('+(guides[id]??'Benchmark.md#highest-impact-work')+')';
    });
    assert.equal(priorities.length,Math.min(3,total-passed.size));
    const open=checks.filter(row=>!passed.has(row.id));
    assert.equal(open.length,total-passed.size);
    for(const row of open)assert(row.name&&row.name.trim()===row.name&&!/[\n\r]/.test(row.name));
    const t=projects.focused;
    assert.equal(t.clients,projects.clients.length);
    assert.equal(new Set(projects.clients.map(r=>r.id)).size,t.clients);
    assert.equal(t.observations,projects.clients.reduce((n,r)=>n+r.count,0));
    assert.equal(t.checks,projects.clients.reduce((n,r)=>n+r.checks,0));
    assert.deepEqual(projects.editor.rows.map(r=>r.id),projects.player.rows.map(r=>r.id));
    return [
        heading,'',
        '**'+now.score+'% of the [fixed benchmark '+benchmark+'](Benchmark.md)** · '+passed.size+' of '+total+
            ' scenarios met. '+(total-passed.size)+' remain open. This score measures the listed workflows.',
        ...(priorities.length?['','Top priorities include '+priorities.join(' · ')+'.']:[]),
        '',
        ...(currentTarget?[currentTarget,'']:[]),
        'The [original package scenes](Packages.md#compare-the-scenes) use Unity '+projects.unity+' for both references. Each score includes all 84 scenes.',
        '',
        '| Unity reference | Matched | Differed | Export blocked | No reference |',
        '| --- | --- | --- | --- | --- |',
        runner('macOS player (Metal)',projects.player),
        runner('Editor Play Mode',projects.editor),
        '',
        'The [focused clients](Packages.md#what-ran-in-the-simulator) ran '+number(t.checks)+' checks across '+t.clients+
             ' programs and '+number(t.observations)+' measurements. A matching trace covers only the tested actions.',
        ...(open.length?['','### Remaining checks','',...open.map(row=>'- '+row.name)]:[]),
        ''
    ].join('\n');
}
function libraryTables(text){
    const runs=libraryPacing(),pairs=libraryPairs();
    const linked=r=>'['+r.name+'](../Validation/simulator/pace-'+r.id+'.json)';
    const ms=x=>x.toFixed(2)+' ms';
    const median=ns=>ns.sort((a,b)=>a-b)[1];
    function table(heading,rows){
        const first=text.indexOf(heading);
        const last=text.indexOf('\n\n',first);
        assert(first>0&&last>first&&text.lastIndexOf(heading)===first);
        const ruler='|'+Array(heading.split('|').length-2).fill(' --- |').join('');
        text=text.slice(0,first)+[heading,ruler,...rows].join('\n')+text.slice(last);
    }
    table('| Scene | Average | Frame p95 | Bridge p95 | Over budget |',runs.map(r=>{
        const t=r.summary;
        return '| '+[linked(r),t.fps.toFixed(3)+' fps',ms(t.frameMs.p95),ms(t.tickMs.p95),t.missed+' / '+t.count].join(' | ')+' |';
    }));
    table('| Scene | Baseline | Candidate | Paired change | Matching activity |',runs.map((r,i)=>{
        assert.equal(pairs[i].id,r.id);
        const {pairs:rows,medianChange}=pairs[i].summary;
        const p95=key=>ms(median(rows.map(row=>row[key].tickMs.p95)));
        const delta=medianChange.tickP95Ms;
        return '| '+[r.name,p95('before'),p95('after'),(delta>0?'+':'')+ms(delta),
            rows.filter(p=>p.matchingActivity).length+' / '+rows.length].join(' | ')+' |';
    }));
    return text;
}

// Disjoint namespace groups keep the denominator fixed as new test
// projects arrive. Counts are names in the pinned survey, not overloads.
export function reachByArea(data,usage){
    const groups=[
        ['UI Toolkit',['UIElements']],
        ['Input System',['InputSystem']],
        ['XR',['XR','Unity.XR']],
        ['Unity Mathematics',['Unity.Mathematics']],
        ['Collections and jobs',['Unity.Collections','Unity.Jobs','Jobs','ParticleSystemJobs']],
        ['Rendering',['Rendering']],
        ['uGUI and events',['UI','EventSystems','Events']],
        ['Navigation',['AI']],
        ['Playables and Timeline',['Playables','Timeline']],
        ['TextMesh Pro',['TMPro']],
        ['Core and other APIs',[]]
    ].map(([label,prefixes])=>({label,prefixes,seen:0,count:0,missing:[]}));
    const names=new Set();
    for(const [key,,uses,sources] of usage.members){
        assert(!names.has(key)&&Object.hasOwn(data.survey,key),'Bad coverage member '+key);
        assert(/^[A-Za-z0-9_.+`]+$/.test(key));
        assert(Number.isSafeInteger(uses)&&uses>0&&sources.length>0);
        names.add(key);
        const row=data.survey[key];
        const group=groups.find(g=>g.prefixes.some(prefix=>key.startsWith(prefix+'.')))??groups.at(-1);
        group.count++;
        if(row[2]||row[4])group.seen++;
        else group.missing.push({key,uses,sources:sources.length});
    }
    assert.equal(names.size,Object.keys(data.survey).length);
    const counts=replayTotals(Object.values(data.survey));
    const gap=(key,label)=>'['+number(counts[key])+' '+label+'](https://polyspecs.dev/usage/?replay='+key+'#explore-member-names)';
    const lines=['## Signed calls by area','',
        'Each of the '+number(names.size)+' surveyed member names appears in one row. **Observed** means at least one signed replay in the [Unity 6.7 inventory](../Validation/bindings67.json) reached a binding or entered a compiled C# body. This is cumulative across SDK releases. Each replay identifies the signed package it exercised. Only Unity 6.7 recordings count. The result of the call, other overloads and hardware support require separate checks.','',
        'Choose a group to review the '+number(names.size-counts.hit)+' names without a recorded call.','',
        '- '+gap('idle','compiled only')+'. A signed program includes the name. Try the input or game state that would reach it.',
        '- '+gap('absent','with no build')+'. The player has a public declaration. Run **Analyze** on a scene that uses it.',
        '- '+gap('unmatched','with no matching public declaration')+'. Check the declaring type, package version and access level. A protected override or implicit value type constructor can appear in the source survey.','',
        'Each example below appears in the most source projects in its row, with static uses breaking ties. Missing evidence alone does not establish an incompatibility.','',
        '| Area | Observed | Share | Example without a recorded call |',
        '| --- | ---: | ---: | --- |'];
    for(const group of groups){
        if(!group.count)continue;
        group.missing.sort((a,b)=>b.sources-a.sources||b.uses-a.uses||(a.key<b.key?-1:1));
        const key=group.missing[0]?.key;
        const link=key?'['+key.replace(/`\d+/g,'').replaceAll('+','.')+'](https://polyspecs.dev/usage/?replay=none&member='+
            encodeURIComponent(key)+'#explore-member-names)':'All observed';
        lines.push('| '+group.label+' | '+number(group.seen)+' / '+number(group.count)+' | '+
            (100*group.seen/group.count).toFixed(1)+'% | '+link+' |');
    }
    return lines.join('\n');
}
export function areaGuide(text,data,usage){
    const first='## Signed calls by area\n',last='## Follow a compiled call\n';
    const a=text.indexOf(first),b=text.indexOf(last);
    assert(a>0&&b>a&&a===text.lastIndexOf(first)&&b===text.lastIndexOf(last),'Expected one survey table');
    return text.slice(0,a)+reachByArea(data,usage)+'\n\n'+text.slice(b);
}

export function engineCoverage(data){
    const rows=Object.values(data.modules);
    const total=k=>rows.reduce((n,r)=>n+r[k],0);
    assert(rows.length>0);
    for(const {methods,compiled,observed}of rows){
        assert([methods,compiled,observed].every(n=>Number.isSafeInteger(n)&&n>=0));
        assert(observed<=compiled&&compiled<=methods);
    }
    const all=total('methods'),ran=total('observed');
    assert(all>0);
    return '**'+number(ran)+' of '+number(all)+' public engine methods ('+(100*ran/all).toFixed(1)+'%)** ran at least once across these replays. '+
        'The [engine inventory](https://polyspecs.dev/engine/) counts overloads and property accessors across '+rows.length+' built-in player modules. '+
        number(total('compiled')-ran)+' more methods compiled without a recorded call. An observed call shows reach. The scenario tests check behavior.';
}

export function replayCoverage(data,parity){
    const rows=Object.values(data.survey);
    assert.equal(rows.length,parity.scope.names);
    const count=f=>rows.filter(f).length;
    for(const row of rows){
        assert(row.length===5&&row.every(n=>Number.isSafeInteger(n)&&n>=0));
        assert(row[2]<=row[1]&&row[1]<=row[0]&&row[4]<=row[3]&&row[3]<=row[0]);
    }
    const n=count(row=>row[2]||row[4]);
    const ratio=(100*n/rows.length).toFixed(1);
    return '**'+number(n)+' of '+number(rows.length)+' survey names ('+ratio+'%)** appeared in calls observed across '+
        number(Object.keys(data.programs).length)+' signed replays. '+number(count(r=>r[4]))+' reached compiled C# bodies. '+
        number(rows.length-n)+' names have no recorded execution, including '+number(count(r=>!r[0]))+' without a matching public declaration. '+
        '[Compare API areas](Usage.md#signed-calls-by-area) or [inspect individual names](Usage.md#explore-member-names). The totals include retained Unity 6.7 replays. Check the linked scenarios for results and limits.';
}

export function usageSummary(text,parity){
    const now=parity.releases[parity.version];
    function total(key){
        const n=now[key],all=parity.scope[key];
        assert(Number.isSafeInteger(n)&&Number.isSafeInteger(all)&&n>=0&&n<=all&&all>0);
        return '**'+number(n)+' of '+number(all)+'**';
    }
    const pattern=/^The bindings list matches \*\*[\d,]+ of [\d,]+\*\* distinct names and \*\*[\d,]+ of [\d,]+\*\* recorded uses\./gm;
    assert.equal(text.match(pattern)?.length,1,'Expected one survey summary in Manual/Usage.md');
    return text.replace(pattern,'The bindings list matches '+total('names')+' distinct names and '+total('sites')+' recorded uses.');
}
export function installedMotion(text,rally,port){
    const row=/^The \[installed package comparison\]\(\.\.\/Validation\/installed-rally\.json\).+$/gm;
    assert.equal(text.match(row)?.length,1,'Expected a single installed course comparison');
    const mm=n=>{
        assert(Number.isFinite(n)&&n>=0);
        return n.toFixed(3)+' mm';
    };
    for(const key of ['loaded','instantiated']){
        const car=rally[key],crate=port[key];
        for(const property of ['matchingZone','matchingStation','matchingArrival'])assert.equal(car[property],91);
        assert.equal(car.contactChecks,484);
        assert.equal(car.contactsMatched,car.contactChecks);
        for(const property of ['matchingGuide','matchingContactStep','matchingScore'])assert.equal(crate[property],240);
        assert(Number.isInteger(crate.within1mm)&&crate.within1mm>=0&&crate.within1mm<=240);
    }
    return text.replace(row,
        'The [installed package comparison](../Validation/installed-rally.json) uses the newly generated course for both sides. '+
        'Each setup matched Unity at all 91 braking times and all 484 wheel contact checks. '+
        'The largest tire position gap was '+mm(rally.loaded.maxTireMm)+' for the loaded course and '+mm(rally.instantiated.maxTireMm)+' for its clone. '+
        'The [crane comparison](../Validation/installed-port.json) matched the guide color, first contact step and score for all 240 drops in each setup. '+
        'The crate landed within 1 mm of Unity on '+port.loaded.within1mm+' drops in the loaded course and '+port.instantiated.within1mm+' in its clone.');
}

export function inventorySummary(text,programs,packages){
    const ids=Object.keys(packages);
    for(const k of ids)assert.equal(programs[k]?.packageSha256,packages[k].packageSha256,'Inventory changed for '+k);
    const probes=Object.keys(programs).length-ids.length;
    assert(probes>0&&ids.length);
    const matcher=/includes \d+ focused engine tests and \d+ \[package replays\]/g;
    assert.equal((text.match(matcher)??[]).length,1,'Missing or ambiguous inventory statement');
    return text.replace(matcher,'includes '+probes+' focused engine tests and '+ids.length+' [package replays]');
}

// The guide, release page and frame-time inspector must describe the same
// game. The observer changes the binary, so each run has its own identity.
export function exampleGuide(text,readCase){
    const header='| Scene | Lens size | Simulator fps | Frame p95 | Late intervals |',
        start=text.indexOf(header),end=text.indexOf('\n\n',start);
    assert(start>0&&end>start&&start===text.lastIndexOf(header),'Expected one sample game comparison');
    const rows=[header,'| --- | ---: | ---: | ---: | ---: |'];
    for(const [id,title] of [['bricktiles','Brick'],['tilepalette','Palette Swap'],['digtiles','Destructible'],
        ['cascade','Animated Tile'],['patterns','Design patterns']]){
        const proof=readCase(id);
        assert.equal(proof.label,id);
        const {timing:t}=verifyExample(proof);
        rows.push('| ['+title+'](../Validation/simulator/'+id+'.json) | '+(proof.packageBytes/1e6).toFixed(2)+' MB | '+
            t.fps.toFixed(2)+' | '+t.p95.toFixed(2)+' ms | '+number(t.late)+' / '+number(t.intervals)+' |');
    }
    const first=text.slice(0,start)+rows.join('\n')+text.slice(end);
    const repeated='| Scene | 60 fps limit | Frame p95 | Late intervals | Slowest frame |';
    const from=first.indexOf(repeated),to=first.indexOf('\n\n',from);
    assert(from>start&&to>from&&from===first.lastIndexOf(repeated),'Expected one repeated measurement');
    const titles={bricktiles:'Brick',tilepalette:'Palette Swap',digtiles:'Destructible',cascade:'Animated Tile',patterns:'Design patterns'};
    const second=[repeated,'| --- | ---: | ---: | ---: | ---: |'];
    const names={warriors:'Warriors',carousel:'Prefab Workflows',station01:'01 · Controls',station02:'02 · Grabs',station03:'03 · Two hands',
        station04:'04 · Pegboard',station08:'08 · Claw',station09:'09 · Door',
        matchmoves:'Score',matchglass:'Glass',matchtouch:'Glass with hands',
        tandem:'Local multiplayer',touchpad:'Two touches',turnstile:'UI and game input'};
    const headerPair='| Interaction | 30 fps limit | 60 fps limit | p95 at 60 | Late at 60 | Slowest at 60 |';
    const extra=[headerPair,'| --- | ---: | ---: | ---: | ---: | ---: |'];
    for(const {label,baseline,repeat} of compareCadence(read('Validation/preview-cadence.json'))){
        const [b,t]=baseline.limit===30?[baseline,repeat]:[repeat,baseline];
        assert(b.limit===30&&t.limit===60);
        if(names[label]){
            extra.push('| ['+names[label]+'](../Validation/simulator/'+label+'.json) | '+b.fps.toFixed(2)+' fps | '+
                t.fps.toFixed(2)+' fps | '+t.p95.toFixed(2)+' ms | '+number(t.late)+' / '+number(t.intervals)+' | '+
                t.worst.toFixed(2)+' ms |');
            continue;
        }
        assert(titles[label]);
        second.push('| '+titles[label]+' | '+t.fps.toFixed(2)+' fps | '+t.p95.toFixed(2)+' ms | '+
            number(t.late)+' / '+number(t.intervals)+' | '+t.worst.toFixed(2)+' ms |');
    }
    const at=first.indexOf(headerPair),stop=first.indexOf('\n\n',at);
    assert(at>to&&stop>at&&at===first.lastIndexOf(headerPair),'Expected one repeated interaction table');
    return first.slice(0,from)+second.join('\n')+first.slice(to,at)+extra.join('\n')+first.slice(stop);
}

export function carouselGuide(text,readCase){
    const title='| [Carousel recording](../Validation/simulator/carousel.json) | Values compared | Simulator fps | Frame p95 | Late intervals |';
    const start=text.indexOf(title),end=text.indexOf('\n\n',start);
    assert(start>0&&end>start&&start===text.lastIndexOf(title),'Expected one carousel comparison');
    const proof=readCase('carousel');
    const t=verifyCarousel(proof),n=proof.comparison.microseconds.length;
    const row='| '+(proof.packageBytes/1e6).toFixed(2)+' MB | '+number(t.values)+' / '+number(t.values)+' | '+
        t.fps.toFixed(2)+' | '+(t.p95Microseconds/1000).toFixed(2)+' ms | '+t.late+' / '+n+' |';
    return text.slice(0,start)+[title,'| --- | ---: | ---: | ---: | ---: |',row].join('\n')+text.slice(end);
}

export function measurementGuide(text,readCase){
    const heading='| Unity API check | Checks | Exact values | Largest difference | Export warnings |';
    const start=text.indexOf(heading),end=text.indexOf('\n\n',start);
    assert(start>0&&end>start&&text.lastIndexOf(heading)===start,'Expected one API comparison');
    const rows=[heading,'| --- | ---: | ---: | ---: | --- |'];
    const titles={...Object.fromEntries(Object.entries(showroom).map(([key,r])=>[key,r.topic])),
        acoustics:'Mixer snapshots and source curves',filters:'Filters and reverb',
        batchqueries:'Ray, shape and overlap batches',geometry:'Mesh combination and tags',
        devices:'Input System layouts',savegraph:'JSON and object references',
        sheetgui:'IMGUI layout and scrolling',formation:'Formation math',valley:'Noise and terrain math',
        soundstage:'Playable audio sources',theatre:'Timeline cues and mixer playback',
        stash:'UI Toolkit change propagation',piers:'Moving navigation links and surfaces',
        daylight:'Light probes and lightmap data',reframe:'Scaled render targets and pools',
        plates:'URP callbacks and camera composition',luma:'Mono XR color targets',
        signal:'Material and command keywords',swatch:'GPU compute keywords',
        inversion:'URP Full Screen Pass and animated intensity',occlusion:'Render Objects depth comparisons',
        folio:'Full-screen draw and pixel readback'};
    for(const [id,title] of Object.entries(titles)){
        const proof=readCase(id);
        assert.equal(proof.label,id);
        const {checks,count,exact,worst}=verifySamples(proof);
        rows.push('| ['+title+'](../Validation/simulator/'+id+'.json) | '+number(checks)+' | '+
            number(exact)+' / '+number(count)+' | '+(worst?worst.toExponential(3):'0')+
            ' | '+exportDiagnostics(proof,id)+' |');
    }
    return text.slice(0,start)+rows.join('\n')+text.slice(end);
}
export function matchNote(){
    const rows=['matchmoves','matchglass','matchtouch'].map(id=>verifyMatch(read('Validation/simulator/'+id+'.json')));
    const sum=k=>number(rows.reduce((a,b)=>a+b[k],0));
    const nodes=verifyTrackedNodes(read('Validation/simulator/trackednodes.json'));
    return '[Match 3](Projects.md#play-match-3) matched the Unity player at '+sum('records')+
        ' checkpoints across three rounds. The hand run averaged '+rows[2].timing.fps.toFixed(2)+
        ' fps in the Simulator with a 60 fps limit. The [XR device test](Input.md#read-an-xr-hand) checked '+
        number(nodes.bones)+' bone reads across '+nodes.frames+' frames of generated input.';
}

export function cameraGuide(text,readCase){
    const scenes=cameraComparison();
    const sample=verifyCamera(readCase('cameras05'));
    const player=verifyViews(readCase('relay'));
    const editor='**Independent scenes.** Camera selection agreed with the Unity Editor in '+
        scenes.selection+' of '+scenes.views+' views. '+scenes.matched+' views met every tolerance. '+
        'Both tests step at 30 Hz, but the elapsed time at scene load can differ. This matters for effects that start from `Time.time`. '+
        'For example, [Cutscene](../Validation/simulator/cameras05.json) selected the same camera in '+
        sample.selection+' of '+sample.views+' views. The largest rotation difference was '+sample.peaks.degrees.toFixed(2)+'°.';
    const passage='Camera selection agreed in '+player.selection+' of '+player.views+' views. '+
        player.matched+' views stayed within all pose, lens and viewport limits. The largest position and rotation differences were '+
        (player.peaks.metres*1000).toFixed(2)+' mm and '+player.peaks.degrees.toFixed(3)+'°. '+
        'All '+player.images+' image samples contained visible content. Check the update phase and Rigidbody interpolation when following a moving target.';
    const block=/^\*\*Independent scenes\.\*\* [^\n]+\n\n(\*\*Continuous player run\.\*\* [^\n]+)\n\n[^\n]+$/gm;
    assert.equal([...text.matchAll(block)].length,1,'Missing or repeated camera results');
    return text.replace(block,(_,continuous)=>[editor,continuous,passage].join('\n\n'));
}

export function matchGuide(text,readCase){
    const heading='| Round | Moves used | Score | Glass left | Result | Simulator fps | Frame p95 | Slowest frame | Over 33.33 ms |';
    const start=text.indexOf(heading),end=text.indexOf('\n\n',start);
    assert(start>0&&end>start&&text.lastIndexOf(heading)===start,'Expected one Match 3 table');
    const rows=[heading,'| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |'];
    for(const [id,title] of [['matchmoves','Score'],['matchglass','Glass'],['matchtouch','Glass with hands']]){
        const proof=readCase(id);
        assert.equal(proof.label,id);
        const {moves,score,glass,result,timing:t}=verifyMatch(proof);
        rows.push('| ['+title+'](../Validation/simulator/'+id+'.json) | '+moves+' | '+number(score)+' | '+
            (id==='matchmoves'?'—':glass)+' | '+result+' | '+t.fps.toFixed(2)+' | '+t.p95.toFixed(2)+' ms | '+number(t.worst.toFixed(2))+' ms | '+t.late+' / '+t.intervals+' |');
    }
    return text.slice(0,start)+rows.join('\n')+text.slice(end);
}

export function boardGuide(text,board,full,swipe,pace,effects){
    assert.equal(board.signatureVerified,true);
    assert.equal(board.sha256,full.packageSha256);
    assert.equal(board.packageBytes,full.packageBytes);
    assert.equal(board.methods,full.methods);
    assert.equal(effects.packageSha256,swipe.packageSha256);
    for(const p of [full,swipe,pace]){
        assert.equal(p.unity,board.unity);
        assert.equal(p.signatureVerified,true);
        assert.equal(p.methods,board.methods);
    }
    assert.equal(new Set([full,swipe,pace].map(p=>p.packageSha256)).size,3);
    const moves=effects.runs.map(r=>r.legalMoves);
    assert.equal(moves.length,12);
    assert.equal(effects.successfulSwipes,moves.length);
    assert.equal(new Set(effects.runs.map(r=>r.cycle+'-'+r.backend)).size,moves.length);
    assert(effects.runs.every(r=>Number.isInteger(r.legalMoves)&&r.legalMoves>0&&r.holdFrames>0&&r.refractionFrames>0));
    const line=(start,value)=>{
        const lines=text.split('\n').filter(t=>t.startsWith(start));
        assert.equal(lines.length,1,'Expected one paragraph for '+start);
        text=text.replace(lines[0],value(lines[0]));
    };
    const trial=(start,runs,levels)=>{
        const rates=[15,30,60,90,120];
        const losses=[];
        assert.equal(runs.length,rates.length*levels.length);
        for(const level of levels){
            const subset=runs.filter(r=>r.level===level);
            assert.deepEqual(subset.map(r=>r.hz).sort((a,b)=>a-b),rates);
            assert(subset.every(r=>r.replay===true&&['won','out of moves'].includes(r.result)));
            const lost=subset.filter(r=>r.result!=='won').map(r=>r.hz).sort((a,b)=>a-b);
            if(lost.length)losses.push('Level '+level+' at '+(lost.length===rates.length?'all rates':lost.join(', ')+' Hz'));
        }
        line('| '+start+' |',()=>'| '+start+' | '+runs.length+' | '+runs.filter(r=>r.result==='won').length+' | '+
            (losses.join(' · ')||'None')+' |');
    };
    trial('Follow the game’s hints on all three levels',board.rows,[1,2,3]);
    trial('Favor legal matches near remaining level 2 objectives',board.objective,[2]);
    line('The [five-scene build]',s=>{
        assert.match(s,/measures [\d,]+ bytes with \d+ translated methods/);
        return s.replace(/measures [\d,]+ bytes with \d+ translated methods/,
            'measures '+number(full.packageBytes)+' bytes with '+full.methods+' translated methods');
    });
    const play=pace.comparison.sections.play,all=pace.comparison.summary;
    const rate=x=>x.fps<30&&x.fps.toFixed(2)==='30.00'?'just under 30':x.fps.toFixed(2);
    const ms=n=>n.toFixed(2)+' ms';
    const budget=play.meetsP95?'At least 95% of intervals fit the 33.3 ms budget.':
        play.missed+' of '+play.count+' intervals exceeded the 33.3 ms budget.';
    line('**First interaction.**',()=>'**First interaction.** [Inspect the timing](Performance.md#compare-simulator-runs). '+
        'The Simulator averaged '+rate(play)+' fps from the playable board through the cascade and next legal move search. '+
        'Frame p95 was '+ms(play.frameMs.p95)+' and the longest interval was '+ms(play.frameMs.peak)+'. '+budget+
        ' Including startup, the run averaged '+rate(all)+' fps. '+
        'Start from a cold launch. Press and hold a gem, then swipe it. Look for the hold effect and background distortion. '+
        'The renderer submitted both effects in [12 recorded swipes](../Validation/gem-effects.json) across Preview and Simulator. '+
        'The game found '+Math.min(...moves)+' to '+Math.max(...moves)+' legal moves afterwards. Check the final pixels separately.');
    return text;
}

export function checkSummary(write=false){
    const file='Manual/Releases.md',manual=readFileSync(file,'utf8');
    const version=read('Playground/Packages/com.polyspecs.bridge/package.json').version;
    const parity=read('Validation/parity.json');
    const target=targetSummary(editorOf(),read('Validation/edit-mode.json'),read('Validation/play-mode.json'),read('Validation/arcade.json'));
    const inventory=read('Validation/bindings67.json');
    const coverage=projectCoverage();
    const navPath='Manual/Navigation.md',nav=readFileSync(navPath,'utf8');
    const navigation=navigationGuide(nav,coverage.table);
    const rigPath='Manual/Humanoid.md',rig=readFileSync(rigPath,'utf8');
    const characters=characterGuide(rig);
    const expected=releaseSummary(version,parity,read('Validation/unity67-library/results.json'),target+'\n\n'+replayCoverage(inventory,parity)+'\n\n'+engineCoverage(inventory)+'\n\n'+coverage.overview+'\n\n'+matchNote()+'\n\n'+interactionNote()+'\n\n'+playerNote()+'\n\n'+playthroughNote()+'\n\n'+cameraNote()+'\n\n'+routeNote()+'\n\n'+flightNote());
    const usagePath='Manual/Usage.md',usage=readFileSync(usagePath,'utf8');
    const survey=areaGuide(inventorySummary(usageSummary(usage,parity),inventory.programs,
        read('Validation/unity67-library/declarations.json').packages),inventory,read('Validation/usage.json'));
    const start=manual.indexOf(heading+'\n'),end=manual.indexOf(next+'\n');
    assert(start>0&&end>start&&start===manual.lastIndexOf(heading+'\n'));
    assert(manual.slice(0,start).includes('PolySpecs '+version+' '),'Check the SDK version in the introduction');
    const current=manual.slice(0,start)+expected+'\n'+manual.slice(end);
    const projectsPath='Manual/Projects.md',projects=readFileSync(projectsPath,'utf8');
    const readCase=id=>read('Validation/simulator/'+id+'.json');
    const viewsPath='Manual/Multiplayer.md',views=readFileSync(viewsPath,'utf8');
    const cameras=cameraGuide(views,readCase);
    const examples=carouselGuide(matchGuide(exampleGuide(projects,readCase),readCase),readCase);
    const board=boardGuide(examples,read('Validation/board.json'),read('Validation/simulator/gem-scenes.json'),
        read('Validation/simulator/gem-swipe.json'),boardResult(),read('Validation/gem-effects.json'));
    const perfPath='Manual/Performance.md',guide=readFileSync(perfPath,'utf8');
    const first=guide.indexOf('| Recording | Interaction |'),last=guide.indexOf('\n\n',first);
    assert(first>0&&last>first&&guide.lastIndexOf('| Recording | Interaction |')===first);
    const measured=measurementGuide(libraryTables(guide.slice(0,first)+performanceTable()+guide.slice(last)),readCase);
    const updated=playerGuide(measured,playerComparisons(readCase,inventory.programs));
    const physicsPath='Manual/Physics.md',physics=readFileSync(physicsPath,'utf8');
    const courses=installedMotion(physics,read('Validation/installed-rally.json'),read('Validation/installed-port.json'));
    if(write){
        if(cameras!==views)writeFileSync(viewsPath,cameras);
        if(navigation!==nav)writeFileSync(navPath,navigation);
        if(characters!==rig)writeFileSync(rigPath,characters);
        if(board!==projects)writeFileSync(projectsPath,board);
        if(courses!==physics)writeFileSync(physicsPath,courses);
        if(current!==manual)writeFileSync(file,current);
        if(survey!==usage)writeFileSync(usagePath,survey);
        if(updated!==guide)writeFileSync(perfPath,updated);
    }else{
        const hint='Run npm run release:summary after updating the evidence';
        assert.equal(manual,current,hint);
        assert.equal(usage,survey,hint);
        assert.equal(guide,updated,hint);
        assert.equal(physics,courses,hint);
        assert.equal(views,cameras,hint);
        assert.equal(nav,navigation,hint);
        assert.equal(rig,characters,hint);
        assert.equal(projects,board,hint);
    }
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
    assert(process.argv.slice(2).every(x=>x==='--write'));
    checkSummary(process.argv.includes('--write'));
}
