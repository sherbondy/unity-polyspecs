import test from 'node:test';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareTrace,panelPages,atlasStreams} from '../tools/package-traces.mjs';
import {catalog} from '../tools/package-survey.mjs';
import {extraProjects} from '../tools/project-environments.mjs';
import {verifyProject} from '../tools/project-traces.mjs';
import {gameScenes,librarySurvey,results,verifyInputs} from '../tools/packages-67.mjs';
const read=path=>JSON.parse(readFileSync('Validation/unity67-library/'+path+'.json'));
const inputs=read('imports');
const refs=read('references');

test('the same publisher sources drive all 85 comparisons in Unity 6.7',()=>{
    const report=librarySurvey();
    assert.deepEqual(report,read('results'));
    const {unity,sources}=verifyInputs(inputs);
    assert.match(unity,/^6000\.7\./);
    assert.equal(report.unity,unity);
    for(const lane of [report.editor,report.player]){
        assert.deepEqual(lane.rows.map(t=>t.id),catalog().map(t=>t.id));
        assert.deepEqual(lane.supplement.map(t=>t.id),extraProjects.map(t=>t.id));
        assert.deepEqual(lane.groups.map(t=>t.total),[48,5,31]);
        assert.equal(lane.totals.total,84);
        for(const row of [...lane.rows,...lane.supplement]){
            assert.equal(row.sourceSha256,sources.get(row.id));
            if(!row.frames){
                assert(!row.matched&&(row.unavailable||row.blocked));
                continue;
            }
            assert.deepEqual(row.frames.map(t=>t.frame),[1,15,30,45,60]);
            assert(row.bytes>0&&row.bytes<=25000000);
            if(row.library==='TextMesh Pro'){
                assert(row.meshes);
                assert.equal(row.matched,row.meshesMatched&&row.motionMatched);
            }
        }
    }
    assert.equal(report.clients.length,27);
    assert.equal(report.clients.reduce((s,row)=>s+row.checks,0),2627);
    assert.equal(report.clients.reduce((s,row)=>s+row.count,0),23791);
    assert(report.clients.every(item=>item.metrics.dependencyEntered>0));
    const flight=report.clients.find(item=>item.id==='flight');
    assert.equal(flight.count,1200);
    assert(flight.metrics.max<=.002);
    const evidence=JSON.stringify([inputs,refs,report]);
    assert.doesNotMatch(evidence,/\/Users\/|\/home\/|Assets\/|\.unitypackage|\.work\//);
});

test('declaration counts agree with the exact signed library set, inventory and tools',()=>{
    execFileSync('python3',['-B','tools/library-declarations67.py']);
    const data=read('declarations');
    assert.equal(Object.keys(data.packages).length,194);
    assert(data.unique.clients>0&&data.unique.editor>0&&data.unique.player>0);
    assert(data.unique.compiled>data.unique.observed&&data.unique.unseen>0);
});

test('the import inventory detects missing sources, modified code and incompatible package versions',()=>{
    for(const mutate of [
        p=>p.verifier='0'.repeat(64),
        p=>p.hdrp.unity='6000.2.6f2',
        p=>p.hdrp.version='17.2.0',
        p=>p.primary.packages.UniTask.commit='0'.repeat(40),
        p=>p.primary.packages['Damage Numbers Pro'].changed['.cs']=1,
        p=>delete p.primary.packages['Final IK'].scenes.carry,
        p=>p.hdrp.packages['TextMesh Pro'].scenes.tmp28='0'.repeat(64),
        p=>p.primary.packages['Final IK'].retiredEditorFiles=3,
        p=>p.primary.packages.DOTween.files--
    ]){
        const copy=structuredClone(inputs);
        mutate(copy);
        assert.throws(()=>verifyInputs(copy),undefined,String(mutate));
    }
});

test('a prepared player binds the ordered scene list including scenes excluded from an individual Lens',()=>{
    const {sources}=verifyInputs(inputs);
    const game=gameScenes('primary',sources,refs.unavailable);
    const example=read('simulator/render-tmp13');
    verifyProject(example);
    assert.equal(example.playback.preparedSceneCount,game.preparedSceneCount);
    assert.equal(example.playback.preparedSha256,game.preparedSha256);
    assert.notEqual(game.preparedSha256,gameScenes('hdrp',sources,refs.unavailable).preparedSha256);
    sources.set('ccd','a'.repeat(64));
    assert.notEqual(game.preparedSha256,gameScenes('primary',sources,refs.unavailable).preparedSha256);
    for(const mutate of [
        t=>delete t.preparedSceneCount,t=>t.preparedSceneCount=0,t=>t.preparedSceneCount--,
        t=>delete t.preparedSha256,t=>t.preparedSha256='a'.repeat(64),
        t=>t.probeSha256=refs.editorProbe,t=>t.lens.playerPrepared=false
    ]){
        const copy=structuredClone(example);
        mutate(copy.playback);
        assert.throws(()=>verifyProject(copy),undefined,String(mutate));
    }
});

test('a missing player, a build error and a numeric disagreement each count against the fixed total',()=>{
    const sample=[{blocked:{PS200:1}},{unavailable:'x'},{frames:[{}],id:'scene'},{frames:[{}],matched:true}];
    assert.deepEqual(results(sample),{matched:1,total:4,percent:25,ran:2,blocked:1,unavailable:1,
        motion:0,geometry:0,different:['scene']});
    assert.throws(()=>results([...sample,{}]));
    assert.throws(()=>results([{frames:[{}],blocked:{PS200:1}}]));
});

test('the first TMP material is checked independently of the two recorded traces',()=>{
    const proof=read('simulator/pkg-panels');
    const page=proof.comparison.panelFont;
    assert.equal(compareTrace('panels',proof).max,0);
    const key=page.alphabet.indexOf('J');
    assert(key>=0);
    page.pages[key]=page.pages[key]===0?1:0;
    assert.throws(()=>compareTrace('panels',proof));
    page.pages[key]=undefined;
    assert.throws(()=>compareTrace('panels',proof));
    delete proof.comparison.panelFont;
    assert.throws(()=>compareTrace('panels',proof));
});

test('every glyph keeps its own texture and UVs when the order of the six materials changes',()=>{
    const proof=read('simulator/pkg-atlas');
    const metrics=compareTrace('atlas',proof);
    assert.deepEqual(metrics.pages,{before:[0,1,2,3],after:[0,3,4,5,2,1],glyphs:35,quads:110});
    const buffer=Buffer.from(proof.comparison.simulator,'base64');
    const values=Array.from({length:buffer.length/4},(_,i)=>buffer.readFloatLE(i*4));
    // Check independent invariants even if two recordings were equally wrong.
    for(const change of [x=>x[0]--,x=>x[2]=0,x=>x[3]=x[33],x=>x[5]++,x=>x[6]+=4,
        x=>x[9]+=.01,x=>x[27]++,x=>x.pop(),x=>x.push(0)]){
        const copy=values.slice();
        change(copy);
        assert.throws(()=>atlasStreams(copy),undefined,String(change));
    }
});

test('two atlas pages can coexist in short numeric labels',()=>{
    const alphabet='0123456789ACJLOPacdeilnoprstxy';
    const font={
        m_AtlasTextures:[{},{}],m_AtlasTextureIndex:1,
        m_CharacterTable:Array.from(alphabet,(s,i)=>({m_Unicode:s.charCodeAt(0),m_GlyphIndex:50+i})),
        m_GlyphTable:Array.from(alphabet,(s,i)=>({m_Index:50+i,m_AtlasIndex:i%2})).reverse()
    };
    const assets=[
        {type:'TMPro.TMP_Settings',fields:{m_defaultFontAsset:{$asset:1}}},
        {type:'TMPro.TMP_FontAsset',fields:font}
    ];
    assert.deepEqual(panelPages(assets),{alphabet,count:2,pages:Array.from(alphabet,(_,i)=>i%2)});
    font.m_GlyphTable.pop();
    assert.throws(()=>panelPages(assets),/Missing panel glyph/);
});
