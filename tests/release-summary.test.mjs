import assert from 'node:assert/strict';
import test from 'node:test';
import {replayState,replayTotals} from '../docs/usage-evidence.mjs';
import {readFileSync} from 'node:fs';
import {editorOf} from '../tools/unity-version.mjs';
import {playerComparisons,playerGuide} from '../tools/comparison-notes.mjs';
import {cameraGuide,matchGuide,measurementGuide,exampleGuide,replayCoverage,engineCoverage,reachByArea,boardGuide,installedMotion,inventorySummary,checkSummary,releaseSummary,usageSummary,targetSummary} from '../tools/release-summary.mjs';

import {comparisons} from '../tools/probe-comparisons.mjs';

const load=p=>JSON.parse(readFileSync(p,'utf8'));

test('Roadster reports actual motion error separately from matching contact flags',()=>{
    const run=load('Validation/observations/roadster.json');
    const stages=comparisons.reader('Roadster').inspect(run);
    assert.equal(stages.length,60);
    assert(stages.every(row=>row.count===122));
    const {desktop,lens}=run.roadster;
    // See Vehicle and Axle in RoadsterTrial.cs. Keep all components of
    // both bodies and all four wheel readings in the exact comparison.
    const a=Buffer.from(desktop,'base64'),b=Buffer.from(lens,'base64');
    let position=0,rpm=0,peak=0,contacts=0;
    for(let i=0;i<stages.length;i++){
        const diff=j=>{
            const at=(2+stages.length+122*i+j)*4;
            return Math.abs(a.readFloatLE(at)-b.readFloatLE(at));
        };
        for(const j of [4,24])position=Math.max(position,Math.hypot(diff(j),diff(j+1),diff(j+2)));
        for(let j=44;j<104;j+=15){
            const speed=diff(j+3);
            peak=Math.max(peak,speed);rpm+=speed;
            if(diff(j+5)===0)contacts++;
        }
    }
    const manual=readFileSync('Manual/Multiplayer.md','utf8');
    assert(manual.includes('within '+Math.ceil(position*1000)+' mm of the Unity player'));
    assert.equal(contacts,240);
    assert(manual.includes('All '+contacts+' ground-contact flags matched'));
    assert(manual.includes((rpm/240).toFixed(1)+' rpm on average and by up to '+peak.toFixed(1)+' rpm'));
    const {views,matched,images,peaks}=load('Validation/simulator/relay.json').comparison.summary;
    assert.equal(views,matched);
    assert(manual.includes(matched+' views stayed within all pose, lens and viewport limits'));
    const read=k=>load('Validation/simulator/'+k+'.json');
    assert.equal(cameraGuide(manual,read),manual);
    assert.throws(()=>cameraGuide(manual+manual,read),/camera results/);
    assert.throws(()=>cameraGuide(manual,id=>{
        const proof=read(id);
        if(id==='relay')proof.comparison.summary.peaks.degrees=0;
        return proof;
    }),/deep-equal/);
    assert(manual.includes((peaks.metres*1000).toFixed(2)+' mm and '+peaks.degrees.toFixed(3)+'°'));
    assert(manual.includes('All '+images+' image samples'));
});

test('Player tables use the signed projects, complete timing windows and independently verified values',()=>{
    const manual=readFileSync('Manual/Performance.md','utf8');
    const read=k=>load('Validation/simulator/'+k+'.json');
    const programs=load('Validation/bindings67.json').programs;
    const summary=playerComparisons(read,programs);
    assert.equal(summary.total,530821);
    assert.equal(summary.exact,485852);
    assert.equal(summary.rows.length,7);
    assert.equal(summary.values.length,336);
    const failures={imprint:'65 / 19,344',roadster:'5,575 / 7,320',horizon:'210 / 18,312',
        damask:'140 / 22,008',scrim:'556 / 23,520',cairns:'8 / 264',sleet:'8 / 252',
        lazuli:'1 / 2,988',pane:'57 / 7,680',pendulum:'38 / 322',sodalite:'403 / 8,848',
        telltale:'4 / 225',topaz:'1 / 85',raylight:'2 / 431',sunbow:'1 / 834',
        cartouche:'364 / 7,072',stained:'187 / 5,832',furnace:'52 / 1,548'};
    assert.equal(summary.differences.length,Object.keys(failures).length);
    for(const id of ['panorama','vellum','gouache','solstice']){
        assert(summary.values.some(r=>r.includes('/simulator/'+id+'.json)')),id);
        assert(!summary.differences.some(r=>r.includes('/observations/'+id+'.json)')),id);
    }
    for(const [id,bounds] of Object.entries(failures)){
        const row=summary.differences.find(r=>r.includes('/observations/'+id+'.json)'));
        assert(row?.includes(bounds));
        assert(!summary.values.concat(summary.rows).some(r=>r.includes('/'+id+'.json)')));
    }
    assert.deepEqual(summary.groups.flatMap(g=>g[2]).sort(),[...summary.values].sort());
    assert.match(manual,/Across 342 numeric tests, 485,852 of 530,821 values were equal/);
    assert.equal(manual.includes('signed 0.70 preview'),summary.preview);
    assert.equal(playerGuide(manual,{...summary,preview:false}).includes('signed 0.70 preview'),false);
    assert(summary.warnings.some(row=>row.includes('Starter Assets jump')&&row.includes('#PS218) ×4')));
    assert.equal(playerGuide(manual,summary),manual);
    for(const key of ['tandem','turnstile','touchpad','pines','ridgeline','starlane','crosswire']){
        const row=summary.rows.find(t=>t.includes('/'+key+'.json)'));
        const times=read(key)[key].timing.intervals;
        assert(row.endsWith(' | '+times.filter(us=>us*30>1e6).length+' / '+times.length+' |'));
        assert(row.includes(' | '+(1e6*times.length/times.reduce((a,b)=>a+b)).toFixed(2)+' | '));
    }
    assert.throws(()=>playerComparisons(read,{...programs,ridgeline:{packageSha256:'0'.repeat(64)}}),/Signed recording changed/);
    assert.throws(()=>playerComparisons(k=>{
        const p=read(k);
        if(k==='starlane')p.starlane.timing.intervals.shift();
        return p;
    },programs));
    assert.throws(()=>playerGuide(manual+'\n## Compare two players\n',summary));
});

test('Match 3 reports every missed 30 fps budget against the complete run',()=>{
    const manual=readFileSync('Manual/Projects.md','utf8');
    const proof=id=>load('Validation/simulator/'+id+'.json');
    const render=matchGuide(manual,proof);
    assert.equal(render,manual);
    for(const id of ['matchmoves','matchglass','matchtouch']){
        const row=render.split('\n').find(line=>line.includes('simulator/'+id+'.json)'));
        const times=proof(id).comparison.microseconds;
        const late=times.filter(us=>us*30>1000000).length;
        assert(row.endsWith(' | '+late+' / '+times.length+' |'));
    }
});
test('API comparison links each exporter warning and counts repeated diagnostics separately from runtime results',()=>{
    const manual=readFileSync('Manual/Performance.md','utf8');
    const proof=id=>load('Validation/simulator/'+id+'.json');
    const output=measurementGuide(manual,proof);
    assert.equal(output,manual);
    const row=id=>output.split('\n').find(line=>line.includes('simulator/'+id+'.json)'));
    assert.ok(row('folio').includes('[PS193](https://polyspecs.dev/diagnostics/#PS193) ×4'));
    assert.equal(row('folio').split('[PS193]').length,2);
    assert.ok(row('acoustics').endsWith(' | None |'));
    for(const diagnostics of [undefined,{},['PS193)'],[123],['unknown']]){
        assert.throws(()=>measurementGuide(manual,id=>({...proof(id),diagnostics})));
    }
});

test('replay areas count each name once across overloads and rank unseen calls by project breadth',()=>{
    const data={survey:{'XR.Hand.Read':[2,1,1,1,1],'Unity.XR.Rig.Run':[1,0,0,1,1],
        'UIElements.Slider.get_value':[3,0,0,0,0],'UIElements.Button.Click':[2,2,0,0,0],
        'Unity.Mathematics.math.abs':[1,1,1,0,0],'AudioSource.Play':[1,1,0,0,0]}};
    const members=Object.keys(data.survey).map(k=>[k,1,k.includes('Slider')?50:3,k.includes('Button')?[3,4]:[3]]);
    const report=reachByArea(data,{members});
    assert.match(report,/XR \| 2 \/ 2 \| 100\.0% \| All observed/);
    assert.match(report,/UI Toolkit \| 0 \/ 2 .*replay=none&member=UIElements.Button.Click/);
    assert.match(report,/Unity Mathematics \| 1 \/ 1/);
    assert.match(report,/Core and other APIs \| 0 \/ 1/);
    assert.doesNotMatch(report,/Slider|undefined/);
    assert.throws(()=>reachByArea(data,{members:members.slice(1)}));
    assert.throws(()=>reachByArea(data,{members:[...members,members[0]]}));
});

test('missing execution stays separate from a missing declaration and a local-only name',()=>{
    const common=[[3,1,1,1,1],[2,1,0,1,1],[2,1,0,1,0],[1,0,0,0,0],[0,0,0,0,0]];
    assert.deepEqual(common.map(replayState),['hit','hit','idle','absent','unmatched']);
    assert.deepEqual(replayTotals([...common,undefined]),{hit:2,idle:1,absent:1,unmatched:1,outside:1});
    const rows=Object.fromEntries(common.map((v,i)=>['Thing.Op'+i,v]));
    const lines=reachByArea({survey:rows},{members:Object.keys(rows).map(k=>[k,1,1,[0]])});
    assert.match(lines,/3 names without a recorded call/);
    for(const key of ['idle','absent','unmatched'])assert(lines.includes('?replay='+key+'#explore-member-names'));
    assert.match(replayCoverage({survey:rows,programs:{one:{}}},{scope:{names:5}}),
        /3 names have no recorded execution, including 1 without a matching public declaration/);
});

test('signed call evidence counts distinct names across both routes and validates the denominator',()=>{
    const sample={survey:{first:[4,2,1,0,0],both:[3,1,1,1,1],silent:[1,0,0,1,0]},programs:{one:{},two:{}}};
    const parity={scope:{names:3}};
    const line=replayCoverage(sample,parity);
    assert.match(line,/2 of 3 survey names \(66\.7%\)/);
    assert.match(line,/2 signed replays/);
    assert.throws(()=>replayCoverage(sample,{scope:{names:4}}));
    sample.survey.silent[4]=2;
    assert.throws(()=>replayCoverage(sample,parity));
});

test('Gem Hunter guide follows signed game evidence and rejects stale or missing runs',()=>{
    const text=readFileSync('Manual/Projects.md','utf8');
    const board=load('Validation/board.json'),effects=load('Validation/gem-effects.json');
    const [game,swipe,pace]=['gem-scenes','gem-swipe','gem-pace'].map(k=>load('Validation/simulator/'+k+'.json'));
    const render=()=>boardGuide(text,board,game,swipe,pace,effects);
    assert.equal(render(),text);
    pace.comparison.sections.play.fps=29.9996;
    assert.match(render(),/averaged just under 30 fps/);
    const row=board.rows.pop();
    assert.throws(render);
    board.rows.push(row);
    effects.packageSha256=game.packageSha256;
    assert.throws(render);
    effects.packageSha256=swipe.packageSha256;
    effects.runs[2].cycle=effects.runs[0].cycle;
    assert.throws(render);
});

test('installed courses report the measured distances and reject missing or incomplete trials',()=>{
    const file=readFileSync('Manual/Physics.md','utf8');
    const rally=load('Validation/installed-rally.json'),port=load('Validation/installed-port.json');
    const summary=()=>installedMotion(file,rally,port);
    assert.equal(summary(),file);
    assert.throws(()=>installedMotion(file+file,rally,port));
    rally.loaded.maxTireMm=0.1457;
    port.instantiated.within1mm=234;
    assert.match(summary(),/0\.146 mm for the loaded course/);
    assert.match(summary(),/234 in its clone/);
    for(const [record,key,value] of [[port.loaded,'within1mm',241],[rally.loaded,'maxTireMm',NaN],
        [port.instantiated,'matchingGuide',239],[rally.instantiated,'contactsMatched',483]]){
        const saved=record[key];
        record[key]=value;
        assert.throws(summary);
        record[key]=saved;
    }
});

test('the manual counts each signed replay once and checks the matching package identity',()=>{
    const manual=readFileSync('Manual/Usage.md','utf8');
    const programs=load('Validation/bindings67.json').programs;
    const packages=load('Validation/unity67-library/declarations.json').packages;
    assert.equal(inventorySummary(manual,programs,packages),manual);
    assert.throws(()=>inventorySummary(manual+manual,programs,packages));
    assert.throws(()=>inventorySummary(manual,{},packages));
    packages[Object.keys(packages)[0]].packageSha256='stale';
    assert.throws(()=>inventorySummary(manual,programs,packages));
});

test('usage counts follow the matching release and reject impossible or ambiguous evidence',()=>{
    const manual=readFileSync('Manual/Usage.md','utf8');
    const data=load('Validation/parity.json');
    const now=data.releases[data.version];
    now.names=1234;
    now.sites=23456;
    const next=usageSummary(manual,data);
    assert.match(next,/1,234 of 3,536.*23,456 of 57,125/);
    assert.equal(usageSummary(next,data),next);
    assert.throws(()=>usageSummary(manual+manual,data));
    assert.throws(()=>usageSummary('',data));
    now.sites=data.scope.sites+1;
    assert.throws(()=>usageSummary(manual,data));
});

test('the release note retains all the original scenes and both Unity baselines',()=>{
    checkSummary();
    const version=load('Playground/Packages/com.polyspecs.bridge/package.json').version;
    const parity=load('Validation/parity.json'),samples=load('Validation/unity67-library/results.json');
    const text=releaseSummary(version,parity,samples);
    for(const row of Object.values(parity.groups).flat())
        assert.equal(text.includes('- '+row.name+'\n'),!parity.releases[version].passed.includes(row.id));
    const duplicate=structuredClone(parity),first=Object.keys(duplicate.groups)[0];
    duplicate.groups[first].push(duplicate.groups[first][0]);
    assert.throws(()=>releaseSummary(version,duplicate,samples));
    for(const t of [samples.editor.totals,samples.player.totals]){
        assert(text.includes(t.matched+' / 84 ('+t.percent+'%)'));
    }
    for(const change of [
        v=>v.editor.rows.splice(v.editor.rows.findIndex(row=>row.blocked),1),
        v=>v.player.rows.splice(v.player.rows.findIndex(row=>row.unavailable),1),
        v=>v.player.totals.matched++,
        v=>v.focused.observations++,
        v=>v.clients[1].id=v.clients[0].id,
        v=>v.unity='6000.2.6f2',
        v=>v.version='0.0.0'
    ]){
        const value=structuredClone(samples);
        change(value);
        assert.throws(()=>releaseSummary(version,parity,value));
    }
    parity.releases[version].score+=2.5;
    assert.throws(()=>releaseSummary(version,parity,samples));
});

test('the current Unity target, test counts and signed Arcade sizes must agree',()=>{
    const data=[load('Validation/edit-mode.json'),load('Validation/play-mode.json'),load('Validation/arcade.json')];
    const editor=editorOf();
    const text=targetSummary(editor,...data);
    for(const token of [editor,data[0].checks.length+' [Edit Mode]',data[1].checks.length+' [Play Mode]',
        data[2].length+' signed'])assert(text.includes(token));
    for(const change of [
        ([e])=>e.unity='6000.0.0f1',
        ([,p])=>p.checks[0].result='Skipped',
        ([,p])=>p.checks.push(p.checks[0]),
        ([,,a])=>a.pop(),
        ([,,a])=>a[0].unity='6000.0.0f1',
        ([,,a])=>a[0].signatureVerified=false,
        ([,,a])=>a[0].packageBytes=25_000_001,
        ([,,a])=>a[0].frames=59
    ]){
        const next=structuredClone(data);
        change(next);
        assert.throws(()=>targetSummary(editor,...next));
    }
});

test('sample project timing rows require signed comparisons with their own identities',()=>{
    const read=id=>JSON.parse(readFileSync('Validation/simulator/'+id+'.json','utf8'));
    const samples=readFileSync('Manual/Projects.md','utf8');
    assert.equal(exampleGuide(samples,read),samples);
    assert.throws(()=>exampleGuide(samples,()=>read('patterns')));
    assert.throws(()=>exampleGuide(samples,id=>{
        const row=read(id);
        if(id==='tilepalette')row.comparison.simulator[0][2][0][1]++;
        return row;
    }));
    assert.throws(()=>exampleGuide(samples+samples,read));
});

test('Overload coverage uses the entire module inventory, including modules with no hits',()=>{
    const data={modules:{
        A:{methods:5,compiled:4,observed:3},
        B:{methods:5,compiled:0,observed:0}
    }};
    assert.match(engineCoverage(data),/3 of 10 public engine methods \(30\.0%\)/);
    for(const change of [{methods:3},{compiled:2},{observed:6},{observed:NaN},{compiled:-1},{methods:4.5}])
        assert.throws(()=>engineCoverage({modules:{A:{...data.modules.A,...change}}}));
    assert.throws(()=>engineCoverage({modules:{}}));
});
