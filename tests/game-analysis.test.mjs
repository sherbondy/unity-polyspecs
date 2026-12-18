import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {requireComparison} from '../tools/simulator-receipt.mjs';

const json=p=>JSON.parse(readFileSync(p,'utf8'));

test('full game analysis covers the pinned authoring scenes and all managed assemblies',()=>{
    const report=json('Validation/game-analysis.json');
    assert.equal(report.stage,'Analyze');
    assert.equal(report.includeBuildScenes,true);
    assert.match(report.sdk,/^\d+\.\d+\.\d+$/);
    const required={
        'Unity-Technologies/BoatAttack':[
            'ce42648c851706a836582c66c1e2a67583223234',61,
            '00275715e7ac5194f5a6e1b7dbb65d8c77acd2f3426aac248ecb679ed780f070',
            ['main_menu','demo_Island','level_Island','benchmark_island-static']
        ],
        'Unity-Technologies/Gamekit3D':[
            '74cb9a7c5ecc0be5c13533e33a23f11162c8e599',274,
            'dfb8144d27c0cc89ec42806f2633a47d259d16515e48c2ce7b2da3412c8340e3',
            ['Start','Level1','Level2']
        ]
    };
    for(const [repo,[revision,scripts,digest,scenes]] of Object.entries(required)){
        const rows=report.projects.filter(r=>r.repository===repo);
        assert.equal(rows.length,1,repo);
        const r=rows[0];
        assert.equal(r.revision,revision);
        assert.equal(r.sourceDigest,digest);
        assert.equal(r.scriptsInAssets,scripts);
        assert.deepEqual(r.scenes.map(s=>{
            assert.match(s,/^Assets\/.+\.unity$/);
            return s.split('/').pop().slice(0,-6);
        }),scenes);
        for(const p of ['com.unity.cinemachine','com.unity.splines'])assert(r.packages.includes(p));
        for(const name of ['Assembly-CSharp','Unity.Cinemachine','Unity.Splines','Unity.TextMeshPro'])
            assert(r.managedMethods[name]>0,repo+' '+name);
        for(const count of [r.objects,r.meshes,r.triangles,r.scripts,...Object.values(r.managedMethods)])
            assert(Number.isSafeInteger(count)&&count>0);
        assert.equal(Object.values(r.managedMethods).reduce((a,b)=>a+b,0),r.methods);
        // A successful analysis can still carry rendering or size warnings.
        assert.deepEqual(r.errors,{},repo+' requires review of the current blockers');
        if(repo.endsWith('/Gamekit3D')){
            assert(r.packages.includes('com.unity.postprocessing'));
            assert(r.managedMethods['Unity.Postprocessing.Runtime']>0);
            assert(r.objects>32768);
        }
        const guide=readFileSync('Manual/Projects.md','utf8');
        const line=guide.split('\n').find(t=>t.includes('github.com/'+repo+'/tree/'+revision));
        assert(line?.endsWith('| '+scenes.length+' | '+r.objects.toLocaleString('en-US')+' | '+
            Object.values(r.errors).reduce((a,b)=>a+b,0)+' |'),repo+' guide must agree with the export');
        for(const kind of [r.errors,r.warnings]){
            for(const [id,n] of Object.entries(kind)){
                assert.match(id,/^PS\d{3}$/);
                assert(Number.isSafeInteger(n)&&n>0);
            }
        }
    }
});

const clients={
    cockpit:['Cockpit','14 generated wrapper checks, 9 two-touch samples, cancellation PASS'],
    actors:['Actor','21 evaluations, 9 lookup and identity checks PASS'],
    ambient:['Ambient','38 C# checks, 27 shader coefficients, five lighting phases PASS'],
    pairing:['Pairing','45 player rows, 28 pairing events, four processor vectors PASS'],
    playerdata:['PlayerData','259 checks across 8 player clients PASS']
};
for(const [label,[name,sample]] of Object.entries(clients)){
    test('Simulator completes the '+name+' Unity comparison',()=>{
        const proof=requireComparison(json('Validation/simulator/'+label+'.json'),label,label);
        const script=readFileSync('Validation/Interop/'+name+'Trace.js','utf8');
        assert(script.includes(sample));
        assert.equal(proof.checkpoints.filter(line=>line.endsWith(' | '+sample)).length,1);
        assert.equal(proof.usage.emittedMethods,proof.methods);
        assert(proof.usage.entered>0&&proof.usage.entered<=proof.methods);
        assert(proof.usage.reached>0&&proof.usage.reached<=proof.usage.slots);
    });
}
