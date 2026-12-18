import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const read=path=>JSON.parse(readFileSync(path,'utf8'));
test('Each SDK uses the same parity criteria, survey and denominator',()=>{
    const data=read('Validation/parity.json');
    const criteria=Object.values(data.groups).flat();
    assert.equal(data.total,40);
    assert.equal(criteria.length,data.total);
    assert.equal(new Set(criteria.map(row=>row.id)).size,data.total);
    assert.deepEqual(Object.keys(data.releases),Object.keys(read('docs/releases/versions.json')));
    for(const [version,value] of Object.entries(data.releases)){
        assert.equal(value.score,100*new Set(value.passed).size/data.total);
        const priority=Object.keys(data.priorities[version]);
        assert.equal(priority.length,Math.min(3,data.total-value.passed.length));
        assert.ok(priority.every(id=>!value.passed.includes(id)&&criteria.some(r=>r.id===id)));
        assert.ok(value.names<=data.scope.names&&value.sites<=data.scope.sites);
        if(version!==data.version)assert.match(value.source,/^[0-9a-f]{40}$/);
        for(const key of value.passed)assert.ok(criteria.find(r=>r.id===key)?.reports.length);
    }
    execFileSync('python3',['-B','tools/parity.py']);
    const old=execFileSync('python3',['-B','tools/parity.py','--release','0.26.0','--open'],{encoding:'utf8'});
    assert.match(old,/0\.26\.0\s+60\.0%\s+24\/40/);
    assert.ok(old.includes(' / forms ')&&!old.includes(' / urp '));
});

test('Incomplete evidence, warnings, unsigned builds and single-run results cannot earn full points',()=>{
    execFileSync('python3',['-B','-c',`
import copy, sys
sys.path.insert(0, 'tools')
import parity as p
original = p.current()
for key in p.evaluate(original):
    for file, _ in p.TESTS[key]:
        partial = original.copy()
        partial.pop(file)
        assert key not in p.evaluate(partial), key
for field, value in [('packageBytes', 25_000_001), ('packageBytes', 0), ('signatureVerified', False),
                     ('label', 'other'), ('errors', 1), ('warningCount', 1), ('mode', 'Live'),
                     ('checkpoints', ['not a real marker PASS'])]:
    changed = copy.deepcopy(original['simulator/kit-desk'])
    changed[field] = value
    assert 'forms' not in p.evaluate({**original, 'simulator/kit-desk': changed})
assert 'forms' in p.evaluate(original)
# A finish marker alone cannot stand in for the four-scene game.
race = original['simulator/regatta']
assert 'race' in p.evaluate(original)
for path, value in [
    (('objects',), 7219), (('nativeBytes',), 0),
    (('comparison','observer'), 'f' * 64),
    (('comparison','sourceDigest'), 'f' * 64),
    (('comparison','sceneDigests','Assets/scenes/main_menu.unity'), 'f' * 64),
    (('comparison','run','taps',4), 'BaseButton_Next'),
    (('comparison','run','views',0,'hash'), race['comparison']['run']['views'][1]['hash']),
    (('comparison','run','views',0,'camera'), 0),
    (('comparison','run','timing',1,'ms'), 1),
    (('comparison','run','gates',2,'index'), 8),
    (('comparison','run','result','place'), 5),
    (('comparison','events',-3), 'tap BaseButton_Next'),
    (('comparison','events'), race['comparison']['events'][:-1]),
]:
    changed = copy.deepcopy(race)
    target = changed
    for key in path[:-1]:
        target = target[key]
    target[path[-1]] = value
    assert 'race' not in p.evaluate({**original,'simulator/regatta':changed}), path
# An input milestone can be observed while another callback is failing.
# Neither an exception in one schedule nor a failed Simulator run can pass.
trial = copy.deepcopy(original['farm'])
trial['errors']=0
for sample in trial['rows']:
    sample.update(errors=0, exceptions=[])
assert p.harvest(trial)
trial['rows'][0]['errors']=1
assert not p.harvest(trial)
trial['rows'][0].update(errors=0, exceptions=[{'count':1}])
assert not p.harvest(trial)
trial['rows'][0].update(exceptions=[])
trial['errors']=1
assert not p.harvest(trial)
assert 'forms' not in p.evaluate({**original,'simulator/kit-desk':dict(original['simulator/kit-desk'],status='failed')})
for key, name in [('jobs', 'transform-jobs'), ('audio', 'cues'), ('audio', 'muted'),
                  ('requests', 'requests')]:
    assert key in p.evaluate(original)
    report = 'simulator/' + name
    run = original[report]
    for change in [
        dict(scriptSha256=''), dict(packageBytes=True), dict(signatureVerified=False),
        dict(checkpoints=[s for s in run['checkpoints'] if not s.startswith('60 frames |')]),
        dict(checkpoints=[s for s in run['checkpoints'] if not s.endswith('PASS')]),
        dict(checkpoints=run['checkpoints'] + ['FAIL']),
    ]:
        assert key not in p.evaluate({**original, report: {**run, **change}}), change
assert 'audio' not in p.evaluate({**original, 'simulator/muted': original['simulator/cues']})
world = copy.deepcopy(original['mechanisms'])
world['reference']['within1cmAnd1deg'] = 54
world['reference']['repetitions']['count'] = 1
assert 'box' not in p.evaluate({**original, 'mechanisms': world})
for mode in ['reference', 'accelerated']:
    trial = world[mode]
    trial.update(compared=54, within1cmAnd1deg=54, misses=[])
    captures = trial['repetitions']
    captures.update(count=5, stableScenes=54, alwaysWithin1cmAnd1deg=54, stableAndAlwaysWithin=54)
    for run in captures['runs']:
        run['within1cmAnd1deg'] = 54
        run['dynamic']['within1cmAnd1deg'] = run['dynamic']['samples']
assert p.mechanisms(world)
for mode in ['reference', 'accelerated']:
    short = copy.deepcopy(world)
    short[mode]['repetitions']['runs'].pop()
    assert not p.mechanisms(short)
    miss = copy.deepcopy(world)
    miss[mode]['repetitions']['runs'][4]['dynamic']['within1cmAnd1deg'] -= 1
    assert not p.mechanisms(miss)
    unstable = copy.deepcopy(world)
    unstable[mode]['repetitions']['stableScenes'] -= 1
    assert not p.mechanisms(unstable)
for case, name in [('assets', 'address'), ('assets', 'lookup'), ('spatial', 'spatial')]:
    assert case in p.evaluate(original)
    for field, value in [('scriptSha256', '0'*64), ('packageSha256', '1'*64),
                         ('traceSha256', 'no'), ('replays', [])]:
        run = copy.deepcopy(original['workflows'])
        run['demos'][name][field] = value
        assert case not in p.evaluate({**original, 'workflows': run})
    for change in [{'passed': False}, {'hz': [31]}, {'frames': 5}]:
        run = copy.deepcopy(original['workflows'])
        run['demos'][name]['replays'][1].update(change)
        assert case not in p.evaluate({**original, 'workflows': run})
    run = copy.deepcopy(original['workflows'])
    run['play'] = []
    assert case not in p.evaluate({**original, 'workflows': run})
    run = copy.deepcopy(original['workflows'])
    if case == 'assets':
        run['demos'][name]['shared'] = 0
    else:
        run['demos'][name]['classes'].remove('UIManager')
    assert case not in p.evaluate({**original, 'workflows': run})
assert p.evaluate({}) == []
assert not p.priorities(p.TESTS)
assert set(p.priorities(set(p.TESTS) - {'assets', 'post'})) == {'assets', 'post'}
`]);
});

test('Published workflow replays match the test inputs, signed packages and pinned scene',()=>{
    const plan=read('Validation/workflows.json');
    const lock=read('Validation/room.lock.json');
    assert.equal(lock.project,'Pico-Developer/Unity-Spatial-Samples-ForProjectSwan');
    assert.equal(lock.revision,plan.room);
    assert.equal(Object.keys(lock.files).length,plan.inputs);
    assert.equal(lock.files[lock.source],plan.scene);
    for(const id of Object.values(lock.files))assert.match(id,/^[a-f0-9]{64}$/);
    assert.ok(plan.play.includes('PolySpecs.Measurements.ResourceChecks.FilesAndRequests'));
    assert.deepEqual(Object.keys(plan.demos).sort(),['address','delivery','lookup','quay','spatial']);
    assert.equal(plan.demos.delivery.entries,1);
    assert.equal(plan.demos.delivery.files,1);
    assert.equal(plan.demos.quay.files,4);
    assert.equal(plan.demos.quay.binary,2);
    const scripts=new Set(),packages=new Set();
    for(const [id,run] of Object.entries(plan.demos)){
        const name=id[0].toUpperCase()+id.slice(1);
        const source=readFileSync('Validation/Interop/'+name+'Trace.js');
        assert.equal(createHash('sha256').update(source).digest('hex'),run.traceSha256,id);
        const report=read('Validation/simulator/'+id+'.json');
        assert.equal(report.label,id);
        assert.equal(report.packageId,'dev.polyspecs.tests.'+(id==='spatial'?'room':id));
        assert.equal(report.mode,'Standalone');
        assert.equal(report.runner,'Lens Studio Simulator');
        assert.equal(report.unity,plan.unity);
        assert.equal(report.signatureVerified,true);
        assert.equal(report.errors,0);
        assert.equal(report.warningCount,0);
        assert.ok(report.packageBytes>0&&report.packageBytes<=25_000_000);
        for(const key of ['scriptSha256','packageSha256']){
            assert.match(run[key],/^[a-f0-9]{64}$/);
            assert.equal(run[key],report[key],id);
        }
        scripts.add(run.scriptSha256);
        packages.add(run.packageSha256);
        assert.ok(report.checkpoints.some(line=>line.startsWith('60 frames |')));
        assert.ok(report.checkpoints.some(line=>line.endsWith(' PASS')));
        assert.ok(!report.checkpoints.some(line=>/FAIL|FAULT|Exception/.test(line)));
        assert.deepEqual(run.replays.map(r=>r.hz),[[15],[30],[60],[90],[120],[90,60,27,15,80]]);
        assert.ok(run.replays.every(r=>r.passed===true&&Number.isInteger(r.frames)&&r.frames>=65));
    }
    assert.equal(scripts.size,5);
    assert.equal(packages.size,5);
});

test('Humanoid requires both signed tests, distinct retargets, measured foot plants and host replays',()=>{
    execFileSync('python3',['-B','-c',`
import copy, sys
sys.path.insert(0, 'tools')
import parity as p
reports = p.current()
assert 'humanoid' in p.evaluate(reports)
for path, value in [
    (('stride','sample','scriptSha256'), '0'*64),
    (('stride','simulator','positions'), 0),
    (('stride','rigs',0,'frames'), 120),
    (('stride','rigs',0,'avatar'), reports['stride']['rigs'][1]['avatar']),
    (('stride','rigs',1,'peak','rootMm'), 2),
    (('stride','rigs',1,'peak','jointDeg'), 2),
    (('stride','rigs',1,'peak','deltaMm'), -1),
    (('stride','rigs',1,'unityPlantMm'), [0]),
    (('stride','rigs',0,'bridgePlantMm',2), 1),
    (('stride','replays',1,'hz'), [31]),
    (('stride','replays',4,'errorMm'), 1),
    (('play-mode','checks'), []),
    (('simulator/kit-stride','packageId'), 'dev.polyspecs.tests.stride'),
    (('simulator/kit-stride','warningCount'), 1)
]:
    changed = copy.deepcopy(reports[path[0]])
    target = changed
    for key in path[1:-1]:
        target = target[key]
    target[path[-1]] = value
    assert 'humanoid' not in p.evaluate({**reports, path[0]: changed}), path
`]);
    execFileSync(process.execPath,['tools/stride-motion.mjs']);
});
