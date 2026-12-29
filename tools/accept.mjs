// Run a generated project in an open Lens Studio. Do not push to a device.
// Assert the associated signed SPK separately. Simulator executes the editor
// project and the macOS native sibling, never the SPK's ARM64 library.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {existsSync,readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {boardIdle,boardSummary,wellSummary} from './route-intervals.mjs';
import {verifyReceiptTarget} from './simulator-receipt.mjs';
import {hasRuntimeFailure,projectPrints} from './preview-lines.mjs';
import {captureTrial,playerTrial} from './player-trials.mjs';
import {showroom} from './showroom-controls.mjs';
import {readUsage} from '../Playground/Packages/com.polyspecs.bridge/Tools~/api-usage.mjs';

const [folder,label,marker,waitFor,windowArg]=process.argv.slice(2);
const repeating=process.argv.slice(2).includes('--repeat');
const repeat=repeating?await import('./preview-cadence.mjs'):null;
if(repeat){
    assert(process.argv.slice(7).includes('--repeat'),'Pass --repeat after the log window in milliseconds');
    assert(!process.argv.includes('--record-errors'),'Cannot record errors during a timing comparison');
    repeat.verifyRepeatLimit(folder,label);
    repeat.repeatTarget(label);
}
// The 6000.2 declaration audit still references these original runs.
if(['forms','freight','ownership','surface'].includes(label))throw Error('For 6000.7 use replay-'+label);
const windowMs=Number(windowArg||(waitFor?55000:15000));
if(!Number.isInteger(windowMs)||windowMs<1000||windowMs>600000)throw Error('Use a 1–600 second log window in milliseconds.');
if(!folder||!label||!/^[\w-]+$/.test(label))throw Error('Usage: node tools/accept.mjs <Project directory> <test-name> ["required text"]');
const preview=fileURLToPath(new URL('./lens-preview.mjs',import.meta.url));
function tool(name,args={}){
    return JSON.parse(execFileSync(process.execPath,[preview,folder,name,JSON.stringify(args)],
        {encoding:'utf8',timeout:Math.max(100000,windowMs+65000),maxBuffer:8*1024*1024}));
}
const logs=opts=>tool('RunAndCollectLogsTool',{previewName:'Simulator',...opts});
const parent=resolve(folder,'..');
const report=JSON.parse(readFileSync(join(parent,'report.json'),'utf8'));
const bytes=readFileSync(join(parent,'PolySpecs.spk'));
const hash=buffer=>createHash('sha256').update(buffer).digest('hex');
assert(report.accepted&&report.signatureVerified&&report.mode==='Standalone');
assert.equal(report.sha256,hash(bytes));
assert.equal(bytes.length,report.packageBytes);
assert(bytes.length<=25_000_000&&bytes.length<=report.budgetBytes);
if(/^station\d\d$/.test(label)){
    const {stationProgram}=await import('./station-measures.mjs');
    stationProgram(parent,label.slice(-2));
}
const hasTS=readdirSync(join(folder,'Assets'),{recursive:true}).some(p=>p.endsWith('.ts'));
const typescript=hasTS?tool('RecompileTypeScriptTool'):{status:'succeeded'};
if(typescript.status!=='succeeded')throw Error('Compilation failed: '+JSON.stringify(typescript.errors));
const observing=process.argv.slice(7).includes('--observe-running');
const groupGame=label==='sequence';
const recordedExample=['patterns','bricktiles','digtiles','tilepalette','cascade'].includes(label);
const matchedGame=['matchmoves','matchglass','matchtouch'].includes(label);
const pairedSamples=label==='carousel'||Object.hasOwn(showroom,label)||recordedExample||matchedGame||label==='accessor'||/^(?:stream|seek[1-4])$/.test(label)||['daylight','folio','inversion','luma','occlusion','piers','plates','reframe','signal','soundstage','stash','swatch','theatre','trackednodes','filters','batchqueries','savegraph','formation','valley','devices','sheetgui','geometry','acoustics','queryarrays','polygonpaths','tileedits','hierarchy','duration','deformation','warriors','xr-selection'].includes(label)||/^station0[1-489]$/.test(label);
const viewSeries=label==='relay';
const physicsBodies=/^bodies-(native|script)$/.test(label);
const playthrough=/^(stars|barrage|pitch|descent|merchant|labyrinth|matchroom|matchclock)$/.test(label);
if(playthrough)assert.equal(report.packageId,'dev.polyspecs.tests.'+label);
const trial=playerTrial(label);
const traceTest=!!trial||["core2d","pinball","shooter","workshop2d","sandbox2d"].includes(label);
const cameraTest=/^(?:cameras[01]\d|axle|crew|drive|magnets|sky|windows)$/.test(label);
const regatta=label==='regatta'&&report.packageId==='dev.polyspecs.tests.regatta';
const ascent=label==='ascent'&&report.packageId==='dev.polyspecs.tests.ascent';
try{
    if(observing&&!regatta&&!ascent)throw Error('Use --observe-running only for full game runs');
    // Always close the preview when a long-running window fails too.
    const result=regatta||ascent?await (await import('./game-window.mjs')).followGame(logs,
        ascent?'three switches, Level2 movement PASS':'4 new boats, throttle PASS',windowMs,ascent?'Ascent':'Race',observing?folder:null):
        logs({mode:'refresh',maxWindowMs:windowMs,untilText:waitFor||'60 frames |',
            ...(traceTest||groupGame||pairedSamples||viewSeries||physicsBodies||playthrough||cameraTest||/^surface-/.test(label)||label==='rebinding-shot'||label==='ribbon-flight'||label==='parameters'||label==='remapping'||label==='badge'||label==='composition'||label==='keylayout'||label==='tide-bell'||label==='tide-import'||label==='hingeframes'||label.startsWith('pace-')?{quietWindowMs:-1}:{})});
    const warnings=result.errors.filter(e=>e.startsWith('W '));
    const errors=result.errors.filter(e=>!e.startsWith('W '));
    const source=/^(?:source|render)-[a-z0-9]+$/.test(label)&&report.packageId==='dev.polyspecs.tests.'+label.replace('-','');
    const cloth=/^cloth-(30|50|60|90|api)$/.test(label)&&report.packageId==='dev.polyspecs.tests.fabric';
    const card=label==='scorecard'&&report.packageId==='dev.polyspecs.tests.scorecard';
    const libraryPace=/^pace-[a-z0-9]+$/.test(label);
    const timing=card||libraryPace||label==='intervals'&&report.packageId==='dev.polyspecs.tests.intervals';
    const effectorSteps=label==='effectorsteps';
    const hingeFrames=label==='hingeframes';
    const shortcut=label==='shortcut';
    const poseChain=label==='posechain';
    const rallyTiming=label==='rally-script'||label==='rally-native';
    if(rallyTiming)assert.equal(report.packageId,'dev.polyspecs.trial.'+label.replace('-',''));
    const surface=/^surface-(single|multiple|events|anchors|cycle)$/.test(label);
    if(surface)assert.equal(waitFor,'Surfaces concluded');
    const wellTiming=label==='kit-well';
    if(wellTiming)assert.equal(report.packageId,'dev.polyspecs.consumer');
    const boardTiming=label==='gem-pace';
    if(boardTiming)assert.equal(report.packageId,'dev.polyspecs.trial.init');
    const measurePhysics=/^physics-(?:0[1-9]|1[0-2])$/.test(label);
    if(measurePhysics)assert.equal(report.packageId,'dev.polyspecs.dynamics'+Number(label.slice(-2)));
    const cueSheet=label==='cue-sheet';
    const spritePress=label==='sprite-layers'||label==='sprite-default';
    const harbor=label==='tide-bell'||label==='tide-import';
    const textTrial=label==='rebinding-shot'||label==='ribbon-flight'||label==='parameters'||label==='remapping'||label==='badge'||label==='composition'||label==='keylayout';
    const prints=traceTest||groupGame||pairedSamples||viewSeries||physicsBodies||playthrough||textTrial||harbor||surface||cueSheet||spritePress||source||cloth||timing||boardTiming||wellTiming||measurePhysics||rallyTiming||effectorSteps||hingeFrames||shortcut||poseChain?projectPrints(result,waitFor):result.prints;
    const lines=prints.filter(p=>p.includes('[PolySpecs]')).map(p=>p.slice(p.indexOf('[PolySpecs]')+11).trim());
    // Pixel and pose transfers contain large private samples. Keep failure
    // diagnostics useful without printing the transfer payloads.
    const diagnostic=lines.filter(v=>!/(?:^(?:Gems|Move) |^(?:Core|Workshop|Sandbox|Arc|Shooter|Daylight|Folio|Inversion|Luma|Occlusion|Piers|Plates|Reframe|Signal|Soundstage|Stash|Swatch|Theatre|Cascade|Tracked devices|Filters|Batches|Save graph|Formation|Valley|Device layouts|Panel layout|Geometry|Acoustics|Queries|Regions|Tile edits|Warriors|Deformation|Selection|Stream|Seek|Accessor) data |^Tiles \d+ |^Periods |^Station (?:intervals|input) |^Sequence (?:data|intervals) |^Hierarchy data |^Frame data |^View data |^Body data |^Pose data |^Surface data |^Surface checkpoint |^Ink |^Window \d|^Grade \d|^Motion row |^Renderer pixels |[A-Za-z0-9+/]{96})/.test(v)).slice(-12);
    if(errors.length||result.status!=='success'||result.errorsCapped||!traceTest&&!groupGame&&!pairedSamples&&!viewSeries&&!physicsBodies&&!playthrough&&!textTrial&&!harbor&&!surface&&!cueSheet&&!spritePress&&!source&&!cloth&&!timing&&!boardTiming&&!wellTiming&&!rallyTiming&&!measurePhysics&&!effectorSteps&&!hingeFrames&&!shortcut&&!poseChain&&result.printsCapped)throw Error(JSON.stringify({
        status:result.status,errorsCapped:result.errorsCapped,printsCapped:result.printsCapped,
        events:lines.length,diagnostic,errors:errors.slice(0,6)
    }));
    assert(lines.some(l=>l.includes('60 frames |')),'No 60-frame checkpoint');
    assert(lines.some(l=>l.includes('ready | '+report.objects+' objects')&&l.includes('| '+report.methods+' methods | '+(report.nativeBytes?'NDK':'portable'))),'Unexpected program or backend');
    if(marker)assert(lines.some(l=>l.includes(marker)),'Expected '+marker+' in '+JSON.stringify(diagnostic));
    const proof={label,runner:'Lens Studio Simulator',unity:report.unity,mode:report.mode,packageId:report.packageId,
        packageSha256:hash(bytes),scriptSha256:hash(readFileSync(join(folder,'Assets','Bridge.js'))),
        packageBytes:bytes.length,signatureVerified:report.signatureVerified,
        meshCount:report.meshes,triangles:report.triangles,textures:report.textures,nativeBytes:report.nativeBytes,
        objects:report.objects,scripts:report.scripts,methods:report.methods,
        diagnostics:report.issues.map(d=>d.code),warningCount:warnings.length,errors:errors.length,
        // Keep machine paths, connection details and user print messages out of reports.
        checkpoints:lines.filter(l=>trial?.checkpoint&&l.startsWith(trial.checkpoint)||/ready \||^Seek [1-4] \| 180 updates, 56 actors captured$|^Warriors \| 144 updates, 25 poses captured$|^60 frames \||^Course \| 60 frames captured$| PASS$|^Unwind \| \d+ markers sampled$|^Project .*s sampled$|^Package .* measurements sampled$|^RootStep \| 150 frames sampled$|^(?:Crosswind|Vista) \| 4 color targets sampled$/.test(l)&&!l.includes('://')&&!l.includes('/Users/'))};
    if(observing)proof.observer='Reattached to the same running Simulator using the complete Studio log and overlapping MCP windows';
    if(label==='profile'){
        assert.equal(report.packageId,'dev.polyspecs.tests.profile');
        const ref=readFileSync(join(parent,'reference.json'),'utf8');
        const values=JSON.parse(ref);
        assert.equal(values.length,61);
        assert(values.every(Number.isFinite));
        const source=readFileSync(join(folder,'Assets','Bridge.js'),'utf8');
        assert(source.includes('const profileReference='+ref+';'));
        assert(source.includes(readFileSync('Validation/Interop/ProfileTrace.js','utf8').trim()));
        const result='Profile | 61 Unity settings, 28 checks, timed scopes, focus and quit veto PASS';
        assert.equal(lines.filter(line=>line===result).length,1);
        const sources=['Runtime/ProfileProbe.cs','Editor/ProfileTrials.cs','Interop/ProfileTrace.js'];
        const fixture=['scene.json','methods.js','reference.json'];
        for(const file of fixture)assert(readFileSync(join(parent,file)).equals(readFileSync(join('Validation/Fixtures/profile',file))),file);
        proof.comparison={name:'Graphics profile',sources:Object.fromEntries(sources.map(k=>[k,hash(readFileSync('Validation/'+k))])),
            fixture:Object.fromEntries(fixture.map(f=>[f,hash(readFileSync(join(parent,f)))])),count:values.length,checks:28};
    }
    if(label==='basin'){
        assert.equal(report.packageId,'dev.polyspecs.tests.basin');
        const hit=lines.filter(l=>l.startsWith('Basins | '));
        assert.equal(hit.length,1);
        const match=/^Basins \| (\d+) overloads, (\d+) buffered queries, 3 null buffers, (\d+) counters and layers, peak (\d+) um PASS$/.exec(hit[0]);
        assert(match,'Missing buffered query comparison');
        const ref=readFileSync(join(parent,'reference.json'),'utf8');
        const {unity,overloads,count,used,errors}=JSON.parse(ref);
        assert.equal(unity,report.unity);
        assert.deepEqual([overloads,count,used,errors],[47,56,147,7]);
        assert.deepEqual(match.slice(1,4).map(Number),[overloads,count,used]);
        const peakMicrons=Number(match[4]);
        assert(peakMicrons<=1000);
        const sources=['Runtime/BasinTrial.cs','Editor/BasinTrials.cs','Interop/BasinTrace.js'];
        const source=readFileSync(join(folder,'Assets','Bridge.js'),'utf8');
        assert(source.includes('const basinReference='+ref+';'));
        assert(source.includes(readFileSync('Validation/Interop/BasinTrace.js','utf8').trim()));
        proof.comparison={name:'Basins',sources:Object.fromEntries(sources.map(k=>[k,hash(readFileSync('Validation/'+k))])),
            reference:hash(ref),overloads,count,used,peakMicrons};
    }
    if(hingeFrames){
        const {captureHingeFrames}=await import('./hinge-frames.mjs');
        captureHingeFrames(lines,proof,parent,report);
    }
    if(effectorSteps){
        assert(!result.rotated,'Simulator log changed during recording');
        assert(report.nativePlanar&&report.packageId==='dev.polyspecs.tests.effectorsteps');
        const {effectorSummary}=await import('./route-intervals.mjs');
        const sources=['Interop/EffectorSteps.js','Editor/EffectorTrials.cs'];
        const trace=readFileSync('Validation/Interop/EffectorSteps.js','utf8');
        assert(readFileSync(join(folder,'Assets','Bridge.js'),'utf8').includes(trace),'Effector runner changed');
        const raw=readFileSync(join(parent,'..','reference.json'));
        const reference=JSON.parse(raw);
        assert.equal(reference.unity,proof.unity);
        proof.comparison={...effectorSummary(prints,reference),reference:hash(raw),
            sources:Object.fromEntries(sources.map(k=>[k,hash(readFileSync('Validation/'+k))]))};
    }
    if(rallyTiming){
        assert(!result.rotated,'Simulator log changed during recording');
        const backend=label.slice('rally-'.length);
        assert.equal(report.nativePlanar,backend==='native');
        const {rallySummary}=await import('./route-intervals.mjs');
        const sources=['Editor/RallyCadenceTrials.cs','Interop/RallyTrace.js'];
        const trace=readFileSync('Validation/Interop/RallyTrace.js','utf8');
        assert(readFileSync(join(folder,'Assets','Bridge.js'),'utf8').includes(trace),'Driving inputs differ from the signed course');
        assert(report.playerPrepared&&!report.issues.some(x=>x.code==='PS350'),'Rally needs a complete desktop registration table');
        const registration={scripts:report.playerRankedScripts,physics:report.playerRankedPhysics};
        assert(registration.scripts>0&&registration.physics>0);
        proof.comparison={...rallySummary(prints,backend),registration,sources:Object.fromEntries(
            sources.map(k=>[k,hash(readFileSync('Validation/'+k))]))};
    }
    if(measurePhysics){
        assert(!result.rotated,'Simulator log changed during recording');
        const {physicsSummary,solverMessages}=await import('./route-intervals.mjs');
        const sources=['Editor/DynamicsBundles.cs','Interop/DynamicsTrace.js'];
        const scenes=JSON.parse(readFileSync(join(parent,'scene.json'),'utf8')).scenes;
        const trace=readFileSync('Validation/Interop/DynamicsTrace.js','utf8');
        assert(readFileSync(join(folder,'Assets','Bridge.js'),'utf8').includes(trace),'Physics runner differs from the signed project');
        const solver=solverMessages(prints);
        proof.comparison={...physicsSummary(prints,scenes.map(row=>row.name)),solver,sources:Object.fromEntries(
            sources.map(k=>[k,hash(readFileSync('Validation/'+k))]))};
    }
    if(label==='rebinding-shot'){
        assert.equal(waitFor,'Shot finished');
        assert(!result.rotated&&result.untilTextSeen,'Incomplete Simulator run');
        const {captureShot}=await import('./rebinding-shot.mjs');
        captureShot(prints,proof,folder);
    }
    if(label==='ribbon-flight'){
        assert.equal(waitFor,'Flight finished');
        assert(!result.rotated&&result.untilTextSeen,'Incomplete Simulator run');
        const {captureFlight}=await import('./particle-trails.mjs');
        captureFlight(prints,proof,folder);
    }
    if(label==='remapping'||label==='parameters'){
        assert.equal(waitFor,label==='remapping'?'Remap finished':'Parameter survey finished');
        assert(!result.rotated&&result.untilTextSeen,'Incomplete Simulator run');
        const {captureRemapping}=await import('./remapping.mjs');
        captureRemapping(prints,proof,folder);
    }
    if(label==='composition'||label==='keylayout'){
        assert.equal(waitFor,label==='composition'?'Text concluded':'Layout concluded');
        assert(!result.rotated&&result.untilTextSeen,'Incomplete Simulator run');
        const {captureComposition,captureKeyLayout}=await import('./composition.mjs');
        if(label==='composition')captureComposition(prints,proof,folder);
        else captureKeyLayout(prints,proof,folder);
    }
    if(harbor){
        assert.equal(waitFor,'Harbor concluded');
        assert(!result.rotated&&result.untilTextSeen,'Incomplete Simulator run');
        const {captureTideBell}=await import('./tide-bell.mjs');
        captureTideBell(prints,proof,folder);
    }
    if(surface){
        assert(!result.rotated&&result.untilTextSeen,'Incomplete Simulator run');
        const {captureSurfaces}=await import('./ar-placement.mjs');
        captureSurfaces(prints,proof,folder);
    }
    if(wellTiming){
        assert(!result.rotated,'Simulator log changed during recording');
        const sources=['Editor/ConsumerTrials.cs','Interop/LightwellTrace.js'];
        const trace=readFileSync('Validation/Interop/LightwellTrace.js','utf8');
        assert(readFileSync(join(folder,'Assets','Bridge.js'),'utf8').includes(trace),'Puzzle trace differs from signed project');
        proof.comparison={...wellSummary(prints),sources:Object.fromEntries(
            sources.map(k=>[k,hash(readFileSync('Validation/'+k))]))};
    }
    if(boardTiming||label==='gem-swipe'){
        const trace=readFileSync('Validation/Interop/GemTrace.js','utf8');
        assert(readFileSync(join(folder,'Assets','Bridge.js'),'utf8').includes(trace),'Board probe differs from the signed project');
        assert.equal(lines.filter(l=>boardIdle.test(l)).length,1,
            'Require the first legal-move search after the swipe');
    }
    if(boardTiming){
        assert(!result.rotated,'Simulator log changed during recording');
        const sources=['Editor/BuildSamples2D.cs','Interop/GemTrace.js'];
        proof.comparison={...boardSummary(prints),sources:Object.fromEntries(
            sources.map(k=>[k,hash(readFileSync('Validation/'+k))]))};
    }
    if(libraryPace){
        assert.equal(waitFor,'Library timing complete');
        assert(!result.rotated);
        const {capturePace}=await import('./library-pace.mjs');
        capturePace(lines,prints,proof,parent,report);
    }else if(timing){
        const {readFrameLog,frameSummary}=await import('../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs');
        const goal=card?'Score Card | 30 scoreboard updates PASS':'Updraft | hover, cancelled drag, two hands, ray, poke, midair reset and 3 deliveries PASS';
        const finish=lines.indexOf(goal);
        assert(finish>0&&finish===lines.lastIndexOf(goal),'Expected one complete timing run');
        // Include every complete timing block before the game finishes.
        // The first update establishes the clock. No trimming of slow frames.
        assert(!result.rotated,'Simulator log changed during recording');
        const end=prints.findIndex(x=>x.includes('[PolySpecs] '+goal));
        const blocks=prints.slice(0,end).filter(x=>x.includes('[PolySpecs] Frame intervals | '));
        assert.equal(blocks.length,lines.slice(0,finish).filter(x=>x.startsWith('Frame intervals | ')).length);
        const run=readFrameLog(blocks,{simulator:true});
        run.source='Lens Studio Simulator';
        assert(run.entries.length>=(card?384:48),'Incomplete timing window');
        const sources=card?['Runtime/ScoreCardTrial.cs','Editor/ScoreCardTrials.cs','Interop/ScoreCardTrace.js']:
            ['Editor/IntervalTrials.cs','Interop/UpdraftTrace.js'];
        proof.comparison={name:card?'Score Card':'Updraft',
            sources:Object.fromEntries(sources.map(k=>[k,hash(readFileSync('Validation/'+k))])),
            clock:run.clock,entries:run.entries,summary:frameSummary(run)};
        if(card){
            assert(lines.includes('Score Card | 8 captions, 80 values matched Unity PASS'));
            const metrics=lines.filter(l=>l.startsWith('Score Card | max error '));
            assert.equal(metrics.length,1);
            const error=Number(metrics[0].split(' ').at(-1));
            assert(Number.isFinite(error)&&error>=0&&error<=.1,'Caption difference exceeds 0.1 points');
            const ref=readFileSync(join(parent,'reference.json'),'utf8');
            assert.equal(JSON.parse(ref).values.length,80);
            assert.equal(JSON.parse(ref).unity,report.unity);
            const source=readFileSync(join(folder,'Assets','Bridge.js'),'utf8');
            assert(source.includes('const scoreReference='+ref+';'));
            assert(source.includes(readFileSync('Validation/Interop/ScoreCardTrace.js','utf8').trim()));
            Object.assign(proof.comparison,{reference:hash(ref),maxError:error,
                updates:frameSummary(run,{skip:63,count:300})});
        }
    }
    if(cueSheet){
        const {captureCueSheet}=await import('./cue-sheet.mjs');
        captureCueSheet(lines,proof,folder);
    }
    if(spritePress){
        const {captureSpritePress}=await import('./sprite-press.mjs');
        captureSpritePress(label,lines,prints,proof,folder);
    }
    if(['cargo','enamel','customstyles'].includes(label)){
        const {captureStudy}=await import('./study-evidence.mjs');
        captureStudy(lines,proof,folder);
    }
    if(label==='desk-trace'){
        assert.equal(proof.packageId,'dev.polyspecs.desk');
        const palette=readFileSync(join(parent,'reference.json'),'utf8');
        const trace=readFileSync(new URL('../Validation/Interop/FerryDeskTrace.js',import.meta.url),'utf8');
        assert(readFileSync(join(folder,'Assets','Bridge.js'),'utf8').includes('const deskReference='+palette+';\n'+trace),
            'Simulator must compare the same four palettes recorded in the Editor');
        assert.equal(lines.filter(line=>line.endsWith('five edits, day and night, three passes and restart PASS')).length,1);
        assert(!proof.diagnostics.includes('PS195'),'Incomplete stylesheet import');
        const observation=JSON.parse(palette);
        assert.deepEqual(Object.keys(observation),['dark','light','ok','again']);
        for(const state of Object.values(observation)){
            assert.deepEqual(Object.keys(state),['bg','title','plate','reset','caption','size','sheets']);
            for(const key of ['bg','title','plate','reset','caption'])assert.match(state[key],/^[0-9A-F]{8}$/);
            assert.equal(state.size,25,'Inline UXML text size must win over the 21px class');
            assert(state.sheets===0||state.sheets===1);
        }
        assert.deepEqual(observation.dark,observation.again);
        assert.notEqual(observation.dark.bg,observation.light.bg);
        assert.notEqual(observation.light.caption,observation.ok.caption);
        proof.comparison={palettes:observation,trace:hash(trace)};
    }
    if(report.apiUsageId){
        const {snapshot,detail}=readUsage(report,lines);
        assert(detail.totals.reached>0&&detail.totals.entered>0,'No managed API activity');
        proof.usage={...snapshot,...detail.totals};
    }
    // A diagnostic run may retain the evidence of a failure. It must
    // still fail this command and must never be counted as a passing run.
    const exceptions=lines.filter(l=>l.startsWith('ManagedException '));
    const total=lines.filter(l=>/^Callback exceptions [0-9]+$/.test(l));
    if(exceptions.length&&process.argv.includes('--record-errors')){
        assert.equal(total.length,1,'Missing exact callback exception count from observer');
        proof.errors=Number(total[0].split(' ').at(-1));
        assert(Number.isSafeInteger(proof.errors)&&proof.errors>=exceptions.length);
        proof.status='failed';
        proof.exceptionTypes=[...new Set(exceptions.map(l=>l.split(' ')[1])
            .map(t=>/^System\.\w*Exception$/.test(t)?t:'ManagedException'))].sort();
        mkdirSync('Validation/simulator',{recursive:true});
        const target='Validation/simulator/'+label+'.json';
        if(existsSync(target))verifyReceiptTarget(JSON.parse(readFileSync(target,'utf8')),proof);
        writeFileSync(target,JSON.stringify(proof,null,2)+'\n');
        throw Error('Recorded failed comparison with '+proof.errors+' managed exceptions');
    }
    assert(!lines.some(l=>hasRuntimeFailure(l,source?'Pose data':cloth?'Fabric':hingeFrames?'Hinge frames':undefined)),JSON.stringify(diagnostic));
    assert(total.every(l=>l==='Callback exceptions 0'),'Observer reported unhandled exceptions');
    mkdirSync('Validation/simulator',{recursive:true});
    if(trial){
        let payload;
        if(trial.module==='paired-probes'){
            const {comparisons}=await import('./probe-comparisons.mjs');
            const entry=comparisons.open.find(e=>e.id===label);
            try{
                await captureTrial(lines,proof,parent,report);
            }catch(error){
                if(!entry||repeating)throw error;
                // Save only a complete numerical mismatch. Corrupt or
                // partial captures must never replace a useful observation.
                const {inspectDifference}=await import('./check-differences.mjs');
                proof.status='different';
                await inspectDifference(proof,entry);
                const target='Validation/observations/'+label+'.json';
                mkdirSync('Validation/observations',{recursive:true});
                if(existsSync(target))verifyReceiptTarget(JSON.parse(readFileSync(target)),proof);
                writeFileSync(target,JSON.stringify(proof,null,2)+'\n');
                throw error;
            }
            if(entry)throw Error('All measurements match. Review the result and remove the open designation before accepting '+label);
        }else payload=await captureTrial(lines,proof,parent,report);
        if(payload&&!repeating)writeFileSync('Validation/'+label+'.bin.gz',payload);
    }
    if(label==='core2d'){
        const {coreSummary,verifyCore}=await import('./core-measures.mjs');
        proof.comparison=coreSummary(lines,readFileSync(join(folder,'Assets','Bridge.js'),'utf8'));
        verifyCore(proof);
    }
    if(label==='pinball'){
        const {arcSummary,verifyArc}=await import('./work-measures.mjs');
        const {gameFrame}=await import('./game-frame.mjs');
        proof.comparison=arcSummary(lines,readFileSync(join(folder,'Assets','Bridge.js'),'utf8'));
        proof.comparison.image=gameFrame(lines,readFileSync(join(folder,'Assets','Bridge.js'),'utf8'),72);
        verifyArc(proof);
    }
    if(label==='shooter'){
        const {shooterSummary,verifyShooter}=await import('./neon-measures.mjs');
        const {gameFrame}=await import('./game-frame.mjs');
        proof.comparison=shooterSummary(lines,readFileSync(join(folder,'Assets','Bridge.js'),'utf8'));
        proof.comparison.image=gameFrame(lines,readFileSync(join(folder,'Assets','Bridge.js'),'utf8'),96);
        verifyShooter(proof);
    }
    if(label==='workshop2d'){
        const {routeSummary,verifyRoute}=await import('./route-measures.mjs');
        proof.comparison=routeSummary(lines,readFileSync(join(folder,'Assets','Bridge.js'),'utf8'));
        verifyRoute(proof);
    }
    if(label==='sandbox2d'){
        const {sandSummary,verifySand}=await import('./sand-measures.mjs');
        proof.comparison=sandSummary(lines,readFileSync(join(folder,'Assets','Bridge.js'),'utf8'));
        verifySand(proof);
    }
    if(label.startsWith('urp-')&&proof.packageId==='dev.polyspecs.tests.'+label.slice(4)){
        const {captureFilters}=await import('./compare-filters.mjs');
        captureFilters(lines,proof,readFileSync(join(folder,'Assets','Bridge.js'),'utf8'));
    }
    if(label.startsWith('pkg-')&&proof.packageId==='dev.polyspecs.tests.pkg'+label.slice(4)){
        const {capturePackage}=await import('./package-traces.mjs');
        capturePackage(lines,proof,parent,report);
    }
    if(cloth){
        const {captureCloth}=await import('./cloth-traces.mjs');
        captureCloth(proof,lines,parent);
    }
    if(label==='loop'){
        const {captureLoop}=await import('./loop-evidence.mjs');
        captureLoop(proof,lines,parent);
    }
    if(label.startsWith('slope-')&&proof.packageId==='dev.polyspecs.tests.pkgslope'+label.slice(6)){
        const {captureSlope}=await import('./slope-traces.mjs');
        captureSlope(lines,proof,parent);
    }
    if(label.startsWith('muscle-')&&proof.packageId==='dev.polyspecs.tests.pkgmuscle'+label.slice(7)){
        const {captureMuscles}=await import('./muscle-traces.mjs');
        captureMuscles(lines,proof,parent);
    }
    if(label.startsWith('avatar-')&&proof.packageId==='dev.polyspecs.tests.pkgavatar'+label.slice(7)){
        const {captureAvatar}=await import('./avatar-traces.mjs');
        captureAvatar(lines,proof,parent);
    }
    if(source){
        const {captureProject}=await import('./project-traces.mjs');
        captureProject(lines,proof,parent,report);
    }
    if(label==='badge'){
        assert.equal(waitFor,'Badge concluded');
        assert(!result.rotated&&result.untilTextSeen,'Incomplete Simulator run');
        const {captureBadge}=await import('./badge.mjs');
        captureBadge(prints,lines,proof,parent,report);
    }
    if(['selection','choices','keycaps','ui-selection','ui-choices','ui-keycaps'].includes(label)){
        const {captureControls}=await import('./managed-controls.mjs');
        captureControls(lines,proof,parent,report);
    }
    if(['viewstudio','renderrequests','renderstamp','renderlist','vertexroom','lensoptics','colorgamma','colorlinear','colorhdr'].includes(label)){
        const {captureCamera}=await import('./camera-evidence.mjs');
        captureCamera(lines,proof,folder);
    }
    if(['discovery','capacity','packedgrid','mediapages','signals','steps','wake','channels','rayfield','rootstep','gate','handpad','crosswind','vista',
        'scalescreen','scenecopies','arithmetic','libraryapi','highvolume','extent','streamdata','spritegrid','probebox','cubecapture','mirrorview','waterview','residentcopy'].includes(label)){
        const {captureRendering}=await import('./scene-evidence.mjs');
        captureRendering(lines,proof,folder);
    }
    if(ascent){
        const {captureAscent}=await import('./ascent-evidence.mjs');
        captureAscent(lines,proof,folder,report);
    }
    if(regatta){
        const {captureRegatta}=await import('./race-evidence.mjs');
        captureRegatta(lines,proof,folder,report);
    }
    if(label==='texels'){
        const {captureTexture}=await import('./texture-evidence.mjs');
        captureTexture(lines,proof,folder);
    }
    if(label==='framework'){
        const {captureFramework}=await import('./framework-evidence.mjs');
        captureFramework(lines,proof,folder);
    }
    if(label==='metadata'){
        const {captureMetadata}=await import('./metadata-evidence.mjs');
        captureMetadata(lines,proof,folder);
    }
    if(label==='graphicsprofile'){
        const {captureGraphics}=await import('./graphics-evidence.mjs');
        captureGraphics(lines,proof,folder);
    }
    if(label==='replay-surface'){
        const {captureSurface}=await import('./surface-evidence.mjs');
        captureSurface(lines,proof,folder);
    }
    if(label==='transition'){
        const {captureTransition}=await import('./transition-evidence.mjs');
        captureTransition(lines,proof,folder);
    }
    if(label==='coordinate'){
        const {captureCoordinate}=await import('./coordinate-evidence.mjs');
        captureCoordinate(lines,proof,folder);
    }
    if(label==='kernel'){
        const {captureKernel}=await import('./kernel-evidence.mjs');
        captureKernel(lines,proof,folder);
    }
    if(label==='ordering'){
        const {captureOrdering}=await import('./ordering-evidence.mjs');
        captureOrdering(lines,proof,folder);
    }
    if(label==='phases'){
        const {capturePhases}=await import('./phases-evidence.mjs');
        capturePhases(lines,proof,folder);
    }
    if(label==='timers'){
        const {captureTimers}=await import('./timers-evidence.mjs');
        captureTimers(lines,proof,folder);
    }
    if(label==='texelvolumes'){
        const {captureVolume}=await import('./volume-evidence.mjs');
        captureVolume(lines,proof,folder);
    }
    if(label==='interpolation'){
        const {capturePrecision}=await import('./precision-evidence.mjs');
        capturePrecision(lines,proof,folder);
    }
    if(label==='contacts'){
        const {captureContacts}=await import('./contacts-evidence.mjs');
        captureContacts(lines,proof,folder);
    }
    if(label==='physicsworlds'){
        const {captureIslands}=await import('./islands-evidence.mjs');
        captureIslands(lines,proof,folder);
    }
    if(label==='affine'){
        const {captureAffine}=await import('./affine-evidence.mjs');
        captureAffine(lines,proof,folder);
    }
    if(label==='landfall'){
        const {captureLandfall}=await import('./landfall-evidence.mjs');
        captureLandfall(lines,proof,folder);
    }
    if(label==='lookout'){
        const {captureLookout}=await import('./lookout-evidence.mjs');
        captureLookout(lines,proof,folder);
    }
    if(playthrough){
        assert(!result.rotated&&result.untilTextSeen,'Incomplete playthrough');
        const {captureRun}=await import('./playthroughs.mjs');
        captureRun(lines,proof,folder);
    }
    if(cameraTest){
        const {captureCamera}=await import('./rig-evidence.mjs');
        captureCamera(lines,proof,folder);
    }
    if(label==='contact'||label==='digitizer'){
        const {captureContact,captureDigitizer}=await import('./touch-samples.mjs');
        (label==='contact'?captureContact:captureDigitizer)(lines,proof,folder);
    }
    if(label==='reel'){
        const {captureReel}=await import('./reel-evidence.mjs');
        captureReel(lines,proof,folder);
    }
    if(label==='projector'){
        const {captureProjector}=await import('./projector-evidence.mjs');
        captureProjector(lines,proof,folder);
    }
    if(label==='playback'||label==='recorder'){
        const {captureInput}=await import('./input-recording-evidence.mjs');
        captureInput(lines,proof,folder);
    }
    if(label==='lifeline'){
        const {captureLifeline}=await import('./lifeline-evidence.mjs');
        captureLifeline(lines,proof,folder);
    }
    if(label==='stockroom'){
        const {captureStockroom}=await import('./stockroom-evidence.mjs');
        captureStockroom(lines,proof,folder);
    }
    if(label==='shelf'){
        const {captureShelf}=await import('./shelf-evidence.mjs');
        captureShelf(lines,proof,folder);
    }
    if(label==='protocol'){
        const {captureProtocol}=await import('./protocol-evidence.mjs');
        captureProtocol(lines,proof,folder);
    }
    if(label==='pointerowners'){
        const {capturePointerOwners}=await import('./pointer-owners.mjs');
        capturePointerOwners(lines,proof,folder);
    }
    if(label==='lettercase'){
        const {captureLetterCase}=await import('./letter-case.mjs');
        captureLetterCase(lines,proof,folder);
    }
    if(poseChain){
        const {capturePoseChain}=await import('./pose-chain.mjs');
        capturePoseChain(lines,proof,folder);
    }
    if(label==='shortcut'){
        const {captureShortcut}=await import('./shortcut.mjs');
        captureShortcut(lines,proof,folder);
    }
    if(label==='interactionqueue'){
        const {captureInteractionQueue}=await import('./interaction-queue.mjs');
        captureInteractionQueue(lines,proof,folder);
    }
    if(label==='compositebindings'){
        const {captureCompositeBindings}=await import('./composite-bindings.mjs');
        captureCompositeBindings(lines,proof,folder);
    }
    if(label==='controlpaths'){
        const {captureControlPaths}=await import('./control-paths.mjs');
        captureControlPaths(lines,proof,folder);
    }
    if(label==='rayvalues'){
        const {captureRayValues}=await import('./ray-values.mjs');
        captureRayValues(lines,proof,folder);
    }
    if(label==='raysurfaces'){
        const {captureRays}=await import('./rays-evidence.mjs');
        captureRays(lines,proof,folder);
    }
    if(label==='swing'){
        const {captureSwing}=await import('./swing-evidence.mjs');
        captureSwing(lines,proof,folder);
    }
    if(label==='sweep'){
        const {captureSweep}=await import('./sweep-evidence.mjs');
        captureSweep(lines,proof,folder);
    }
    if(label==='scale'){
        const {captureScale}=await import('./scale-evidence.mjs');
        captureScale(lines,proof,folder);
    }
    if(label==='copies'){
        const {captureCopies}=await import('./copies-evidence.mjs');
        captureCopies(lines,proof,folder);
    }
    if(label==='imports'){
        const {captureImport}=await import('./import-evidence.mjs');
        captureImport(lines,proof,folder);
    }
    if(label==='ranges'){
        const {captureRange}=await import('./range-evidence.mjs');
        captureRange(lines,proof,folder);
    }
    if(label==='memoryviews'){
        const {captureViews}=await import('./views-evidence.mjs');
        captureViews(lines,proof,folder);
    }
    if(label==='digest'){
        const {captureDigest}=await import('./digest-evidence.mjs');
        captureDigest(lines,proof,folder);
    }
    if(label==='binaryio'){
        const {captureBinaryIO}=await import('./binaryio-evidence.mjs');
        captureBinaryIO(lines,proof,folder);
    }
    if(label==='fileio'){
        const {captureFileIO}=await import('./fileio-evidence.mjs');
        captureFileIO(lines,proof,folder);
    }
    if(label==='chario'){
        const {captureCharIO}=await import('./chario-evidence.mjs');
        captureCharIO(lines,proof,folder);
    }
    if(label==='linq'){
        const {captureLinq}=await import('./linq-evidence.mjs');
        captureLinq(lines,proof,folder);
    }
    if(label==='replay-ownership'){
        const {captureOwnership}=await import('./ownership-evidence.mjs');
        captureOwnership(lines,proof,folder);
    }
    if(label==='hashing'){
        const {captureHashing}=await import('./hashing-evidence.mjs');
        captureHashing(lines,proof,folder);
    }
    if(label==='depot'||label==='transit'||label==='gantry'||label==='yard'||label==='pulley'||label==='crane'){
        const evidence=await import('./archive-evidence.mjs');
        evidence[label].capture(lines,proof,folder);
    }
    if(label==='bundle'){
        const {captureBundle}=await import('./bundle-evidence.mjs');
        captureBundle(lines,proof,folder);
    }
    if(label==='downloads'){
        const {captureDownloads}=await import('./downloads-evidence.mjs');
        captureDownloads(lines,proof,folder);
    }
    if(label==='replay-freight'){
        const {captureFreight}=await import('./freight-evidence.mjs');
        captureFreight(lines,proof,folder);
    }
    if(label==='folders'){
        const {captureFolders}=await import('./folders-evidence.mjs');
        captureFolders(lines,proof,folder);
    }
    if(label==='tuples'){
        const {captureTuples}=await import('./tuples-evidence.mjs');
        captureTuples(lines,proof,folder);
    }
    if(label==='versions'){
        const {captureVersions}=await import('./versions-evidence.mjs');
        captureVersions(lines,proof,folder);
    }
    if(label==='headers'){
        const {captureHeaders}=await import('./headers-evidence.mjs');
        captureHeaders(lines,proof,folder);
    }
    if(label==='stepper'){
        const {captureStepper}=await import('./stepper-evidence.mjs');
        captureStepper(lines,proof,folder);
    }
    if(label==='mass'){
        const {captureMass}=await import('./mass-evidence.mjs');
        captureMass(lines,proof,folder);
    }
    if(label==='readback'){
        const {captureReadback}=await import('./readback-evidence.mjs');
        captureReadback(lines,proof,folder);
    }
    if(label==='uploads'){
        const {captureUploads}=await import('./uploads-evidence.mjs');
        captureUploads(lines,proof,folder);
    }
    if(label==='cooperation'){
        const {captureCooperation}=await import('./cooperation-evidence.mjs');
        captureCooperation(lines,proof,folder);
    }
    if(label==='guideexamples'){
        const {captureGuide}=await import('./guide-examples.mjs');
        captureGuide(lines,proof,folder);
    }
    if(label==='exception'){
        const {captureException}=await import('./exception-evidence.mjs');
        captureException(lines,proof,folder);
    }
    if(label==='replay-forms'){
        const {captureForms}=await import('./forms-evidence.mjs');
        captureForms(lines,proof,folder);
    }
    if(label==='layoutgroups'){
        const {captureLayout}=await import('./layout-evidence.mjs');
        captureLayout(lines,proof,folder);
    }
    if(label==='masks'){
        const {captureMask}=await import('./mask-evidence.mjs');
        captureMask(lines,proof,folder);
    }
    if(label==='worldtext'){
        const {captureWorldText}=await import('./world-text.mjs');
        captureWorldText(lines,proof,folder);
    }
    if(label==='sheets'&&proof.packageId==='dev.polyspecs.tests.sheets'){
        const {captureSheets}=await import('./compare-sheets.mjs');
        captureSheets(lines,proof);
    }
    if(groupGame){
        assert(!result.rotated&&result.untilTextSeen,'Incomplete Simulator run');
        const {captureSequence}=await import('./sequence-evidence.mjs');
        captureSequence(lines,proof,folder);
    }
    if(recordedExample){
        const {captureExample}=await import('./example-measures.mjs');
        captureExample(lines,proof,folder);
    }else if(pairedSamples){
        assert(!result.rotated&&result.untilTextSeen,'Incomplete Simulator run');
        if(label==='carousel'){
            const {captureCarousel}=await import('./carousel-measures.mjs');
            captureCarousel(lines,proof,folder);
        }else if(matchedGame){
            const {captureMatch}=await import('./match-measures.mjs');
            captureMatch(lines,proof,folder);
        }else if(label==='trackednodes'){
            const {captureTrackedNodes}=await import('./node-measures.mjs');
            captureTrackedNodes(lines,proof,folder);
        }else if(label==='accessor'){
            const {captureAccessor}=await import('./accessor-measures.mjs');
            captureAccessor(lines,proof,folder);
        }else if(label==='stream'||/^seek[1-4]$/.test(label)){
            const {captureJobs}=await import('./jobs-measures.mjs');
            captureJobs(lines,proof,folder);
        }else if(label.startsWith('station')){
            const {captureStation}=await import('./station-measures.mjs');
            captureStation(lines,proof,folder);
        }else if(label==='warriors'){
            const {captureWarriors}=await import('./warrior-measures.mjs');
            const clock=repeat?JSON.parse(readFileSync('Validation/simulator/warriors.json','utf8')).comparison:null;
            captureWarriors(lines,proof,folder,clock);
        }else{
            const {captureSamples}=await import('./player-measures.mjs');
            captureSamples(lines,proof,folder);
        }
    }
    if(viewSeries){
        const {captureViews}=await import('./view-measures.mjs');
        captureViews(lines,proof,folder);
    }
    if(physicsBodies){
        const {captureBodies}=await import('./body-measures.mjs');
        captureBodies(lines,proof,folder);
    }
    // Retain the older server fixture and its byte-identical cache evidence.
    const receipt=label==='bundle'&&proof.unity.startsWith('6000.7.')?'bundle67':label;
    if(repeat){
        repeat.verifyRepeatLimit(folder,label);
        repeat.saveRepeat(receipt,proof);
    }else{
        const target='Validation/simulator/'+receipt+'.json';
        if(existsSync(target))verifyReceiptTarget(JSON.parse(readFileSync(target,'utf8')),proof);
        writeFileSync(target,JSON.stringify(proof,null,2)+'\n');
    }
    console.log(JSON.stringify(proof,null,2));
    if(warnings.length)console.warn(warnings.slice(0,5));
}finally{logs({mode:'close'})}
