import test from 'node:test';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('the Unity 6.7 method inventory uses signed replays from every contributing project, independently of the 6.2 profile',()=>{
    execFileSync('python3',['-B','tools/binding-evidence67.py']);
    const raw=readFileSync('Validation/bindings67.json','utf8');
    assert.doesNotMatch(raw,/\/Users\/|\/home\/|Assets\/|\.unitypackage|\.work\//);
    const latest=JSON.parse(raw),previous=JSON.parse(readFileSync('Validation/api-surface.json'));
    assert.equal(Object.keys(latest.programs).length,359);
    for(const id of ['replay-forms','replay-ownership','replay-surface','queryarrays','polygonpaths','tileedits',
        'bricktiles','tilepalette','digtiles','cascade','patterns',
        'acoustics', 'batchqueries', 'devices', 'filters', 'formation',
        'geometry', 'savegraph', 'sheetgui', 'trackednodes', 'valley',
        'matchmoves', 'matchglass', 'matchtouch', 'carousel',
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
        ['Tiles',255,31],['Patterns',259,35],['Room',240,16],['Match',253,29],['Hall',272,48],['Carousel',254,29]]){
        assert.equal(latest.inputs[profile].assemblies,assemblies);
        assert.equal(latest.inputs[profile].unity,'6000.7.1f1');
        assert.equal(latest.inputs[profile].compiled,expected);
    }
    for(const [name,calls] of [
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
    assert(latest.bindingUsage.Vector3.totals[2]<latest.bindingUsage.Vector3.totals[0]);
    for(const label of ['accessor','stream','seek1','seek2','seek3','seek4','warriors','deformation','xr-selection','station01','station02','station03','station04','station08','station09','stars','barrage','pitch','descent','merchant','labyrinth','matchroom','matchclock','sequence','hierarchy','duration','relay','pointerowners','protocol','shelf','stockroom','landfall','lookout','lifeline','playback','recorder','reel','projector','contact','digitizer','windows','sky','axle','crew','drive','magnets','cameras00','cameras19','transport-requests','ui-selection','cockpit','interactionqueue']){
        const proof=JSON.parse(readFileSync('Validation/simulator/'+label+'.json'));
        assert.equal(latest.programs[label].packageSha256,proof.packageSha256);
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
    try: audit['verify'](test)
    except ValueError: return
    raise AssertionError('An inconsistent method inventory was accepted')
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
