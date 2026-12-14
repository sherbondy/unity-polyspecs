// Replay the exported C# against Unity Play Mode observations. Keep the
// path requests and pause timing identical to NavWalkChecks.StraightWalk.
import {readFileSync,writeFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {play} from './runtime.mjs';

export function navigationFixture(key){
    assert.ok(['walk','nav','crossing','bake','sources'].includes(key));
    const read=name=>readFileSync('Validation/Fixtures/'+key+'/'+name,'utf8');
    const json=read('scene.json');
    const program=runInNewContext('('+read('methods.js')+')',{}, {timeout:2500,contextCodeGeneration:{strings:false,wasm:false}});
    return {
        reference:JSON.parse(read('reference.json')),
        scene:()=>JSON.parse(json),
        create:(adapter={},doc=JSON.parse(json))=>play(null,new Map(),adapter,{doc,program})
    };
}

export function navigationMotion(){
    const {reference,create}=navigationFixture('walk');
    const {fields,scale,runs}=reference;
    assert.deepEqual(fields,['position','speed','desired','remaining','hasPath','pending','stopped','status','target','next','destination']);
    const maxima=fields.map(()=>0);
    let frames=0;
    for(const r of runs){
        const {state:s,script,doc,tick}=create();
        const g=script('WalkerProbe');
        const agent=(name,...args)=>s.call('AI.NavMeshAgent',name,g.walker,args);
        const observe=doc.symbols.indexOf(g.$type+'.Observe');
        assert.ok(observe>=0);
        for(const key of ['speed','radius','acceleration'])agent('set_'+key,r[key]);
        agent('set_stoppingDistance',r.stop);
        agent('set_autoBraking',r.autoBrake);
        agent('set_obstacleAvoidanceType',r.avoid?4:0);
        g.destination.x=Math.fround(g.walker.position.x+r.distance);
        assert.equal(r.frames.length%fields.length,0);
        for(let i=0;i<r.frames.length;i+=fields.length){
            const index=i/fields.length;
            tick(1,1/r.hz);
            if(index===r.pauseAt||index===r.resumeAt){
                agent('set_isStopped',+(index===r.pauseAt));
                s.run(observe,[g]);
            }
            for(let k=0;k<fields.length;k++){
                const discrete=k>=4&&k<=7;
                const target=r.frames[i+k]/(discrete?1:scale);
                const error=Math.abs(g.row[k]-target);
                assert.ok(discrete?error===0:error<.00003,
                    r.hz+' Hz frame '+index+' '+fields[k]+' got '+g.row[k]+' expected '+target);
                maxima[k]=Math.max(error,maxima[k]);
            }
            frames++;
        }
    }
    return {unity:reference.unity,runs:runs.length,frames,values:frames*fields.length,
        peak:Object.fromEntries(fields.map((k,i)=>[k,Number(maxima[i].toFixed(9))]))};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
    const summary=navigationMotion();
    console.log(summary);
    if(process.argv.includes('--write'))writeFileSync('Validation/navigation-motion.json',JSON.stringify(summary,null,2)+'\n');
}
