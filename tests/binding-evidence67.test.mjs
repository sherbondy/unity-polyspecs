import test from 'node:test';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {comparisons} from '../tools/probe-comparisons.mjs';

test('the Unity 6.7 method inventory uses signed replays from every contributing project, independently of the 6.2 profile',()=>{
    execFileSync('python3',['-B','tools/binding-evidence67.py']);
    const raw=readFileSync('Validation/bindings67.json','utf8');
    assert.doesNotMatch(raw,/\/Users\/|\/home\/|Assets\/|\.unitypackage|\.work\//);
    const latest=JSON.parse(raw),previous=JSON.parse(readFileSync('Validation/api-surface.json'));
    assert.equal(Object.keys(latest.programs).length,748);
    assert.deepEqual(latest.scriptTargets.palmtop,{reference:'StandaloneOSX',scriptTarget:'Android'});
    const catalog=JSON.parse(readFileSync('Validation/players67.json'));
    const labels=catalog.groups.flatMap(g=>Object.keys(g.clients));
    assert.equal(labels.length,401);
    assert.equal(new Set(labels).size,labels.length,'Every player label must be unique');
    const open=new Set(comparisons.open.map(e=>e.id));
    const clients=labels.filter(k=>!open.has(k));
    assert.equal(clients.length,383);
    assert.equal(open.size,18);
    for(const id of open){
        assert(labels.includes(id));
        assert(!Object.hasOwn(latest.programs,id),'A divergent run contributed to the call inventory');
    }
    const profiles=JSON.parse(readFileSync('Validation/Players/probes.json'));
    for(const lab of Object.keys(profiles)){
        const key=lab.toLowerCase(),group=catalog.groups.find(g=>g.lab===lab);
        assert.equal(group?.project,profiles[lab].project,'Wrong source project for '+lab);
        assert.equal(group?.clients[key],lab,lab+' is missing from the release inventory');
        assert.equal(group.reader,lab);
        assert.equal(group.format,'inline');
        const target=profiles[lab].scriptTarget;
        if(!open.has(key))assert.deepEqual(latest.scriptTargets[key],target===undefined?
            undefined:{reference:'StandaloneOSX',scriptTarget:target});
    }
    for(const id of [...clients,'replay-forms','replay-freight','replay-ownership','replay-surface','queryarrays','polygonpaths','tileedits',
        'bricktiles','tilepalette','digtiles','cascade','patterns',
        'acoustics', 'batchqueries', 'devices', 'filters', 'formation',
        'geometry', 'savegraph', 'sheetgui', 'trackednodes', 'valley',
        'matchmoves', 'matchglass', 'matchtouch', 'carousel', 'core2d', 'pinball', 'shooter', 'workshop2d', 'sandbox2d',
        'daylight', 'folio', 'inversion', 'luma', 'occlusion', 'piers',
        'plates', 'reframe', 'signal', 'soundstage', 'stash', 'swatch', 'theatre',
        'afterglow', 'badges', 'beacon', 'billboard', 'caption', 'carddrag',
        'cargolist', 'counterplay', 'cursor', 'dashboard', 'directpad', 'dyes',
        'emotes', 'faders', 'flux', 'insignia', 'interlock', 'loadout',
        'mappedpad', 'menupointer', 'meters', 'packets', 'placard', 'playerpad',
        'properties', 'reach', 'readpad', 'reassign', 'resets', 'shutters',
        'skyburst', 'tactile', 'teamlist', 'tempo', 'theme', 'wayfinding']){
        const proof=JSON.parse(readFileSync('Validation/simulator/'+id+'.json'));
        assert.equal(proof.packageSha256,latest.programs[id].packageSha256);
    }
    assert.equal(latest.inputs.SampleLab.unity,'6000.7.1f1');
    assert.equal(latest.inputs.Catalog.unity,'6000.7.1f1');
    // The collector requires compilation of every source assembly. The
    // public record retains the verified counts and omits the source list.
    for(const [profile,assemblies,compiled] of [['Playroom',252,28],['Paddle',253,29]]){
        assert.deepEqual(latest.inputs[profile],{unity:'6000.7.1f1',target:'StandaloneOSX',assemblies,compiled});
    }
    const addresses=latest.bindingUsage['AddressableAssets.Addressables'];
    for(const member of ['LoadAssetsAsync','LoadResourceLocationsAsync','LoadAssetAsync','InitializeAsync','GetDownloadSizeAsync'])
        assert.ok(addresses.members[member][2]>0,member);
    assert.equal(latest.inputs.Levels.unity,'6000.7.1f1');
    assert.equal(latest.inputs.Events.unity,'6000.7.1f1');
    assert.equal(latest.inputs.Films.unity,'6000.7.1f1');
    assert.equal(latest.inputs.ContactGame.unity,'6000.7.1f1');
    for(const [profile,assemblies,expected] of [['Warriors',260,36],['Stations',269,47],['Streams',251,27],['Accessors',251,27],
        ['Tiles',255,31],['Patterns',259,35],['Room',241,17],['Match',253,29],['Hall',272,48],['Carousel',254,29],
        ['Events',242,18],['Films',241,17],
        ['AtomTrials',311,87],['MineralTrials',239,15],['HandsetTrials',252,28],['Surveyor',271,47],
        ['Collider',231,8],['Cutouts',232,27],['Impulse',252,28],['SandPit',232,27]]){
        assert.equal(latest.inputs[profile].assemblies,assemblies);
        assert.equal(latest.inputs[profile].unity,'6000.7.1f1');
        assert.equal(latest.inputs[profile].compiled,expected);
    }
    for(const [name,calls] of [
        ['TouchScreenKeyboard',['Open','get_status','set_selection','get_selection','get_text']],
        ['UIElements.TextElement',['MeasureTextSize','get_isElided','get_parsedText']],
        ['ParticleSystem+CollisionModule',['get_quality','set_quality','set_voxelSize','set_collidesWith','set_colliderForce']],
        ['XR.Interaction.Toolkit.XRInteractionManager',['CanSelect','GetRegisteredInteractables','SelectEnter']],
        ['XR.Interaction.Toolkit.Filtering.XRTargetFilter',['AddEvaluator','MoveEvaluatorTo','RemoveEvaluator']],
        ['XR.Interaction.Toolkit.Interactables.XRGrabInteractable',['AddSingleGrabTransformer','AddMultipleGrabTransformer']],
        ['SkinnedMeshRenderer',['BakeMesh','GetVertexBuffer','GetPreviousVertexBuffer']]
    ])for(const k of calls)assert.ok(latest.bindingUsage[name].members[k][2]>0,name+'.'+k);
    assert.equal(latest.inputs.Rigs.unity,'6000.7.1f1');
    for(const member of ['GetGroundHit','GetWorldPose','set_motorTorque','set_brakeTorque','set_steerAngle'])
        assert.ok(latest.bindingUsage.WheelCollider.members[member][2]>0,member);
    for(const member of ['get_current','get_tip','get_eraser','get_secondBarrelButton'])
        assert.ok(latest.bindingUsage['InputSystem.Pen'].members[member][2]>0,member);
    for(const member of ['get_primaryTouch','get_touches'])
        assert.ok(latest.bindingUsage['InputSystem.Touchscreen'].members[member][2]>0,member);
    for(const member of ['Play','Prepare','Pause','Stop','set_url','set_clip','set_frame','set_targetTexture','GetAudioSampleRate'])
        assert.ok(latest.bindingUsage['Video.VideoPlayer'].members[member][2]>0,member);
    for(const member of ['get_frameCount','get_frameRate','GetAudioChannelCount'])
        assert.ok(latest.bindingUsage['Video.VideoClip'].members[member][2]>0,member);
    for(const member of ['Enable','Disable','Replay','ReadFrom','WriteTo','Resize','GetNextEvent'])
        assert.ok(latest.bindingUsage['InputSystem.LowLevel.InputEventTrace'].members[member][2]>0,member);
    assert.deepEqual(addresses.members.LoadSceneAsync,[8,8,8]);
    assert.deepEqual(addresses.members.UnloadSceneAsync,[5,5,5]);
    for(const [type,n] of [['CullingGroup',20],['CullingGroupEvent',7],['BoundingSphere',2]])
        assert.deepEqual(latest.bindingUsage[type].totals,[n,n,n],type);
    const name='Networking.UnityWebRequest';
    assert.deepEqual(latest.bindingUsage[name].totals,[89,89,89]);
    for(const k of ['get_httpForcedVersion','set_httpForcedVersion','GetResponseTrailer','GetResponseTrailers'])
        assert.deepEqual(latest.bindingUsage[name].members[k],[1,1,1]);
    assert.deepEqual(previous.bindingUsage[name].totals,[85,85,85]);
    assert.deepEqual(latest.bindingUsage['InputSystem.UI.ExtendedPointerEventData'].members.get_uiToolkitPointerId,[1,1,1]);
    assert.deepEqual(latest.bindingUsage.Vector3.totals,[91,91,91]);
    for(const project of ['Courier','Flock']){
        const input=latest.inputs[project];
        assert.equal(input.unity,'6000.7.1f1');
        assert.equal(input.target,'StandaloneOSX');
        assert(input.assemblies>=input.compiled&&input.compiled>0);
    }
    for(const label of ['accessor','stream','seek1','seek2','seek3','seek4','warriors','deformation','xr-selection','station01','station02','station03','station04','station08','station09','stars','barrage','pitch','descent','merchant','labyrinth','matchroom','matchclock','sequence','hierarchy','duration','relay','pointerowners','protocol','shelf','stockroom','landfall','lookout','lifeline','playback','recorder','reel','projector','contact','digitizer','windows','sky','axle','crew','drive','magnets','cameras00','cameras19','transport-requests','ui-selection','cockpit','interactionqueue']){
        const proof=JSON.parse(readFileSync('Validation/simulator/'+label+'.json'));
        assert.equal(latest.programs[label].packageSha256,proof.packageSha256);
    }
});

test('the module inventory covers every engine overload, including unvisited APIs',()=>{
    const {modules}=JSON.parse(readFileSync('Validation/bindings67.json','utf8'));
    const rows=Object.values(modules);
    assert.equal(rows.length,66);
    assert.equal(rows.reduce((sum,r)=>sum+r.methods,0),44396);
    assert(rows.reduce((sum,r)=>sum+r.observed,0)>=23357);
    assert(rows.some(r=>r.methods>0&&r.observed===0));
    const math=modules['UnityEngine.MathematicsModule'];
    assert.equal(math.methods,9311);
    assert.equal(math.observed,math.methods);
    assert(math.called>0&&math.entered>0);
    const core=modules['UnityEngine.PhysicsCore2DModule'];
    assert.equal(core.methods,3449);
    assert(core.observed>0&&core.observed<=core.compiled&&core.compiled<core.methods);
    assert(core.entered>0&&core.called>0);
    for(const r of rows)assert(r.compiled>=r.observed&&r.methods>=r.compiled);
});

test('public method examples identify a set bit of the correct kind in a matching receipt',()=>{
    const inventory=JSON.parse(readFileSync('Validation/engine-api67.json'));
    const library=JSON.parse(readFileSync('Validation/unity67-library/declarations.json')).packages;
    const profiles=inventory.programs.map(label=>{
        const prefix=Object.hasOwn(library,label)?'unity67-library/':'';
        const report=JSON.parse(readFileSync('Validation/'+prefix+'simulator/'+label+'.json'));
        assert(report.signatureVerified&&report.usage);
        return {offset:report.usage.slots,bits:Buffer.from(report.usage.bits,'base64')};
    });
    let both=0,hits=0,total=0;
    for(const types of Object.values(inventory.modules))for(const members of Object.values(types)){
        for(const [key,b,c,m,e] of members){
            total++;
            if(b&&m)both++;
            if(c>=0||e>=0)hits++;
            for(const [n,bit,body] of [[b,c,false],[m,e,true]])if(bit>=0){
                const {offset,bits}=profiles[n-1];
                assert.equal(bit>=offset,body,key);
                assert(bits[bit>>>3]&(1<<(bit%8)),key);
            }
        }
    }
    const {modules}=JSON.parse(readFileSync('Validation/bindings67.json'));
    assert.equal(hits,Object.values(modules).reduce((s,r)=>s+r.observed,0));
    assert.equal(both,Object.values(modules).reduce((s,r)=>s+r.bindings+r.managed-r.compiled,0));
    assert(hits>=15400&&total===44396);
    const links=JSON.parse(readFileSync('docs/engine-links.json')).links;
    assert.equal(links['Unity.U2D.Physics.PhysicsWorld'][1].CreateBody,'.CreateBody');
    assert.equal(links['UnityEngine.Transform'][1].position,'-position');
    for(const [stem,rows]of Object.values(links)){
        assert.match(stem,/^[a-zA-Z0-9_.-]+$/);
        for(const code of Object.values(rows))assert.match(code,/^[a-zA-Z0-9_.-]+$/);
    }
});

test('dropped programs, crossed profiles, stale use maps and inflated method counts fail verification',()=>{
    execFileSync('python3',['-B','-c',String.raw`
from runpy import run_path
from copy import deepcopy
audit=run_path('tools/binding-evidence67.py')
data=audit['read'](audit['OUTPUT'])
def rejects(mutation):
    test=deepcopy(data)
    mutation(test)
    # Even a recomputed digest must not legitimize inconsistent totals.
    test['usageSha256']=audit['signature'](test['bindingUsage'])
    test['modulesSha256']=audit['signature'](test['modules'])
    try: audit['verify'](test)
    except ValueError: return
    raise AssertionError('An inconsistent method inventory was accepted')
engine=audit['read'](audit['ENGINE'])
def reject_engine(change):
    test=deepcopy(engine)
    change(test)
    changed=dict(data,engineSha256=audit['signature'](test))
    try: audit['verify'](changed,test)
    except ValueError: return
    raise AssertionError('Invalid replay example')
def hit_row(test):
    for types in test['modules'].values():
        for members in types.values():
            for row in members:
                if len(row)>1 and row[2]>=0:
                    return row
    raise AssertionError('No bindings')
reject_engine(lambda x:x['programs'].reverse())
reject_engine(lambda x:hit_row(x).__setitem__(1,0))
reject_engine(lambda x:hit_row(x).__setitem__(2,-1))
reject_engine(lambda x:hit_row(x).__setitem__(2,99999999))
reject_engine(lambda x:hit_row(x).__setitem__(0,'FakeMethod()'))
for name in ('lattice','compass','httpclient','flock','sandbox2d','workshop2d','pinball','shooter','core2d'):
    rejects(lambda x:x['programs'].pop(name))
for lab in ('Courier','Flock','SandPit','Cutouts','Collider','Impulse'):
    rejects(lambda x:x['inputs'].pop(lab))
mod='UnityEngine.PhysicsCore2DModule'
rejects(lambda x:x['modules'].pop('UnityEngine.TerrainPhysicsModule'))
rejects(lambda x:x['modules'][mod].update(methods=3450))
rejects(lambda x:x['modules'][mod].update(observed=3449))
rejects(lambda x:x['modules'][mod].update(entered=0,called=0))
rejects(lambda x:x['modules'][mod].update(bindings=True))
rejects(lambda x:x['modules'][mod].update(compiledSha256=x['modules'][mod]['declarationsSha256']))
rejects(lambda x: x['programs'].pop('matchclock'))
rejects(lambda x: x['inputs'].pop('Accessors'))
rejects(lambda x: x['programs'].pop('accessor'))
for name in ('acoustics','batchqueries','devices','filters','formation','geometry','savegraph','sheetgui','trackednodes','valley','matchmoves','matchglass','matchtouch'):
    rejects(lambda x: x['programs'].pop(name))
rejects(lambda x: x['inputs'].pop('Carousel'))
rejects(lambda x: x['programs'].pop('carousel'))
rejects(lambda x: x['inputs'].pop('Hall'))
for name in audit['HALL']:
    rejects(lambda x: x['programs'].pop(name))
rejects(lambda x: x['inputs'].pop('Streams'))
rejects(lambda x: x['programs'].pop('seek4'))
rejects(lambda x: x['inputs'].pop('Stations'))
rejects(lambda x: x['programs'].pop('warriors'))
rejects(lambda x: x['programs'].pop('xr-selection'))
rejects(lambda x: x['inputs'].pop('Catalog'))
rejects(lambda x: x['inputs'].pop('ContactGame'))
rejects(lambda x: x.pop('scriptTargets'))
rejects(lambda x: x['scriptTargets'].update(contact={'reference':'StandaloneOSX','scriptTarget':'Android'}))
for name in data['scriptTargets']:
    rejects(lambda x: x['scriptTargets'].pop(name))
    rejects(lambda x: x['scriptTargets'][name].update(reference='Android'))
rejects(lambda x: x['programs'].pop('digitizer'))
rejects(lambda x: x['programs'].pop('contact'))
rejects(lambda x: x['inputs'].pop('Films'))
rejects(lambda x: x['programs'].pop('projector'))
rejects(lambda x: x['inputs'].pop('Events'))
rejects(lambda x: x['programs'].pop('recorder'))
rejects(lambda x: x['inputs'].pop('Levels'))
rejects(lambda x: x['programs'].pop('landfall'))
rejects(lambda x: x['programs'].pop('shelf'))
rejects(lambda x: x['programs'].pop('pointerowners'))
rejects(lambda x: x['programs']['cockpit'].update(usageSha256='f'*64))
rejects(lambda x: x['inputs']['SampleLab'].update(unity='6000.2.6f2'))
rejects(lambda x: x['bindingUsage']['Vector3'].update(totals=[91,40,92]))
rejects(lambda x: x['bindingUsage']['Networking.UnityWebRequest']['members'].update(set_method=[1,0,1]))
`]);
});

test('a virtual call counts as an invocation without claiming the abstract body ran',()=>{
    execFileSync('python3',['-B','-c',String.raw`
from runpy import run_path
from copy import deepcopy
from base64 import b64encode
a=run_path('tools/binding-evidence67.py')
libraries=list(a['libraries']['libraries'])
# Include a shared declaration, an abstract getter, the receiver body,
# a field read, an unvisited overload and a call in a separate project.
keys=['Tests.Engine::'+s for s in ('get_A()', 'get_B()', '@C', 'D()', 'D(int)', 'E()')]
K,V,F,U,B,X=keys
targets={name:set(keys[:i+2]) for i,name in enumerate(libraries)}
def baseline(scope):
    return dict(declarations=len(scope),declarationsSha256=a['digest'](scope),
                compiled=len(scope & {K,V,F,B}),observed=len(scope & {K,V,F}))
installed='pkg-example'
external=a['PROBES'][0]
source=dict(platformDependencies={lib:baseline(scope) for lib,scope in targets.items()},
            unique=baseline(set(keys)),packages={installed:{}})
captures={installed:(3,4,b'\x0f'),external:(3,3,b'\x05')}
uses={}
def observe(name,slots,emitted,refs,reached,entered):
    proof=dict(usage=dict(bits=b64encode(captures[name][2]).decode()))
    report=dict(apiUsageSlots=slots,apiReferences=refs,emittedDeclarations=emitted)
    a['remember_dependencies'](set(keys),uses,name,report,proof,set(refs),reached,entered)
observe(external,[X,B,F],{}, {X:'binding',B:'binding',F:'field'}, {X,F},set())
observe(installed,[K,F,'Other::A()'],{V:[0]}, {K:'managed',V:'managed',F:'field',B:'binding'}, {K,F},{V})
index=a['dependency_index'](targets,uses)
rows={row[0]:row[1:] for row in index['entries']}
assert rows[K][1:]==[installed,[installed,0],None]
assert rows[V][1:]==[installed,[installed,3],[installed,3]]
assert rows[F][1:]==[installed,[installed,1],[installed,1]]
assert rows[X][1:]==[external,None,[external,0]]
assert rows[U][1:]==[None,None,None] and rows[B][1:]==[external,None,None]
engine=({X,V,K,B},{X,V,K,B},{X,V},{(installed,3):V,(external,0):X})
summary=a['dependency_summary'](index,source,captures,engine)
assert summary['unique']==dict(declarations=6,installed=3,installedRun=2,compiled=5,observed=3,unobserved=3)
def reject(change):
    d=deepcopy(index)
    rows={r[0]:r for r in d['entries']}
    change(d,rows)
    try: a['dependency_summary'](d,source,captures,engine)
    except ValueError: return
    raise AssertionError('Invalid package dependency accepted')
reject(lambda d,r:d.update(schema=True))
reject(lambda d,r:d['packages'].reverse())
reject(lambda d,r:d['entries'].append(list(r[X])))
reject(lambda d,r:d['entries'].remove(r[U]))
reject(lambda d,r:r[V][1].append(2))
reject(lambda d,r:r[F][1].__setitem__(0,True))
reject(lambda d,r:r[B].__setitem__(2,'stale'))
reject(lambda d,r:r[U].__setitem__(4,[installed,3]))
reject(lambda d,r:r[V].__setitem__(4,[installed,1]))
reject(lambda d,r:r[K].__setitem__(4,[installed,0]))
reject(lambda d,r:r[X].__setitem__(4,[external,1]))
reject(lambda d,r:r[X].__setitem__(4,[external,8]))
reject(lambda d,r:r[X].__setitem__(4,[external,False]))
reject(lambda d,r:r[X].__setitem__(4,None))
reject(lambda d,r:r[X].__setitem__(3,[external,0]))
reject(lambda d,r:r[F].__setitem__(3,None))
`]);
});

test('each package dependency has distinct owners and only verified replay examples',()=>{
    const raw=readFileSync('Validation/package-api67.json','utf8');
    assert.doesNotMatch(raw,/\/Users\/|\/home\/|Assets\/|\.unitypackage|\.work\//);
    const {entries,packages}=JSON.parse(raw);
    const survey=JSON.parse(readFileSync('Validation/unity67-library/declarations.json'));
    const {programs}=JSON.parse(readFileSync('Validation/bindings67.json'));
    assert.deepEqual(packages,Object.keys(survey.platformDependencies));
    assert.equal(entries.length,survey.unique.declarations);
    const unique=new Set(),bits=new Map(),reports=new Map();
    for(const [key,owners,program,call,run] of entries){
        assert(key.includes('::')&&!unique.has(key));
        unique.add(key);
        assert(owners.length>0&&owners.every(n=>Number.isSafeInteger(n)&&packages[n]));
        assert.deepEqual(owners,[...new Set(owners)].sort((a,b)=>a-b));
        if(program!==null)assert(programs[program]);
        if(call)assert(survey.packages[call[0]]);
        if(run)assert.equal(program,run[0]);
        for(const [id,bit] of [call,run].filter(Boolean)){
            assert(program&&Number.isSafeInteger(bit)&&bit>=0);
            const prefix=survey.packages[id]?'unity67-library/':'';
            if(!reports.has(id))reports.set(id,JSON.parse(readFileSync('Validation/'+prefix+'simulator/'+id+'.json')));
            const replay=reports.get(id),usage=replay.usage;
            assert.equal(replay.packageSha256,programs[id].packageSha256);
            assert(bit<usage.slots+usage.methods&&Buffer.from(usage.bits,'base64')[bit>>>3]&(1<<(bit%8)),key);
            const slot=id+'@'+bit;
            assert(!bits.has(slot)||bits.get(slot)===key);
            bits.set(slot,key);
        }
    }
    assert.equal(entries.filter(r=>r[3]).length,survey.unique.observed);
    assert(entries.some(r=>r[4]&&!r[3]),'An independent replay must exercise at least one additional declaration');
});

test('the generated batch reader is limited to the selected 6.7 project',()=>{
    execFileSync('python3',['-B','-c',String.raw`
from runpy import run_path
audit=run_path('tools/binding-evidence67.py')
assert audit['source_project']('pkgavatardummy')=='CompatLab'
assert 'pkgavatardummy' in audit['CLIENTS']['CompatLab']
try: audit['inventory_script']('CompatLab')
except ValueError: pass
else: raise AssertionError('The original package lab must use its own inventory reader')
`]);
    const reader=name=>execFileSync('python3',['-B','tools/binding-evidence67.py','--inventory',name],
        {encoding:'utf8',stdio:['ignore','pipe','pipe']});
    for(const lab of ['Courier','Flock','Collider','SampleLab']){
        const source=reader(lab);
        assert(source.includes('if (!Application.isBatchMode || Application.isPlaying || lab != "'+lab+'")'));
        assert.equal(source.split('lab !=').length,2);
        assert(source.includes('Path.GetFullPath("../../../Validation/Metadata/ApiReader.cs")'));
        assert(source.includes('PlayerBuildInterface.CompilePlayerScripts'));
    }
    for(const name of ['../Flock','Assets','Courier"','CompatLab'])assert.throws(()=>reader(name));
});
