// Show complete player measurements and keep timing independent of correctness.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {comparisons} from './probe-comparisons.mjs';
import {measureDifference} from './check-differences.mjs';
import {verifyAlloy} from './alloy-measures.mjs';
import {verifyCanopy} from './canopy-measures.mjs';
import {verifyCrosswire} from './crosswire-measures.mjs';
import {verifyDockyard} from './dockyard-measures.mjs';
import {verifyExcursion} from './excursion-measures.mjs';
import {verifyQuarry} from './quarry-measures.mjs';
import {verifyTumbler} from './tumbler-measures.mjs';
import {verifyDeflector} from './deflector-measures.mjs';
import {verifySounding} from './sounding-measures.mjs';
import {verifyWinch} from './winch-measures.mjs';
import {verifyHarbour} from './harbour-measures.mjs';
import {verifySonar} from './sonar-measures.mjs';
import {verifyDredge} from './dredge-measures.mjs';
import {verifyScree} from './scree-measures.mjs';
import {verifyPaver} from './paver-measures.mjs';
import {verifyFlywheel} from './flywheel-measures.mjs';
import {verifyPortage} from './portage-measures.mjs';
import {verifySpinner} from './spinner-measures.mjs';
import {verifyMooring} from './mooring-measures.mjs';
import {verifyTowline} from './towline-measures.mjs';
import {verifyGauntlet} from './gauntlet-measures.mjs';
import {verifySignet} from './signet-measures.mjs';
import {verifyBeacons} from './beacons-measures.mjs';
import {verifyJunction} from './junction-measures.mjs';
import {verifyBerth} from './berth-measures.mjs';
import {verifyInkwell} from './inkwell-measures.mjs';
import {verifySearchlight} from './searchlight-measures.mjs';
import {verifySwitchboard} from './switchboard-measures.mjs';
import {verifyGimbal} from './gimbal-measures.mjs';
import {verifyBelfry} from './belfry-measures.mjs';
import {verifyKestrel} from './kestrel-measures.mjs';
import {verifyThimble} from './thimble-measures.mjs';
import {verifyWicket} from './wicket-measures.mjs';
import {verifyRivet} from './rivet-measures.mjs';
import {verifySconce} from './sconce-measures.mjs';
import {verifyKeycap} from './keycap-measures.mjs';
import {verifyPrism} from './prism-measures.mjs';
import {verifyIris} from './iris-measures.mjs';
import {verifyBascule} from './bascule-measures.mjs';
import {verifyKeystone} from './keystone-measures.mjs';
import {verifySightline} from './sightline-measures.mjs';
import {verifyFlare} from './flare-measures.mjs';
import {verifyPines} from './pines-measures.mjs';
import {verifyKeel} from './keel-measures.mjs';
import {verifyOverlook} from './overlook-measures.mjs';
import {verifyPrintshop} from './printshop-measures.mjs';
import {verifyRavine} from './ravine-measures.mjs';
import {verifyRidgeline} from './ridgeline-measures.mjs';
import {verifyScoreboard} from './scoreboard-measures.mjs';
import {verifyStarlane} from './starlane-measures.mjs';
import {verifySwitchback} from './switchback-measures.mjs';
import {verifyTincture} from './tincture-measures.mjs';
import {verifyTypeset} from './typeset-measures.mjs';
import {verifyWaterline} from './waterline-measures.mjs';
import {verifyWindbreak} from './windbreak-measures.mjs';

const timed=[
    ...comparisons.timed,
    ['pines','Platformer run and pickup',verifyPines],
    ['ridgeline','Starter Assets jump and camera',verifyRidgeline],
    ['starlane','Space Shooter wave and score',verifyStarlane],
    ['crosswire','Robodash movement and dash',verifyCrosswire]
];
const tests=[
    ...comparisons.entries,
    ['canopy','Sprite Land sheets and atlases',verifyCanopy],
    ['switchback','Physics Examples 2D movement',verifySwitchback],
    ['ravine','Procedural terrain workers and meshes',verifyRavine],
    ['waterline','Boat Attack reflection camera and sky',verifyWaterline],
    ['tincture','VR Alchemy Lab shaders and texture blending',verifyTincture],
    ['overlook','Camera optics and render order',verifyOverlook],
    ['printshop','Game View textures and PNG pixels',verifyPrintshop],
    ['windbreak','Terrain trees, details and texture updates',verifyWindbreak],
    ['excursion',"Agent steering, carving settings and transform handoff",verifyExcursion],
    ['quarry',"Batched closest points and immediate contacts",verifyQuarry],
    ['tumbler',"Impact sensors and contact jobs",verifyTumbler],
    ['deflector',"Modifiable contacts and continuous collisions",verifyDeflector],
    ['sounding',"Sensor, obstacle and rigidbody queries",verifySounding],
    ['winch',"Fixed joints, anchor calibration and connection frames",verifyWinch],
    ['harbour',"Queueing and sharing local physics scenes",verifyHarbour],
    ['sonar',"2D overlap and sweep queries in Unity collections",verifySonar],
    ['dredge',"Collider queries and 2D contact buffers",verifyDredge],
    ['scree',"Character movement and collision callbacks",verifyScree],
    ['paver',"Runtime mesh cooking and hit interpolation",verifyPaver],
    ['flywheel',"Rigid body forces, impulses and motion",verifyFlywheel],
    ['portage',"Runtime route requests and link ownership",verifyPortage],
    ['spinner',"2D body forces, sleep and coordinate conversions",verifySpinner],
    ['mooring',"XR body transformations and locomotion providers",verifyMooring],
    ['towline',"Two-hand movement, climbing, gravity and jumping",verifyTowline],
    ['gauntlet',"XR Hands, gestures, processors and borrowed joint storage",verifyGauntlet],
    ['signet',"XR finger calibration, authored hand poses and live orientation rules",verifySignet],
    ['beacons',"XR Input Modality Manager, device acquisition, usage changes and per-hand fallback",verifyBeacons],
    ['junction',"XR Interaction Manager, grouped sockets, parent inheritance, waitlists and nested registration events",verifyJunction],
    ['berth',"Dynamic interaction groups, overrides, collider updates, target priorities and manual grabs",verifyBerth],
    ['inkwell',"XR pointer registration, hover, press, cancellation and drag through a world-space Unity UI canvas",verifyInkwell],
    ['searchlight',"Near overlaps, swept spheres, cone selection, segmented XR rays, tracked UI models and attachment velocity",verifySearchlight],
    ['switchboard',"Player-defined subsystems, custom providers, descriptor discovery, proxies and lifecycle",verifySwitchboard],
    ['gimbal',"XR Interaction Simulator, controller packets, eye poses, hand playback and live providers",verifyGimbal],
    ['belfry',"Two-hand scaling, transfer, predicted visuals, custom drop transformer and throwing",verifyBelfry],
    ['kestrel',"XR direct sweeps, trigger contacts, sorting, layer changes and recovery",verifyKestrel],
    ['thimble',"XR poke travel, pressure, filter thresholds, trigger policy and cancellation",verifyThimble],
    ['wicket',"Sprite boundaries, collider tracks and instant Animator transitions",verifyWicket],
    ['rivet',"Layer, depth and normal filters on paired 2D manifolds",verifyRivet],
    ['sconce',"Inline data ownership, teleports and interpolated 2D motion",verifySconce],
    ['keycap',"World-space UI Toolkit poke routing, hover, capture and occlusion",verifyKeycap],
    ['prism',"Ray targeting, select triggers, activation, far anchors, occlusion and sampled curves",verifyPrism],
    ['iris',"Gaze dwell, target-dependent timing, dynamic snap volumes and collider registration",verifyIris],
    ['bascule',"Near/far arbitration, curve endpoints, hand anchors, drag and attachment dynamics",verifyBascule],
    ['keystone',"World-space uGUI with simultaneous XR ray and poke, slider drag, toggle and cancel",verifyKeystone],
    ['sightline',"Managed graphic, BaseRaycaster and physics overrides, event ordering, cloning and removal",verifySightline],
    ['keel','Moving platforms, mass and 2D triggers',verifyKeel],
    ['dockyard','RectTransform offsets, pivots and anchors',verifyDockyard],
    ['typeset','Text edits and selection',verifyTypeset],
    ['scoreboard','UTF-8 labels and collection operations',verifyScoreboard],
    ['flare','Assertions, custom logging and pools',verifyFlare],
    ['alloy','Conversions and LINQ queries',verifyAlloy]
];
// Group the reports by the code a developer is trying to debug. The
// generator rejects a new test that is missing or listed twice.
const topics=[
    ...comparisons.groups,
    ['Hand input and UI','[Trace a poke](Hands.md#trace-a-poke) or [check a world-space document](Toolkit.md#poke-a-world-space-document).',
        ['gauntlet','signet','beacons','gimbal','thimble','inkwell','keycap','keystone','sightline']],
    ['Selection and locomotion','[Test an existing rig](Rig.md#compare-the-input-path) with its own actions.',
        ['prism','iris','bascule','kestrel','searchlight','junction','berth','belfry','mooring','towline']],
    ['Motion and contact','Check [the contact callbacks](Physics.md#change-a-collision-before-the-bounce) or [follow an agent](Navigation.md#send-an-agent-to-a-target).',
        ['flywheel','quarry','tumbler','deflector','sounding','winch','harbour','scree','paver','excursion','portage']],
    ['Sprites and 2D physics','Compare a [moving character](Projects.md#run-the-2d-platformer) with [individual shape queries](Physics.md#reuse-a-2d-query-buffer).',
        ['canopy','switchback','keel','wicket','spinner','sonar','dredge','rivet','sconce']],
    ['Scene rendering and camera','Waterline checks the reflection and sky components of Boat Attack in isolation.',
        ['ravine','windbreak','waterline','tincture','overlook','printshop']],
    ['Scripts and layout','Use [the package guide](Packages.md#inspect-a-build) to trace a call to its assembly.',
        ['switchboard','dockyard','typeset','scoreboard','flare','alloy']]
];
const number=n=>n.toLocaleString('en-US');
const heading='## Compare two players';
const after='## Compare Simulator runs';

export function exportDiagnostics(proof,id){
    const warnings=new Map();
    assert(Array.isArray(proof.diagnostics),id+' export diagnostics');
    for(const code of proof.diagnostics){
        assert.equal(typeof code,'string');
        assert(/^PS[0-9]{3}$/.test(code),id+' diagnostic code');
        warnings.set(code,(warnings.get(code)||0)+1);
    }
    const links=Array.from(warnings,([code,n])=>'['+code+'](https://polyspecs.dev/diagnostics/#'+code+')'+
        (n===1?'':' ×'+n));
    return links.join(', ')||'None';
}

export function playerComparisons(read,programs,observation=id=>JSON.parse(readFileSync('Validation/observations/'+id+'.json'))){
    const rows=[],values=[],warnings=[],byId=new Map();
    assert.deepEqual(topics.flatMap(t=>t[2]).sort(),tests.map(t=>t[0]).sort());
    let total=0,exact=0;
    for(const entry of timed.concat(tests)){
        const [key,title,verify]=entry;
        const p=read(key);
        assert.equal(p.label,key);
        assert.match(p.packageSha256,/^[a-f0-9]{64}$/);
        assert.equal(p.packageSha256,programs[key].packageSha256,'Signed recording changed for '+key);
        const result=verify(p);
        const codes=exportDiagnostics(p,key);
        if(timed.includes(entry)&&p.diagnostics.length)warnings.push('| '+title+' | '+p.diagnostics.length+' | '+codes+' |');
        const timing=p[key].timing?.summary;
        let note;
        if(key==='alloy'){
            note=number(result.cases)+' conversions, '+number(result.query)+' query results';
        }else{
            const count=result.reduce((sum,s)=>sum+s.count,0);
            const same=result.reduce((sum,s)=>sum+s.equal,0);
            total+=count;
            exact+=same;
            note=number(count)+' values';
        }
        const label='['+title+'](../Validation/simulator/'+key+'.json)';
        const size=(p.packageBytes/1e6).toFixed(2)+' MB';
        if(timed.includes(entry)){
            assert(timing?.frames>0);
            const {fps,p95,worst,frames,late}=timing;
            rows.push('| '+[label,size,note,fps.toFixed(2),p95.toFixed(2)+' ms',number(worst.toFixed(2))+' ms',late+' / '+frames].join(' | ')+' |');
        }else{
            assert.equal(timing,undefined,'Report new timed comparisons with their frame intervals.');
            const row='| '+[label,size,note,codes].join(' | ')+' |';
            values.push(row);
            byId.set(key,row);
        }
    }
    const groups=topics.map(([title,intro,ids])=>[title,intro,ids.map(k=>byId.get(k))]);
    // Tie the provenance note to the signed capture. A fresh run replaces it.
    const preview=programs.pines.packageSha256==='7839ecf3bd5bfc347fdaf86aa4b506c43d8c0ec0ce739c25d4c6c10720cafd00';
    const differences=comparisons.open.map(entry=>{
        assert(!Object.hasOwn(programs,entry.id),'Exclude divergent runs from the API totals');
        const {missed,total,reason}=measureDifference(observation(entry.id),entry);
        const label='['+entry.summary+'](../Validation/observations/'+entry.id+'.json)';
        return '| '+label+' | '+number(missed)+' / '+number(total)+' | '+reason+' |';
    });
    return {total,exact,rows,values,warnings,groups,preview,differences};
}

export function playerGuide(text,results){
    const start=text.indexOf(heading+'\n'),end=text.indexOf(after+'\n');
    assert(start>=0&&end>start&&start===text.lastIndexOf(heading+'\n')&&end===text.lastIndexOf(after+'\n'));
    const {total,exact,rows,values,warnings,groups,differences}=results;
    const content=[
        heading,'',
        'Follow [a platformer run](Projects.md#run-the-2d-platformer) or compare [a Starter Assets jump](Animation.md#compare-a-jump) frame by frame. Check frame times separately. A matching movement can still feel slow on glasses.','',
        'Each row links to the recording for a signed standalone Lens and its Unity 6.7 macOS reference. Size is the signed package. The Simulator timings include every interval in the recorded window. **Late** counts intervals longer than 1/30 s. Check p95 and the slowest interval for stalls.','',
        '| Interaction | Size | Compared | Mean fps | Frame p95 | Slowest | Late |',
        '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
        ...rows,'',
        ...(results.preview?['**Platformer run and pickup** uses a [signed 0.70 preview](Projects.md#run-the-2d-platformer). Its frame times apply to that build.','']:[]),
        'These are scripted inputs. Space Shooter loads local prefabs before firing. Robodash covers the opening movement and dash. The tests leave the rest of each game and on-device performance unverified.','',
        ...(differences.length?[
            '### Inspect differences','',
            'These signed runs have at least one value outside the comparison limits. They are excluded from the matching tests and the [API inventory](Usage.md#signed-calls-by-area). A single frame can contain many values. The fraction measures individual fields, not the share of frames with visible differences.','',
            '| Test | Outside limits | What changed |','| --- | ---: | --- |',...differences,'',
            'Run `node tools/check-differences.mjs` from the repository root to see the first mismatch in each affected section. The command exits with status 1 while differences remain.',''
        ]:[]),
        '### Check individual systems','',
        'Across '+number(rows.length+values.length-1)+' numeric tests, '+number(exact)+' of '+number(total)+' values were equal. The remaining values met each test’s limits. Counts include repeated observations and individual color channels. Alloy separately compares conversion results, exceptions and query output. [Reproduce the tests](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#reproduce-a-paired-player-test).','',
        'The following checks measure behavior. For timing, use the game runs above.','',
        ...groups.flatMap(([title,intro,items])=>['#### '+title,'',intro,'',
            '| Test | Size | Compared | Export warnings |','| --- | ---: | ---: | --- |',...items,'']),
        '### Review export warnings','',
        'A warning can flag a difference outside the recorded values. Open a code for the relevant build settings. The counts below cover the timed games. Other tests list their codes alongside the measurements.','',
        '| Test | Warnings | Codes |','| --- | ---: | --- |',...warnings,'',
    ];
    return text.slice(0,start)+content.join('\n')+'\n'+text.slice(end);
}
