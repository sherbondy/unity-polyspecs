// Compare numeric observations from the same C# client, including the
// original package implementation, in two independent runtimes. Keep the
// dependency sources, scenes, prefabs and generated executable private.
import {readFileSync,realpathSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import assert from 'node:assert/strict';
import {requireComparison} from './simulator-receipt.mjs';
import {fileURLToPath} from 'node:url';
import {captureInk,verifyInk} from './glyph-pixels.mjs';

const cases={
    reach:{name:'Reach',checks:351,count:2240,prefix:'RootMotion.FinalIK.',owner:'Assembly-CSharp-firstpass',tolerance:.004},
    timeline:{name:'Timeline',checks:17,count:1206,prefix:'DG.Tweening.',owner:'DOTween',tolerance:.002},
    async:{name:'Async',checks:18,count:10,prefix:'Cysharp.Threading.Tasks.',owner:'UniTask',tolerance:0},
    letter:{name:'Letter',checks:97,count:256,prefix:'TMPro.',owner:'Unity.TextMeshPro',tolerance:.0001},
    numbers:{name:'Numbers',checks:134,count:968,prefix:'DamageNumbersPro.',owner:'DamageNumbersPro',tolerance:.0001}
};
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const read=path=>JSON.parse(readFileSync(path,'utf8'));
function pack(values){
    const raw=Buffer.alloc(values.length*4);
    values.forEach((n,i)=>{assert(Number.isFinite(n));raw.writeFloatLE(n,i*4)});
    return raw.toString('base64');
}
function unpack(data,count){
    const bytes=Buffer.from(data,'base64');
    assert.equal(bytes.toString('base64'),data);
    assert.equal(bytes.length,count*4);
    const values=Array.from({length:count},(_,i)=>bytes.readFloatLE(i*4));
    assert(values.every(Number.isFinite));
    return values;
}
export function compareTrace(id,proof){
    const test=cases[id],record=proof.comparison;
    assert(test&&record,'Incomplete comparison');
    requireComparison(proof,'pkg-'+id,'pkg'+id);
    assert.equal(record.clientSha256,hash('Validation/Packages/Runtime/'+test.name+'Trial.cs'));
    assert.equal(record.harnessSha256,hash('Validation/Packages/Runtime/PackageTrial.cs'));
    assert.equal(record.sceneSourceSha256,hash('Validation/Editor/PackageScenes.cs'));
    assert.equal(record.observerSha256,hash('Validation/Interop/PackageTrace.js'));
    assert(record.dependencyMethods>0&&record.dependencyMethods<=proof.methods&&record.owner===test.owner);
    assert(proof.checkpoints.includes('Package '+test.name+'Trial | '+test.checks+' checks, '+test.count+' measurements sampled'));
    assert.equal(record.checks,test.checks);assert.equal(record.count,test.count);
    const expected=unpack(record.playMode,test.count),actual=unpack(record.simulator,test.count);
    assert(new Set(expected).size>=3,'Constant reference');
    const errors=expected.map((v,i)=>Math.abs(v-actual[i]));
    const max=Math.max(...errors),metrics={max};
    assert(max<=test.tolerance,'Difference '+max+' exceeds '+test.tolerance+' at sample '+errors.indexOf(max));
    if(id==='reach'){
        assert(new Set(expected).size>500);
        function distance(offset){return Math.hypot(...errors.slice(offset,offset+3))}
        metrics.solvers=['FABRIK','CCD'].map((solver,n)=>{
            let meters=0,degrees=0,goalError=0;
            for(let frame=0;frame<40;frame++){
                const k=frame*56+n*28;
                assert(distance(k)<1e-5);
                for(let j=0;j<4;j++){
                    const index=k+j*6+3;
                    meters=Math.max(meters,distance(index));
                    const d=distance(index+3);
                    degrees=Math.max(degrees,2*Math.asin(d/2)*180/Math.PI);
                }
                goalError=Math.max(goalError,errors[k+27]);
            }
            assert(meters<=.001&&degrees<=.25&&goalError<=.0005,'Pose drift in '+solver);
            return {solver,meters,degrees,goalError};
        });
    }
    if(id==='async')assert.deepEqual(actual,[7,4,5,8,1,23,0,200,1,404]);
    if(id==='timeline'){
        const normal=Array.from({length:80},(_,i)=>actual[i*15+13]);
        const late=normal.map((_,i)=>actual[i*15+14]);
        assert(new Set(normal).size>25&&new Set(late).size>40);
        assert(normal[79]===5&&late[79]===-3);
        assert.equal(new Set(normal.slice(10,18)).size,1);
    }
    if(id==='numbers'){
        assert(Number.isFinite(record.epoch)&&record.epoch>=0);
        // Mesh transform (metres), RectTransform (panel units) and both
        // normalized fade values are observed together on every LateUpdate.
        let meters=0,panel=0,opacity=0;
        for(const values of [expected,actual]){
            const curve=[];
            for(let frame=0;frame<120;frame++){
                const offset=8*frame+(frame<2?0:frame<5?4:5);
                curve.push(values.slice(offset,offset+8));
                meters=Math.max(meters,Math.hypot(...errors.slice(offset,offset+3)));
                panel=Math.max(panel,Math.hypot(...errors.slice(offset+3,offset+6)));
                opacity=Math.max(opacity,...errors.slice(offset+6,offset+8));
            }
            assert(new Set(curve.map(row=>row[0])).size>90&&new Set(curve.map(row=>row[4])).size>90,'Stationary popup');
            for(const channel of [6,7]){
                assert(curve[0][channel]===0&&curve[119][channel]>.99,'Incomplete fade');
                assert(new Set(curve.map(row=>row[channel])).size>=10);
            }
            // Gold has one world mesh and two UI text meshes.
            assert.deepEqual(values.slice(16,20),[56,125,1,2]);
            assert.equal(values[44],1);
            assert.deepEqual(values.slice(-3),[2,2,37]);
        }
        assert(meters<=.00001&&panel<=.0001&&opacity<=.00001);
        metrics.lifecycle={frames:162,animated:120,meters,panel,opacity};
    }
    if(id==='letter')metrics.ink=verifyInk(proof.ink);
    return metrics;
}

export function capturePackage(lines,proof,parent,report){
    const id=proof.label.slice(4),test=cases[id];
    const work=realpathSync('.work/CompatLab/Builds');
    assert(test&&dirname(realpathSync(parent))===work);
    assert.equal(readFileSync(resolve(work,'latest-pkg'+id+'.txt'),'utf8').trim(),realpathSync(parent));
    const ref=read(resolve(work,'reference-'+id+'.json'));
    assert.equal(ref.key,test.name);assert.equal(ref.unity,proof.unity);
    assert.equal(ref.observations.length,test.count);
    const rows=[],scene=read(resolve(parent,'scene.json'));
    const dependencyMethods=scene.symbols.filter(name=>name.startsWith(test.prefix)).length;
    assert(report.managedMethods?.[test.owner]>0,'Missing dependency method bodies');
    let size=0;
    for(const line of lines){
        const m=/^Package data (\d+) ([A-Za-z0-9+/]+=*)$/.exec(line);
        if(!m)continue;
        assert.equal(Number(m[1]),size);
        const raw=Buffer.from(m[2],'base64');
        assert.equal(raw.toString('base64'),m[2]);
        rows.push(raw);size+=raw.length;
    }
    assert.equal(size,test.count*4);
    proof.comparison={
        clientSha256:hash('Validation/Packages/Runtime/'+test.name+'Trial.cs'),
        harnessSha256:hash('Validation/Packages/Runtime/PackageTrial.cs'),
        sceneSourceSha256:hash('Validation/Editor/PackageScenes.cs'),
        observerSha256:hash('Validation/Interop/PackageTrace.js'),
        owner:test.owner,dependencyMethods,checks:ref.checks,count:size/4,epoch:ref.epoch,
        playMode:pack(ref.observations),simulator:Buffer.concat(rows).toString('base64')
    };
    if(id==='letter')proof.ink=captureInk(lines,work);
    proof.comparison.metrics=compareTrace(id,proof);
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
    for(const id of process.argv.slice(2)){
        assert(cases[id],'Unrecognized dependency check');
        const proof=read('Validation/simulator/pkg-'+id+'.json');
        const metrics=compareTrace(id,proof);
        assert.deepEqual(proof.comparison.metrics,metrics);
        console.log(id,proof.comparison.count,metrics);
    }
}
