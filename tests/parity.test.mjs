import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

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
        assert.ok(value.names<=data.scope.names&&value.sites<=data.scope.sites);
        if(version!==data.version)assert.match(value.source,/^[0-9a-f]{40}$/);
        for(const key of value.passed)assert.ok(criteria.find(r=>r.id===key)?.reports.length);
    }
    execFileSync('python3',['-B','tools/parity.py']);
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
world = copy.deepcopy(original['mechanisms'])
world['reference']['within1cmAnd1deg'] = 54
world['reference']['repetitions']['count'] = 1
assert 'box' not in p.evaluate({**original, 'mechanisms': world})
assert p.evaluate({}) == []
`]);
});
