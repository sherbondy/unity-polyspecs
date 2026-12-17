import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyEnvironment,extraProjects,projectLab} from '../tools/project-environments.mjs';
import {catalog,sceneResult} from '../tools/package-survey.mjs';

const read=path=>JSON.parse(readFileSync(path,'utf8'));
const source=read('Validation/Packages/environments.json');

test('the HDRP lab has a matching pair of original scene records for every configured scene',()=>{
    const profiles=verifyEnvironment(source);
    const entries=[...catalog(),...extraProjects];
    assert.equal(entries.length,new Set(entries.map(row=>row.id)).size);
    for(const [id,profile] of profiles){
        assert.equal(profile.pipeline,'HDRP');
        assert.match(projectLab(id),/HighDefinition\/\.work\/CompatLab\/$/);
        const entry=entries.find(row=>row.id===id);
        assert(entry);
        for(const runner of ['source','render']){
            const report=read('Validation/simulator/'+runner+'-'+entry.id+'.json');
            const row=sceneResult({...entry,...profile},report,runner);
            assert(row.positions.compared>0&&row.pipelineComponents>0);
            assert(row.diagnostics.PS103>0,'verify any change in supported shaders');
            assert(row.diagnostics.PS447>0,'flag missing HDRP output even when profile data matches');
        }
    }
    assert(!projectLab('tmp24urp').includes('HighDefinition'));
    assert(!catalog().some(row=>extraProjects.some(e=>e.id===row.id)));
});

test('a wrong pipeline, missing components, reused packages and unmatched scene hashes fail validation',()=>{
    for(const change of [
        x=>x.scenes.pop(),x=>x.scenes.push(x.scenes[0]),x=>x.asset='',
        x=>x.package='com.unity.render-pipelines.universal',x=>x.unity='unknown',x=>x.probeSha256='',
        x=>x.scenes[1].source='a'.repeat(64),x=>x.scenes[0].missing=1,
        x=>x.scenes[0].pipelineComponents=0,x=>x.scenes[0].components=0
    ]){
        const data=structuredClone(source);
        change(data);
        assert.throws(()=>verifyEnvironment(data));
    }
    assert.throws(()=>verifyEnvironment(source,path=>{
        const p=read(path);
        if(path.includes('render-'))p.packageSha256=read(path.replace('render-','source-')).packageSha256;
        return p;
    }));
});
