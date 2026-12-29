import {enginePage} from './engine.mjs';
import {bindingPages,bindingPath} from './bindings.mjs';
import {apiGroups,apiPath,catalog,diagnosticIds} from './reference.mjs';
import {verifyAssigned} from '../tools/assigned-lights.mjs';
import {samples,tabletop} from './content.mjs';
import {fixes} from './diagnostics.mjs';
import {esc,icon,figure,samplePath,sampleTile,resultsFilter,pill} from './design.mjs';
import {copyText,table,code,format,bytes} from './render.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const data=name=>JSON.parse(readFileSync('Validation/'+name+'.json','utf8'));
const networkChecks=Object.values(data('http-evidence').runs).reduce((total,r)=>total+r.checks,0);
const projects=data('projects.lock'),survey=data('survey'),scenes=data('scenes'),reports=data('arcade');
export const poseExample=`using PolySpecs;
using UnityEngine;

public class TipMarker : MonoBehaviour
{
    public Transform marker;

    void Update()
    {
        bool visible = SpecsHands.TryGetPose(
            SpatialSource.Right,
            HandJoint.IndexTip, out Pose tip);

        marker.gameObject.SetActive(visible);
        if (visible) marker.position = tip.position;
    }
}`;
const examples={
    SpecsHands:poseExample,
    BeaconAtlas:`// Use the same route as a tap on the Fern row.
if (!atlas.complete && atlas.linked == 0)
{
    atlas.Choose(2);
    atlas.Transmit();
}`,
    LensBridge:`// In Update, send only when the score changes.
LensBridge.Send("game.score", score.ToString());
string state = LensBridge.Read("panel.state", "closed");`,
    SpecsSurface:`if (SpecsSurface.Available)
{
    marker.position = SpecsSurface.Point;
}`,
    SpecsInput:`if (SpecsInput.Down)
{
    StartRound();
}`,
    PlayToLens:`// Editor code, with the PolySpecs.Editor assembly.
PlayToLens.Start();
var report = PlayToLens.BuildHost("Builds/PrivateHost");
// Play here. When finished, invalidate local credentials.
PlayToLens.RotateKeys();`,
    SpecsPointerVisual:`// Assign a SpecsPointerVisual from the rig.
pointer.showFingertips = true;
pointer.showRing = true;
pointer.showBeam = true;
pointer.idleDepth = 2.15f;`,
    SpecsHandVisual:`// Separate estimated joints from measured markers.
skeleton.showBones = true;
skeleton.showJoints = true;
skeleton.showEstimates = false;`,
    SpecsInteractor:`if (interactor.TryGetAimPoint(out Vector3 point))
{
    cursor.position = point;
}`,
    SpatialInput:`var right = SpatialInput.Get(SpatialSource.Right);
if (right.Tracked && !right.Canceled)
{
    cursor.position = right.Point;
}`
};
const cross=[
    [['FerryDesk'],'/forms/','Play the ticket desk and build a form'],
    [['SkyDial','Dial','Flight'],'/toolkit/','Build a UI Toolkit instrument'],
    [['PolyScreen','Glasswing'],'/touch/','Drive a game with two contacts'],
    [['PlayToLens','PlayInput','LiveTransport'],'/play/','Pair a development Lens'],
    [['BuildReport','BuildMode','BuildOptions','Issue','LensBuild','PolyIgnore','PolySpecsWindow'],'/build/','Build and verify a Lens'],
    [['SpecsCanvas','SpecsUIFeedback','SpecsPokeDriver'],'/ui/','Set up poke and Unity UI'],
    [['LensBridge','SpecsSurface'],'/interop/','Connect a Lens extension'],
    [['PolyVolume','SpecsInput'],'/author/','Build a spatial scene']
];
const usage=n=>cross.find(([names])=>names.includes(n))?.slice(1)||['/hands/','Set up hands and interaction'];
const heading=(title,summary)=>`<h1>${esc(title)}</h1><p>${esc(summary)}</p>`;
const members=catalog.types.reduce((sum,t)=>sum+t.members.length,0);
const inlineList=list=>`<div class="related">${list.map(([path,label])=>`<a href="${path}">${esc(label)}</a>`).join('')}</div>`;
const typeLabel=t=>t.example?'Sample':t.editor?'Editor':t.assembly.includes('.XR')?'XR':'Runtime';

export function catalogPages(page,index,kit,numbers){
    assert.equal(apiGroups.flatMap(([,list])=>list).length,catalog.types.length);
    assert.deepEqual(Object.keys(fixes).sort(),diagnosticIds);
    const apiTitle='C# API reference';
    const apiSummary=`Explore ${catalog.types.length} public types and ${members} declared members in the bridge, XR tools and sample assemblies. Signatures come from the compiled Unity packages.`;
    page('/api/',apiTitle,apiSummary,'Overview',heading(apiTitle,apiSummary)+
        `<p>For calls into Unity and XRI, see the <a href="/bindings/">standalone binding list</a>. Editor helpers run on the authoring machine.</p>`+
        resultsFilter('Find a type or member', ['Runtime','XR','Editor','Sample'])+
        apiGroups.map(([family,types])=>`<section data-group><h2>${family}</h2><div class="directory">${types.map(t=>
            `<a href="${apiPath(t.name)}" data-kind="${typeLabel(t)}" data-item="${esc([t.name,t.ns,t.assembly,t.description,...t.members.map(m=>m.name)].join(' '))}">
            <span><code>${t.name}</code><small>${t.family}</small></span><p>${esc(t.description)}</p></a>`).join('')}</div></section>`).join(''));
    for(const [family,types] of apiGroups)for(const t of types){
        const link=apiPath(t.name),base=[t.baseType,...t.interfaces].filter(Boolean);
        const example=examples[t.name],members=t.members.slice();
        if(t.family==='enum')members.sort((a,b)=>Number(a.signature.split('=')[1])-Number(b.signature.split('=')[1]));
        const details=[['Namespace',t.ns],['Assembly',t.assembly],['Declaration',t.family+(base.length?' · '+base.join(', '):'')]];
        if(t.declaringType)details.splice(1,0,['Declaring type',t.declaringType]);
        let body=heading(t.declaringType?t.declaringType+'.'+t.name:t.name,t.description)+`<dl class="attributes">${details.map(([k,v])=>`<div><dt>${k}</dt><dd><code>${esc(v)}</code></dd></div>`).join('')}<div><dt>Source</dt><dd><a class="type-source" href="${esc(t.github)}">${esc(t.github.split('/').at(-1).split('#')[0])} ↗</a></dd></div></dl>`;
        if(t.declaringType)body+='<p>Nested inside <a href="'+apiPath(t.declaringType)+'">'+esc(t.declaringType)+'</a>.</p>';
        if(t.name==='SpatialInput')body+='<p><a href="/touch/#identify-the-sending-hand">Resolve a contact to a hand</a> or see the <a href="/projects/#pico-spatial-ui">two-hand PICO Spatial UI test</a>.</p>';
        if(t.name==='BuildOptions')body+='<p>Review <a href="/local-assets/#choose-what-ships">which assets ship</a>, <a href="/requests/">web permissions</a> and the <a href="/build/">signed package budget</a>.</p>';
        if(t.name==='AudioEncoding')body+='<p><a href="/audio/#fit-a-soundtrack">Compare encoding options</a> and inspect <a href="/api/buildreport/#sizeChecks">signed sizes</a>.</p>';
        if(t.name==='Lightwell')body+='<p><a href="/api/arcadebuilder/#Well">Build the scene</a> or <a href="/lightwell/">play the circuit puzzle</a>.</p>';
        if(t.name==='EchoKeys')body+='<p><a href="/api/arcadebuilder/#Echo">Create the keyboard</a> or <a href="/audio/#play-echo-keys">hear how the notes are made</a>.</p>';
        if(t.name==='WindChimes')body+='<p><a href="/api/arcadebuilder/#Chimes">Generate a fresh board</a> or read how to <a href="/cloth/">configure the cloth mesh</a>.</p>';
        if(t.name.startsWith('Stride'))body+='<p><a href="/humanoid/#race-the-walkers">Play Stride Sync</a> or <a href="/humanoid/#bring-your-own-character">set up a Humanoid Avatar</a>. Generate the scene with <a href="/api/arcadebuilder/#FinishLine">ArcadeBuilder.FinishLine</a>.</p>';
        if(t.name==='FerryDesk')body+='<p>Use <a href="/api/arcadebuilder/#TicketOffice">ArcadeBuilder.TicketOffice</a> to create the sample in the Editor. <a href="/forms/">Try the ticket desk</a>.</p>';
        if(t.name==='SkyDial')body+='<p>The nested types <a href="/api/dial/">Dial</a> and <a href="/api/flight/">Flight</a> handle interaction and state. <a href="/toolkit/">Try the live sample</a>.</p>';
        if(t.editor)body+='<p class="note">Use this type in Editor code. Keep it out of runtime scripts compiled into a standalone Lens.</p>';
        if(example)body+='<h2>Example</h2>'+code(example);
        const kinds=new Map();
        for(const m of members){
            const key=({Property:'Properties',Constant:'Constants',Method:'Methods',Value:'Values',Field:'Fields',Event:'Events',Constructor:'Constructors'})[m.kind]||m.kind;
            if(!kinds.has(key))kinds.set(key,[]);
            kinds.get(key).push(m);
        }
        if(!members.length)body+='<p>This component has no additional public members. Configure it on its GameObject in the Inspector.</p>';
        if(t.keys.length)body+=`<p>“Bound” marks an entry by name in the <a href="${bindingPath(t.ns+'.'+t.name)}">standalone call list</a>. Check overloads with Analyze. Serialized fields and translated script methods can also work without a named binding.</p>`;
        if(members.length>=10)body+=resultsFilter('Filter '+t.name+' members');
        for(const [name,list] of kinds){
            body+=`<section data-group><h2>${esc(name)}</h2>${list.map(m=>{
                index(t.name+'.'+m.name,t.name+' · '+m.kind,link+'#'+m.id,m.signature+' '+m.note);
                const ref=m.mapped.length?'<span class="badge">Bound</span>':'';
                return `<div class="member" id="${esc(m.id)}" data-item="${esc(m.signature+' '+m.note)}">
                <div class="member-name"><a href="#${esc(m.id)}">${esc(m.name)}</a>${ref}${copyText(m.name,m.signature,'Copy signature')}</div>
                <code class="signature">${esc(m.signature)}</code>${m.note?`<p>${esc(m.note)}</p>`:''}</div>`;
            }).join('')}</section>`;
        }
        const refs=samples.filter(s=>s.type===t.name||s.api.includes(t.name)).map(s=>[samplePath(s),s.name]);
        if(!t.example)refs.unshift(usage(t.name));
        if(!refs.length)refs.push(['/samples/','Sample projects']);
        body+='<h2>See also</h2>'+inlineList(refs);
        page(link,t.name,t.description,family,body);
    }
    bindingPages(page,index);
    enginePage(page,index,kit,numbers);
    const diags='Build diagnostics';
    const diagIntro='Select a code in Unity’s Diagnostics tab to find the affected object. The build report includes the severity and the exact context. Start with the first error, then run Analyze again.';
    page('/diagnostics/',diags,diagIntro,'Shipping',heading(diags,diagIntro)+resultsFilter('Search a code or remedy')+
        ['Scene setup','Assets and rendering','Scripts and bindings','Build and transport','XR, input and UI','Localization'].map((name,i)=>{
            const codes=diagnosticIds.filter(code=>Number(code[2])===i);
            return `<section data-group><h2>${name}</h2>${codes.map(k=>{
                index(k,'Diagnostic · '+name,'/diagnostics/#'+k,fixes[k]);
                return `<div class="diagnostic" id="${k}" data-item="${esc(k+' '+fixes[k])}"><a href="#${k}"><code>${k}</code></a><p>${esc(fixes[k])}</p></div>`;
            }).join('')}</section>`;
        }).join(''));
    const sl='Sample projects',intro='Download '+samples.length+' editable games and interaction tests in one Unity project. Tide Bell is a separate import for projects using AR Foundation.';
    const games=[...samples.slice(0,2),tabletop,...samples.slice(2)];
    page('/samples/',sl,intro,'Catalog',heading(sl,intro)+`<div class="actions">${pill('/downloads/'+kit.starter.file,'Download project · '+bytes(kit.starter.bytes),'primary')}<a href="/arcade/">Open the starter</a><a href="/install/">Install packages</a></div>`+
        resultsFilter('Search by game, component or interaction',[...new Set(games.map(s=>s.area))])+
        `<div class="sample-grid">${games.map(sampleTile).join('')}</div>`,true);
    for(const s of samples){
        const report=reports.find(r=>r.slug===s.slug);
        assert.ok(report?.signatureVerified,s.name);
        const body=heading(s.name,s.intro)+
            `<div class="actions">${pill('/arcade/','Get the project','primary')}<a href="${apiPath(s.type)}">${s.type} API</a><a href="https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/${s.type}.cs">C# source ↗</a></div>`+
            figure(s.lens,s.slug==='wind-chimes'?'Lens Studio Preview shows the layout. Use Simulator to run the native cloth solver.':s.slug==='ferry-desk'?'Ferry Desk at the start of a shift. Captured from the game camera in Lens Studio Simulator.':s.slug==='sky-dial'?'Sky Dial in Lens Studio Simulator, captured from the offscreen game camera.':s.slug==='glasswing'?'Glasswing in Lens Studio Simulator. The capture comes directly from the game screen.':['port-shift','dusk-rally'].includes(s.slug)?s.name+' in Lens Studio Simulator. The test camera isolates the game layer.':s.name+' in Lens Studio Preview.')+
            `<h2>Open in Unity</h2><p>In the starter, open <strong>Assets / PolySpecs Arcade / ${s.name} / ${s.name}.unity</strong>. To create a copy in an existing project, save your active scene and choose <strong>Tools / PolySpecs / Samples / ${s.name}</strong> after <a href="/install/">installing the packages</a>.</p>`+
            figure(s.unity,s.slug==='prism-relay'?'Export controls in Unity’s Build and Preview window.':s.name+' in Unity.')+
            `<h2>Try the interaction</h2><ol>${s.steps.map(step=>`<li>${esc(step)}</li>`).join('')}</ol>`+
            (s.slug==='lightwell'?'<p><a href="/lightwell/#play-lightwell">Play the circuit puzzle here</a> or inspect the <a href="/reports/kit-well.json">Simulator replay</a> of all three boards, including a canceled hover, a reset and an undo.</p>':'')+
            (s.slug==='echo-keys'?'<p><a href="/audio/#play-echo-keys">Explore the synthesizer</a> or inspect the <a href="/reports/kit-echo.json">starter replay</a> with a missed note, a win and a poke reset.</p>':'')+
            (s.slug==='wind-chimes'?'<p><a href="/cloth/#compare-the-meshes">Inspect a recorded sheet</a> or check the <a href="/reports/kit-chimes.json">Simulator run from the installed package</a>.</p>':'')+
            (s.slug==='stride-sync'?'<p><a href="/humanoid/#race-the-walkers">Race the walkers in your browser</a> or compare the <a href="/reports/stride.json">two sets of motion measurements</a> with the <a href="/reports/kit-stride.json">installed sample</a>.</p>':'')+
            (s.slug==='breakwater'?'<p><a href="/terrain/#play-breakwater">Open the harbor in your browser</a>. Compare <a href="/reports/kit-breakwater.json">the simulator test</a> with the <a href="/controls/#keep-focus-after-release">XRI focus callbacks</a>.</p>':'')+
            (s.slug==='updraft'?'<p><a href="/controls/#fly-updraft">Fly the balloon in this browser</a> and watch each interactor. The <a href="/reports/kit-updraft.json">Simulator run</a> checks loss of tracking, simultaneous controls and the full route.</p>':'')+
            (s.slug==='field-notes'?'<p><a href="/cameras/#play-field-notes">Try the viewfinder</a> and inspect the live texture. The <a href="/reports/kit-photo.json">Simulator test</a> checks the three stills, hover, press, zoom and reset.</p>':'')+
            (s.slug==='glowbrook'?'<p><a href="/navigation/#play-glowbrook">Play the exported game</a> and turn on the walkable surface overlay. The <a href="/reports/kit-brook.json">Simulator run</a> tests a blocked path and a complete round using ray and poke input.</p>':'')+
            (s.slug==='pocket-rail'?'<p><a href="/playables/#drive-pocket-rail">Drive the exported train</a> and inspect both blend weights. The <a href="/reports/rail-play.json">Simulator replay</a> uses a pinch, a direct poke and a final reset.</p>':'')+
            (s.slug==='ferry-desk'?'<p><a href="/forms/#play-ferry-desk">Play in your browser</a>, inspect the <a href="/forms/#reuse-rows">list bindings</a> or read the <a href="/reports/desk-trace.json">Simulator result</a>.</p>':'')+
            (s.slug==='sky-dial'?'<p><a href="/toolkit/#play-sky-dial">Play the exported scene</a> in this browser or review the <a href="/reports/sky-trace.json">two-pointer Simulator replay</a>.</p>':'')+
            (s.slug==='glasswing'?'<p><a href="/touch/#replay-a-touch">Step through a touch capture</a> to see when an ID becomes available. The <a href="/reports/glasswing-trace.json">Simulator test</a> uses rays, direct contact, tracking loss and restart.</p>':'')+
            (s.slug==='port-shift'?'<p><a href="/physics/#replay-a-drop">Replay 240 drops</a> to inspect the release time and compare each impact with Unity.</p>':'')+
            (s.slug==='dusk-rally'?'<p><a href="/physics/#test-the-braking-window">Try the braking replay</a> to see which inputs park successfully. The <a href="/reports/rally-trace.json">Simulator trace</a> deliberately misses the first stop and reverses to complete the course.</p>':'')+
            (s.extra?figure(s.extra,s.caption):'')+
            `<h2>How it works</h2><p>${esc(s.code)}</p><p>${esc(s.experiment)}</p>`+
            `<details class="game-source"><summary>Read the C# script</summary><div id="game-script">`+
            code(readFileSync('Playground/Packages/com.polyspecs.samples/Runtime/'+s.type+'.cs','utf8').trimEnd(),'csharp',s.type+'.cs')+'</div></details>'+
            `<h2>Build evidence</h2><p>The recorded standalone package passed the signature and size checks. Its <a href="/reports/arcade/${s.slug}.json">Simulator log</a> covers the first 60 frames. Actual size varies with settings and the Lens Studio version.</p>`+
            table(['SPK size','Objects','Triangles','Methods'],[[bytes(report.packageBytes),report.objects,format(report.triangles),report.methods]])+
            `<p>${['orbit-foundry','lantern-trail'].includes(s.slug)?'This game has run on physical glasses. See the <a href="/validation/device/">device observations</a>.':'Device playthroughs are still to be verified for this sample.'} <a href="/validation/">Review the results</a>.</p>`+
            '<h2>Related APIs</h2>'+inlineList(s.api.map(k=>[apiPath(k),k]).concat([[s.related,'Read the guide']]));
        page(samplePath(s),s.name,s.summary,s.focus,body);
    }
}
function trialResults(){
    verifyAssigned();
    const rows=[
        ['XR Hands · HandVisualizer','xr-visualizer','Tracked mesh launch'],
        ['XR Hands · Gestures','xr-gestures','Full scene startup'],
        ['XRI · Starter Assets','xr-start','Grab and release','xr-start-input'],
        ['XRI · Hands Interaction','xr-hands','Video scrub','xr-hands-input'],
        ['XRI · Spatial Keyboard','xr-keys','Eleven pokes','xr-keys-input'],
        ['XRI · World Space UI','xr-ui','Two UI systems','xr-ui-input'],
        ['Gem Hunter Match','gem-scenes','Level and swipe','gem-swipe','board'],
        ['Happy Harvest','harvest-scenes','Farm and harvest','harvest-walk','farm']
    ];
    return table(['Original project','Signed size','Methods','Simulator coverage'],rows.map(([title,key,label,play,offline])=>{
        const item=data('simulator/'+key);
        assert.equal(item.errors,0);
        assert.ok(item.signatureVerified&&item.packageBytes<=25000000&&item.checkpoints.some(line=>line.includes('60 frames')),key);
        let detail='';
        if(play){
            const trace=data('simulator/'+play);
            assert.ok(trace.signatureVerified&&trace.packageBytes<=25000000&&trace.checkpoints.some(last=>last.endsWith(' PASS')),play);
            if(trace.status==='failed'){
                assert(trace.errors>0&&trace.exceptionTypes.length&&offline&&data(offline).errors>0);
                detail=' · Failed with '+format(trace.errors)+' exceptions';
            }else assert.equal(trace.errors,0,play);
        }
        if(offline){
            const report=data(offline);
            assert.equal(report.sha256,item.packageSha256);
            assert.equal(report.methods,item.methods);
            assert.equal(report.packageBytes,item.packageBytes);
        }
        return ['<a href="/reports/'+key+'.json">'+esc(title)+'</a>',bytes(item.packageBytes),item.methods,
            play?'<a href="/reports/'+play+'.json">'+esc(label)+'</a>'+detail:esc(label)];
    }));
}
export function validation(){
    const audits=data('sample-audits'),mode=data('play-mode'),stats=data('matrix').totals,raw=data('raw').totals,examples=data('behaviours').summary;
    const edit=data('edit-mode'),board=data('board'),farm=data('farm');
    const results=[
        ['Setup and Unity tests',[
            ['SDK installation','3 local packages','A separate Unity project built 14 samples from the downloadable packages. The <a href="/reports/kit-install.json">Orbit Foundry</a> and <a href="/reports/kit-desk.json">Ferry Desk</a> results include signatures and simulator checks.'],
            ['Starter project',samples.length+' scenes','The <a href="/reports/starter.json">clean import</a> found no missing scripts or broken component references. Six scenes load one XRI settings asset by type (PS325). Review the layout in Ferry Desk (PS146) and the host keyboard in Beacon Atlas (PS334). Check glossy reflections in the lit scenes (PS452) and the PC renderer’s ambient occlusion approximation (PS329).'],
            ['Unity Edit Mode',edit.checks.filter(t=>t.result==='Passed').length+' of '+edit.checks.length+' passed','Build budget, camera options, effect capture, graph compilation and event diagnostics. <a href="/reports/edit-mode.json">Test names</a>'],
            ['Unity Play Mode',mode.checks.filter(t=>t.result==='Passed').length+' of '+mode.checks.length+' passed','Scripted tests with the installed XRI, XR Hands and uGUI packages.'],
            ['API usage','41 pinned sources','The <a href="/usage/">usage explorer</a> reports resolved names in 4,222 scripts and counts files with unresolved code separately.']
        ]],
        ['Hands and XRI',[
            ['Hand Lab','2,236 positions','A Lens Studio replay checked all 26 joints, independent tracking loss and mesh visibility on return.'],
            ['Unity hand rigs','64,640 vertex comparisons','Forty synthetic poses from the XR Hands sample. Estimating rotations from 21 positions gave 1.25 mm RMS error against Unity BakeMesh. This excludes sensor error.'],
            ['Hand shapes','6,400 comparisons','No decision differences in 256 synthetic hand frames with the tested calibration.'],
            ['<a href="/controls/#keep-focus-after-release">XRI focus</a>','25 transitions','<a href="/reports/xri-focus.json">700 comparisons</a> · <a href="/reports/focus.json">Simulator</a>'],
            ['<a href="/controls/">Custom XRI controls</a>','6 controls and 3 socket types','<a href="/reports/xri-controls.json">2,714 control values</a> and <a href="/reports/xri-sockets.json">260 socket values</a> checked against Unity.'],
            ['XRI vignette','72 frames','<a href="/reports/comfort.json">Controller values and native mesh readback</a> during a pause, two overlapping requests and a reversal.'],
            ['<a href="/samples/updraft/">Updraft</a>','3 deliveries and two hands','<a href="/reports/kit-updraft.json">Hover, cancellation, simultaneous controls, ray and direct poke</a>'],
            ['Synthetic motion','64 alternating poses','Lens Studio rendered fingertip and beam positions before a server response. Separate camera-space tests exercised 32 frames.'],
            ['Physical standalone','Orbit Foundry and Lantern Trail','A wearer checked hand alignment and interaction. <a href="/validation/device/">Device results</a>']
        ]],
        ['Play to Lens',[
            ['Physical live session','Orbit Foundry, 3/3 in three grabs','The wearer reported responsive pointers and planet motion. Latency was not measured.'],
            ['Live edits','27 native acknowledgements','Unity Play Mode over loopback. Initial state, 16 value and geometry changes, three asset snapshots, seven input steps and <a href="/reports/live-material.json">no unnecessary restarts</a>.'],
            ['Live Glasswing','5/5 and restart','<a href="/reports/live-wing.json">28 native replies</a> over loopback. A 16:10 Unity camera, two rays, two direct tips, interrupted contact and native readback of the two light positions. No extra snapshot during the round.'],
            ['Beacon Atlas','Three stations and Replay','Typed codes in the Lens Studio keyboard simulation with two previews connected to Unity. A separate standalone run verified one typed station.']
        ]],
        ['Input, UI and text',[
            ['<a href="/multiplayer/#compare-camera-views">Cinemachine</a>','20 scenes','<a href="/reports/windows.json">256 viewport samples</a> and <a href="/reports/sky.json">250 sky samples</a>'],
            ['<a href="/multiplayer/#set-up-a-vehicle">WheelCollider</a>','97 checks','<a href="/reports/axle.json">882 readings</a> and <a href="/reports/drive.json">two independent cars</a>'],
            ['<a href="/multiplayer/#join-a-local-game">PlayerInputManager</a>','84 checks','<a href="/reports/crew.json">106 readings</a> with three logical players'],
            ['<a href="/touch/#run-the-unity-touch-samples">Unity Touch Samples</a>','31 checks','<a href="/reports/contact.json">39 readings</a>'],
            ['<a href="/input-recording/#record-a-touchscreen-or-pen">Pen and touch packets</a>','162 checks','<a href="/reports/digitizer.json">347 readings</a>'],

            ['<a href="/video/">Video clips and sound</a>','54 checks','<a href="/reports/reel.json">120 readings</a>'],
            ['<a href="/video/#change-the-source">Video URLs and files</a>','28 checks','<a href="/reports/projector.json">59 readings</a>'],
            ['<a href="/input-recording/">Input Recorder</a>','14 input updates','<a href="/reports/recorder.json">112 readings</a>'],
            ['<a href="/input-recording/#record-a-hand">Input events and XR poses</a>','119 checks','<a href="/reports/playback.json">130 readings</a>'],
            ['<a href="/input-menus/">Input System menus</a>','25 checkpoints and 70 values','<a href="/reports/remapping.json">Unity’s Rebinding UI scene</a> follows new controls into play. Check <a href="/reports/parameters.json">processor settings and binding groups</a>.'],
            ['<a href="/composition/">Keyboard and composition</a>','21 edits and 126 controls','<a href="/reports/composition.json">Three fields in Unity’s IME Input scene</a> matched the <a href="/reports/composition-reference.json">Unity reference</a>. Check <a href="/reports/keylayout.json">logical key labels and paths</a> separately from physical keyboard behavior.'],
            ['<a href="/composition/#choose-a-validator">Validation and focus</a>','Three TMP validators','Compare a <a href="/reports/badge.json">validator asset, pattern and delegate</a> in the Simulator. <a href="/reports/live-entry.json">Paired edits</a> used simulated keyboard callbacks with Unity Play Mode on loopback.'],
            ['<a href="/input/#follow-a-drag-through-ugui">Touch and drag</a>','41 callbacks','<a href="/reports/pointerowners.json">697 observations</a> of click, drag and drop on two targets.'],
            ['<a href="/input/#use-a-generated-action-class">Generated actions</a>','14 checks','<a href="/reports/cockpit.json">Follow two touches</a> through nine samples and cancellation.'],
            ['<a href="/rebinding/#pair-a-local-player">Player pairing</a>','45 player snapshots','<a href="/reports/pairing.json">28 pairing events</a> and four processor results.'],
            ['Multi-touch','3,980 comparisons','<a href="/touch/#replay-a-touch">29 Unity updates</a> including 105 callbacks, two finger holds, short taps and slot reuse. <a href="/reports/glasswing-trace.json">Glasswing</a> tests independent rays, direct pokes, lost tracking, all five pairs and restart.'],
            ['<a href="/rebinding/">Action settings</a>','45 checks, 28 labels','<a href="/reports/remap.json">Unity overrides</a>, <a href="/reports/kit-picker.json">installed picker</a> and <a href="/reports/routes.json">120 PlayerInput comparisons</a>'],
            ['<a href="/projects/#change-a-control-during-play">Change a control</a>','Six original files','<a href="/reports/actions.json">Project-wide actions, animation, palette changes, rebinding UI and hand input</a>'],
            ['<a href="/projects/#test-a-menu-with-two-hands">Menu selections</a>','Five original files','<a href="/reports/menu.json">Menu, submit, ray and poke</a> in a private test scene with the original button and custom frame.'],
            ['<a href="/ui/#read-a-screen-pointer">uGUI and physics hits</a>','10 queries','<a href="/reports/deck.json">Camera, mask and collider checks</a> with five mesh stream tests.'],
            ['UI rendering','261,406 shape pixels','<a href="/ui/#compare-unity-ui-renders">Compare six captures</a> with two blend settings. All sampled areas had the same coverage. Text edges are reported separately.'],
            ['Menus and transitions','25 checks and 20 states','The <a href="/reports/choices.json">menu replay</a> instantiates edited controls and tests choice callbacks. The <a href="/reports/transitions.json">transition replay</a> follows a ray and poke through a real Animator.'],
            ['Scrolling','2,352 fields','<a href="/reports/scroll.json">48 layouts</a> compared with Unity, including resizing the viewport when a second scrollbar appears.'],
            ['<a href="/text-input/#size-a-runtime-label">Legacy Text</a>','1,296 labels','<a href="/reports/typepanel.json">Unity metric comparisons</a> in Lens Studio. The offline sweep checked 48,640 rectangle widths.'],
            ['<a href="/toolkit/#play-sky-dial">Sky Dial</a>','3 links and restart','<a href="/reports/sky-trace.json">Two captured pointers</a>, tracking loss and fingertip pokes. Repeated from the <a href="/reports/kit-sky.json">SDK download</a>.'],
            ['<a href="/forms/#play-ferry-desk">Ferry Desk</a>','3 passes and restart','<a href="/reports/desk-trace.json">Five keyboard sessions</a>, both themes, scrolling, two corrections and a new shift. Repeated from the <a href="/reports/kit-desk.json">download</a>.'],
            ['<a href="/forms/#read-custom-uss-values">Custom USS properties</a>','234 values','Compare <a href="/reports/customstyles.json">six panel states</a> after changes to classes, the element hierarchy and style sheets.'],
            ['UI Toolkit controls','3 Unity sample sources','<a href="/reports/entry.json">Ten input events</a> with Bitesize, <a href="/reports/manifest.json">seven reusable rows</a> with a Bagel Express helper and <a href="/reports/metro.json">36 animation values</a> with Megacity Metro UI components.'],
            ['UI Toolkit model','630 comparisons','<a href="/reports/views.json">42 panel updates</a> including nested paths, property changes, one-time and two-way bindings.'],
            ['<a href="/projects/#compare-a-custom-panel">UI Toolkit drawing</a>','5 frames','<a href="/reports/painting.json">Unity and rasterized triangles</a> from three unmodified components. <a href="/reports/paint.json">Simulator</a> checked the callbacks, chart state and four corners.']
        ]],
        ['Scene objects and C#',[
            ['<a href="/packages/">Player assemblies</a>','259 checks','<a href="/reports/playerdata.json">Eight C# clients</a> exercise managed references, project types and game data.'],
            ['<a href="/projects/#test-a-large-3d-project">Large projects</a>','Seven scenes analyzed','<a href="/reports/game-analysis.json">Compare both projects</a>. Boat Attack and 3D Game Kit pass analysis. Review material and lighting warnings for each scene.'],
            ['<a href="/projects/#boat-attack">Boat Attack</a>','One lap and rematch','<a href="/reports/regatta.json">22.30 MB signed build</a>. The Simulator averaged 1.1 frames per second with reduced textures and material fallbacks.'],
            ['<a href="/cameras/#track-markers-in-a-camera">Culling groups</a>','56 transitions','<a href="/reports/lookout.json">380 readings</a> with a moving camera, distance thresholds, array reuse and an explicit render.'],
            ['<a href="/local-assets/#load-a-local-scene">Addressable levels</a>','9 visits','<a href="/reports/landfall.json">Two local levels</a> with deferred activation, ownership, component callbacks and release.'],
            ['<a href="/async/#wait-for-a-game-condition">Coroutines</a>','18 checks','<a href="/reports/lifeline.json">26 values</a> from named calls, nested waits, resets, cancellations and timeouts.'],
            ['<a href="/local-assets/">Local assets</a>','90 Addressables checks','<a href="/reports/stockroom.json">Computed keys</a>. <a href="/reports/shelf.json">Labels, locations and shared handles</a>. <a href="/reports/address.json">Shared texture, prefab and release</a> and <a href="/reports/lookup.json">computed keys and handles</a>. <a href="/reports/delivery.json">CrateDelivery</a> runs the guide verbatim.'],
            ['<a href="/local-assets/#read-text-and-binary-data">Resource requests</a>','22 checks','<a href="/reports/quay.json">Four files and three concurrent loads</a> with UTF-8, UTF-16 and binary data.'],
            ['<a href="/projects/#pico-spatial-ui">PICO Spatial UI</a>','Two hands, six shapes','<a href="/reports/spatial.json">Place, select, drag, spawn and reset</a> with an input adapter. <a href="/reports/workflows.json">Unity tests and offline replays</a> cover local assets and the room.'],
            ['<a href="/objects/#inspect-a-clone">Object lifecycle</a>','211 values','<a href="/reports/spawn.json">Four frame boundaries</a> in Unity and Simulator. A second check covers <a href="/reports/factory.json">automatic physics dependencies and disabled scripts</a>.'],
            ['<a href="/objects/#keep-a-dictionary-on-a-component">Serialized dictionaries</a>','22 checks','<a href="/reports/cargo.json">176 values</a> across fields, lookups, comparer behavior and cloning.'],
            ['Built-in geometry','6 primitives','<a href="/reports/primitive.json">66 Unity values</a> for the dynamic case. The <a href="/reports/kit-pulse.json">two-cube guide</a> used one mesh and 12 triangles.'],
            ['PICO mesh generator','12 renderers','<a href="/reports/workshop.json">4,116 indices and 8,400 geometry values</a> for the original runtime generator. The full PICO app remains unverified.'],
            ['<a href="/compute/">Unity Collections</a>','184 values','<a href="/reports/buffers.json">Array slices, live aliases, references, generated geometry and line readback</a>.'],
            ['Float precision','560 loops','<a href="/reports/precision.json">Seven scalar storage paths</a> and <a href="/reports/box-boundaries.json">1,920 Unity face contact cases</a> for axis-aligned static and dynamic boxes.'],
            ['<a href="/compute/#move-a-group-of-transforms">Transform jobs</a>','245 values','<a href="/reports/transform-jobs.json">Unity and Lens Studio</a> with missing transforms, shared arrays, world and local poses.'],
            ['<a href="/tabletop/">Tide Bell</a>','2 rounds with hand rays','<a href="/reports/tide-bell.json">Embedded SDK</a>, <a href="/reports/tide-import.json">Package Manager import</a> and <a href="/reports/tide-session.json">offline tracking check</a>.'],
            ['<a href="/tabletop/#read-the-test-results">AR Foundation</a>','12 controlled placements','<a href="/reports/surface-cycle.json">Native anchor storage</a> passed. Device localization is open.'],
            ['<a href="/lightwell/">Lightwell</a>','3 boards and 30 selections','<a href="/reports/kit-well.json">Fifteen ray and fifteen poke inputs</a> exercise hints, undo, reset, mesh changes and replay.'],
            ['<a href="/audio/#play-echo-keys">Echo Keys</a>','3 rounds and 12 answers','Repeat the <a href="/samples/echo-keys/">melody</a> by ray or poke. The <a href="/reports/kit-echo.json">game trace</a> checks the live spectrum, a miss, replay and reset.'],
            ['<a href="/audio/#fit-a-soundtrack">Soundtracks</a>','3 tracks under 3 MB','Compare <a href="/reports/music.json">signed sizes</a> for three tracks from Boat Attack. Check <a href="/reports/sample-data.json">PCM playback</a>, <a href="/reports/audio-meter.json">six FFT windows</a> and <a href="/reports/audio-download.json">16 local audio requests</a>.'],
            ['Trigger callbacks','4,608 gates','Compare 1,536 callbacks in <a href="/reports/lanes-physx.json">PhysX</a> and <a href="/reports/lanes-compact.json">compact physics</a>.'],
            ['String and key comparison','19,456 values','The <a href="/reports/lexical.json">Unity comparison</a> checks ordering, case, lookup and equality across cultures.'],
            ['<a href="/audio/">Audio sources</a>','25 values and 20 playback checks','Compare <a href="/reports/cues.json">two silent buffers</a> with <a href="/reports/muted.json">metadata only</a>. Four original scripts. Audible quality needs a device test.'],
            ['<a href="/requests/">Web requests</a>',networkChecks.toLocaleString('en-US')+' checks','<a href="/reports/http-evidence.json">Five Unity 6.7 and Simulator runs</a> cover uploads, headers, redirects, local files, handlers and a <a href="/reports/transport-requests.json">public HTTPS read</a>.'],
            ['<a href="/generation/">Seeded placement</a>','64 objects','<a href="/reports/seed.json">Transforms, copied sequences, text and hashes</a>. The <a href="/reports/kit-field.json">guide script</a> recreates the poses. A separate <a href="/reports/random.json">7,296 draws</a> compare stream state and values.'],
            ['<a href="/generation/#check-a-string-before-storing-it">Fixed storage</a>','132 integers · 18 strings','<a href="/reports/fixed.json">Inline values, sorting, overflow and UTF-8</a>. <a href="/reports/table.json">126 more integers</a> check sets, maps and queues.'],
            ['Unity Mathematics','178 values','<a href="/reports/numeric.json">Twelve cubes generated in C#</a> and <a href="/reports/numerics.json">a separate fixed-input overload comparison</a>.'],
            ['<a href="/compute/#replay-a-path-job">Path and particle jobs</a>','128 frames','<a href="/reports/path.json">Two unmodified Atrio scripts</a> in a private test scene. The <a href="/reports/jobs.json">additional job checks</a> include a partial particle batch.'],
            ['Types and color','Two Unity comparisons','<a href="/reports/pose.json">215 component and quaternion checks</a> and <a href="/reports/palette.json">1,102 palette, conversion and math checks</a>.']
        ]],
        ['Rendering and effects',[
            ['<a href="/sprites/#compare-sprite-colors">Runtime sprites</a>','69 C# values and 132 camera samples per run','Compare <a href="/reports/sprite-default.json">hardware blending</a> with <a href="/reports/sprite-layers.json">Linear transparency</a> for an animated atlas, a custom mesh and color edits.'],
            ['<a href="/rendering/#change-the-ambient-probe">Ambient probe</a>','38 checks','<a href="/reports/ambient.json">27 shader coefficients</a> through five lighting phases.'],
            ['<a href="/rendering/#translate-a-mesh-shader-graph">Mesh Shader Graphs</a>','12 checks and 42 pixel samples','The <a href="/reports/enamel.json">three rendering passes</a> differed from Unity by at most 1 of 255 per channel for unlit surfaces and 3 of 255 for lit surfaces. All clipping decisions matched.'],
            ['Lit materials','2,916 positions per configuration','The same three light types and twelve materials, <a href="/rendering/#compare-lit-materials">with and without linear blending</a>. Peak error on the translucent panel was 1 level with linear blending and 14 without it.'],
            ['<a href="/cameras/">Cameras and textures</a>','11 signed trials','<a href="/reports/optics.json">3,249 camera values</a>, <a href="/reports/targets.json">601 target values</a>, <a href="/reports/stack.json">30 stack samples</a> and <a href="/reports/batch.json">50 draw samples</a>.'],
            ['<a href="/samples/field-notes/">Field Notes</a>','3 distinct portraits and reset','<a href="/reports/kit-photo.json">Ray, poke, focus and texture release</a>'],
            ['<a href="/renderer-features/">URP renderer features</a>','22 camera trials','<a href="/renderer-features/#compare-the-colors">Color comparison</a> · <a href="/reports/urp-survey.json">Render Graph</a> · <a href="/reports/urp-classic.json">Compatibility mode</a>'],
            ['<a href="/terrain/">Terrain</a>','Height, holes and collision','<a href="/reports/highland.json">Grid and neighbors</a> · <a href="/reports/ridge.json">Recast and PhysX</a> · <a href="/reports/granite.json">Mesh changes</a>'],
            ['<a href="/samples/breakwater/">Breakwater</a>','3 crossings in 6 moves','<a href="/reports/kit-breakwater.json">Terrain edits, focus, cancelled selection, two hands and reset</a>'],
            ['<a href="/performance/">Quality and mesh detail</a>','8 unchanged scripts','<a href="/reports/tiers.json">Per-camera visibility and settings</a> plus <a href="/reports/detail.json">12 pixel checks</a>.'],
            ['<a href="/trails/">Trails and ribbons</a>','24 captures','Compare the <a href="/reports/ribbon-flight.json">signed mesh checks</a> and the <a href="/reports/rebinding-shot.json">50-particle impact</a> in Rebinding UI.'],
            ['Particle geometry','3,456 coordinates','<a href="/effects/#compare-billboard-corners">288 billboard pairs</a> across six settings. A separate <a href="/reports/confetti.json">mesh comparison</a> includes 432 contact values and ring lifetimes.'],
            ['Runtime emitter','96 paths','<a href="/reports/flight.json">1,632 motion and UV checks</a> with force, orbital velocity and a changing speed modifier. <a href="/reports/xr-confetti.json">XRI Starter Assets</a> checks the overlap of two mesh bursts.']
        ]],
        ['Animation and navigation',[
            ['<a href="/rendering/#react-to-state-changes">State behaviours</a>','21 evaluations','<a href="/reports/actors.json">Controller callbacks</a> and nine lookup and identity checks.'],
            ['<a href="/animation/">Cue Sheet</a>','60 callbacks','<a href="/reports/cue-sheet.json">1,294 observations</a> across clip events, 2D blend trees, runtime curves, playback and pooled characters.'],
            ['Animation','200 frames','Selected controller, transitions and tracks. Includes 40 blend frames.'],
            ['Skinning','8,925 vertices','A six-joint fixture sampled over 25 poses and compared to Unity BakeMesh.'],
            ['<a href="/humanoid/">Stride Sync</a>','2 Avatars, 1 clip','<a href="/reports/stride.json">Two cycles per rig</a>, ten joints, eight planted steps and six timing schedules. <a href="/reports/stride-motion.json">Lens Studio</a> and the <a href="/reports/kit-stride.json">installed SDK</a> test cancellation, pinch, poke, finish and reset.'],
            ['<a href="/playables/#drive-pocket-rail">Pocket Rail</a>','5 deliveries and reset','<a href="/reports/rail-play.json">Pinch and poke</a> through the signed project and <a href="/reports/kit-rail.json">from the installed SDK</a>.'],
            ['<a href="/playables/">Playables</a>','Graphs and clocks','<a href="/reports/graph.json">1,781 graph observations</a>, <a href="/reports/clocks.json">Play Mode clock replay</a>, <a href="/reports/clips.json">192 transform values</a>, <a href="/reports/overrides.json">controller overrides</a> and <a href="/reports/machine.json">461 state and mix checks</a>.'],
            ['Timeline','Tracks, markers and C#','<a href="/reports/director.json">402 director comparisons</a>, <a href="/reports/layers.json">override tracks</a>, <a href="/reports/tracks.json">1,968 custom track values</a>, <a href="/reports/mix.json">three mixers</a> and <a href="/reports/lever.json">XRI pressure control</a>.'],
            ['<a href="/samples/glowbrook/">Glowbrook</a>','4 crossings and reset','<a href="/reports/kit-brook.json">Ray, press, walk, bridge swap and reset</a> from an installed sample package.'],
            ['<a href="/navigation/">Navigation</a>','5,863 movement frames','<a href="/reports/navigation-motion.json">25 walks</a>, 12 automatic link cases, <a href="/reports/nav.json">898 query and path values</a>, <a href="/reports/crossing.json">two agents and a moving gate</a>.'],
            ['Runtime baking','282 comparisons','<a href="/reports/bake.json">Rebuild a broken bridge</a> and <a href="/reports/sources.json">collect renderers, colliders and modifiers</a>.'],
            ['<a href="/projects/#compare-movement-step-by-step">Path Creator and Brackeys</a>','240 frames · 180 fixed steps','<a href="/reports/courier.json">Fourteen unmodified source files</a> on a test curve and a 2D platform. <a href="/reports/courier-motion.json">Positions and events</a>.']
        ]],
        ['Physics',[
            ['Collisions','1,440 rays and 1,048 contacts','Matching decisions on sampled geometry. Dynamics can still diverge.'],
            ['<a href="/performance/#compare-simulator-runs">Frame times</a>','Three games and 94 physics scenes','Compare driving with <a href="/reports/rally-native.json">native</a> and <a href="/reports/rally-script.json">script Box2D</a>, a <a href="/reports/gem-pace.json">Gem Hunter Match swipe</a> and <a href="/reports/mechanisms.json">short physics replays</a>.'],
            ['Dusk Rally','182 braking trials','All parking outcomes and scoring steps agreed in loaded and cloned scenes. The Simulator completed a recovery in reverse and a direct poke to reset.'],
            ['Port Shift','Three dock contacts','The native Simulator trace checks a ray miss, three deliveries and a direct poke to reset. All six render-rate tests also passed on the CPU host.'],
            ['3D dynamics','4,800 poses','The CPU host matched Unity within 1 mm and 1° over 120 fixed steps across 40 bodies. Includes five joint types and continuous detection.'],
            ['Shape casts','1,080 planar and 1,620 spatial','Matching target decisions. 719 of 720 planar hits and 1,067 of 1,068 native spatial hits agreed within 1 mm of travel. The extended 9,216-query run produced one extra hit.'],
            ['Penetration','792 overlap decisions','All decisions agreed. For box corrections, 185 of 185 with the native module and 181 of 185 on the portable path agreed within 2 mm and 3°.'],
            ['Planar motion','1,900 joint and 840 effector poses','Each synthetic sample agreed within 1 mm and 1°. Check <a href="/reports/effectorsteps.json">60 native steps with effectors</a> and the broader study of Unity’s example scenes below.']
        ]]
    ];
    const h='Validation results',summary='See which games ran, which interactions were tested and where you still need to check your own scene.';
    const body=heading(h,summary)+
        `<div class="check-grid" aria-label="Test coverage">
        <a href="#sample-builds"><strong>${reports.length} scenes</strong><span>Arcade samples built and launched</span></a>
        <a href="#original-unity-projects"><strong>8 builds</strong><span>Six XR demos and two 2D games in Simulator</span></a>
        <a href="#standalone-scene-analysis"><strong>${audits.rows.filter(r=>!r.errors).length} of ${audits.rows.length}</strong><span>Unity scenes without blocking errors</span></a>
        <a href="/validation/device/"><strong>On glasses</strong><span>Hand tracking, two games and live play</span></a>
        </div>
        <p><a href="/benchmark/">Compare parity by release</a> or inspect individual test reports below.</p>
        <p>For a new project, start with <a href="/support/">supported features</a>. To repeat a check, follow the <a href="https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md">validation guide on GitHub</a>.</p>
        <h2>Measured checks</h2>${results.map(([title,rows])=>`<details class="evidence"><summary>${esc(title)} <small>${rows.length} checks</small></summary>${table(['Check','Result','Scope'],rows)}</details>`).join('')}
        <h2>XR Hands</h2><p>Inspect the <a href="/reports/hand-lab-skin.json">Hand Lab simulator trace</a>, <a href="/reports/hand-simulation.json">pose comparison</a> and <a href="/reports/hand-skin.json">skin comparison</a>. The original <a href="/reports/xr-hand-visualizer-clean.json">HandVisualizer</a> and <a href="/reports/xr-gestures-clean.json">Gestures</a> samples launched in the simulator. Separate runs replayed synthetic hand motion in <a href="/reports/xr-hand-visualizer.json">HandVisualizer</a> and <a href="/reports/xr-gestures-poses.json">Gestures</a>. The full Gestures scene felt slow during a physical test.</p>
        <h2>Sample builds</h2><p>The final standalone artifacts included the ARM64 library. For each sample, a separate test ran 60 frames in the portable runtime and 60 frames in Lens Studio Simulator. The simulator uses the desktop library. See the <a href="/reports/live-ui.json">live keyboard check</a> and <a href="/reports/beacon-trace.json">standalone trace</a>. The package signature verifies integrity, and each test applies only to that build.</p>`+
        table(['Scene','Package','Objects','Meshes','Methods'],reports.map(r=>[`<a href="/samples/${r.slug}/">${esc(r.scene)}</a>`,bytes(r.packageBytes),format(r.objects),r.meshes,r.methods]))+
        `<p>See <a href="/reports/arcade.json">package sizes and hashes</a> and <a href="/reports/arcade-exports.json">the starter comparison</a>. Each scene was exported from an independent Arcade installation and from Playground. The scene data, methods, Lens project and assets matched byte for byte. Each signed package is verified separately.</p>
        <h2>Original Unity projects</h2><p>Each title opens the signed package record for a 60-frame Lens Studio run without injected input. Linked actions use a separate build with a simulator driver. Clip export is enabled. Gem Hunter includes 11 tracks and Happy Harvest includes 37. Sizes include native libraries and packaged assets.</p>`+
        trialResults()+
        `<p>Offline replays ran the JavaScript from the original signed builds without rendering. <a href="/reports/board.json">Gem Hunter Match</a> replayed ${board.rows.filter(r=>r.replay).length} runs at ${board.rates.length} input rates. The hint strategy won ${board.rows.filter(r=>r.result==='won').length} runs and ran out of moves in ${board.rows.filter(r=>r.result==='out of moves').length}. The checks covered ${format(board.rows.reduce((n,r)=>n+r.frames,0))} frames. A second strategy used the same ray controls and won level 2 in ${board.objective.filter(r=>r.result==='won').length} of ${board.objective.length} trials. <a href="/reports/farm.json">Happy Harvest</a> exercised four timing schedules over ${format(farm.rows.reduce((n,r)=>n+r.frames,0))} frames, including inventory reload. The game continued after ${format(farm.errors)} null-reference exceptions in the house. These failures keep the benchmark case open. A separate terrain edit restored four paths across ${format(farm.terrain.collidingCells)} colliding cells. Neither game has a physical playthrough here.</p>
        <p><strong>Happy Harvest with lights assigned.</strong> <a href="/projects/#set-up-the-house-lights">Set three light references</a> in a copy of the house. The <a href="/reports/assigned-scenes.json">signed build</a> uses the same compiled game methods. The <a href="/reports/assigned-walk.json">Simulator harvest</a> and <a href="/reports/farm-assigned.json">four offline replays</a> completed with zero callback errors. This scene change is separate from the original-project score.</p>
        <p>Follow <a href="/projects/">the project guide</a> for exact settings or try the <a href="/rigs/">XRI interaction checks</a>. Check cold starts separately, along with input bindings, effects, materials, lighting, audio and device performance.</p>
        <h2>Rendering and motion checks</h2><p>Open a report to inspect a single behavior.</p>`+
        inlineList([['native-physics','Native 3D comparison'],['rigid','Rigidbodies'],['hinges','3D joints'],['volume','Randomized casts'],['depth','Randomized contacts'],['port-trace','Port Shift input'],['rally-trace','Dusk Rally input'],['rally-motion','Brake timings'],['road','Wheels and seams'],['impact','Contact impulses'],['planes','Depth planes'],['substep','Manual steps'],['physics','Portable physics comparison'],['surfaces','3D mesh contacts'],['sweeps','Rigidbody sweeps'],['slides','Planar motion'],['joints','2D joints'],['effectors','2D effectors'],['meshes','Editable meshes'],['tiling','Collider tiling'],['immediate','OnGUI and poke'],['inputs','Action values and phases'],['rays','XRI curves'],['follow','Menus and stabilization'],['manipulation','Grab manipulation'],['terrain','1,120 terrain queries'],['stencil','70 stencil samples'],['layout','uGUI layout'],['morphs','Blend shapes'],
            ['composite','2,002 composite queries'],['lines','Textured lines'],['noise','Particle noise'],['lighting','Light masks'],['forward','3D lighting comparison'],['forward-layers','Linear blending'],['lit','Material changes'],['lit-layers','Layer checks'],['ribbons','Default line blending'],['wrist','Wrist falloff'],['xr-wrist','XRI hand material'],['live-material','Live material edits'],
            ['normals','Normal maps'],['shadows','Shadow casters'],['drag','Particle buffers'],['slices','Sprite tiling'],['video','Silent video'],['motion','XRI movement'],
            ['constraints','Transform constraints'],['highlights','Hand shading'],['panels','World-space controls'],['graphics','Renderer fades'],['canvas-space','Off-board drag'],['hand-frames','Hand frame timings']].map(([name,title])=>['/reports/'+name+'.json',title]))+
        `<h2>Standalone scene analysis</h2><p>PolySpecs ${esc(audits.release)} inspected ${audits.rows.length} scenes in Unity ${esc(audits.unity)}. An error blocks export. Repeated diagnostics count separately, so one missing API can account for many errors. A zero still needs a playthrough. <a href="/reports/sample-audits.json">Inspect counts by diagnostic code</a>.</p>`+
        table(['Sample','Scene','Errors','Warnings'],audits.rows.map(r=>[esc(r.sample),esc(r.scene),format(r.errors),format(r.warnings)]))+
        `<p>The 2D projects used URP ${esc(audits.urp)}. Their scenes, prefabs and scripts matched the downloaded packages. Unity upgraded some material and pipeline settings. The Gem Hunter Match test copy uses the correct Level1 reference in its build list. The 2D projects started from their original entry scenes with all enabled build scenes bundled. Use Init for Gem Hunter Match. Each level needs the game state created by Init, even when its scene analysis passes. <a href="/projects/#gem-hunter-match">Check the scene order</a> before building.</p>
        <h2>Cloth</h2><p><a href="/cloth/#compare-the-meshes">Compare the meshes</a> from the Unity player and Lens Studio. Inspect six sheets at 50 Hz, then check the position and normal differences at four simulation rates.</p>
        <h2>PhysicsExamples2D</h2><p>This test covers 94 OldPhysics2D scenes with 48 Unity sample scripts. The local runner checked 120 frames per scene, then the Simulator checked 60 frames per scene across 12 signed batches. A separate comparison disabled scripts to isolate physics. Of 54 scenes with active dynamic bodies, ${data('mechanisms').reference.repetitions.stableAndAlwaysWithin} kept every sampled pose within 1 cm and 1° on both solvers across five Editor loads. In a separate <a href="/reports/planar-player.json">macOS player test</a>, all 54 scenes met that tolerance. <a href="/physics/#inspect-the-2d-measurements">Inspect each scene by step</a> or review <a href="/reports/planar-simulator.json">24 scenes with scripts in the Simulator</a>. <a href="/performance/#compare-simulator-runs">Inspect the frame times</a>. <a href="/physics/">Compare the motion and the outliers</a> or <a href="/reports/mechanisms.json">read the report</a>.</p>`+
        inlineList(data('mechanisms').simulator.labels.map((label,i)=>['/reports/'+label+'.json','Batch '+(i+1)]))+
        `<h2>Upstream comparisons</h2><p>The survey covers ${survey.length} pinned repositories and ${format(scenes.length)} serialized scenes. These comparisons check selected components in isolation.</p>`+
        table(['Test','Scale','What ran'],[
            ['Numeric fixtures',stats.fixtures+' from '+stats.projects+' projects','Serialized transforms, built-in geometry and physics values, assembled in isolation.'],
            ['Data-only scenes',raw.fixtures+' from '+raw.projects+' projects','Restricted scenes with replacement materials and no application logic.'],
            ['C# behaviours',examples.matched+' from '+examples.projects+' projects','Selected unmodified files. Public fields and trajectories were compared over '+examples.frames+' frames and '+examples.fixedSteps+' fixed steps.']
        ])+
        `<h2>Source inventory</h2><p>Use these pinned sources to reproduce the survey. Counts describe indexed files only. Each project retains its own license.</p>${resultsFilter('Filter by project or publisher')}<div class="sources">`+
        survey.map(s=>{
            assert.equal(s.revision,projects[s.project]);
            const count=scenes.filter(x=>x.project===s.project).length;
            return `<a href="https://github.com/${s.project}/tree/${s.revision}" data-item="${esc(s.project)}"><span>${esc(s.project)}</span><small>${count} ${count===1?'scene':'scenes'} · ${s.revision.slice(0,7)}</small></a>`;
        }).join('')+'</div>';
    return [h,summary,body];
}
