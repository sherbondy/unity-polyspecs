// Local pinned source projects only. Paths are never read from the network.
import assert from 'node:assert/strict';
import {readFileSync,realpathSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,sep} from 'node:path';
import {root} from './runtime.mjs';

export const project='Unity-Technologies/PhysicsExamples2D';
export const json=path=>JSON.parse(readFileSync(path,'utf8'));
export const pin=json(resolve(root,'Validation/projects.lock.json'))[project];
export const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');

export function local(name,type){
    assert(name==='Dynamics'||name==='Mechanisms');
    assert(['trials','behaviours','series'].includes(type));
    const lab=process.argv.includes('--unity67')?'.work/Unity67':'.work';
    const base=resolve(root,lab,name);
    assert.equal(realpathSync(base),base);
    const marker=resolve(base,'AgentScripts/source-pin.txt');
    assert(lstatSync(marker).isFile());
    assert.equal(readFileSync(marker,'utf8'),pin);
    const exports=resolve(base,'Builds');
    const dir=realpathSync(readFileSync(resolve(exports,'latest-'+type+'.txt'),'utf8').trim());
    const pattern={trials:'Trials',behaviours:'Behaviours',series:'Dynamics'}[type];
    assert(dir.startsWith(exports+sep+pattern+'-')&&/^[0-9a-f]{32}$/.test(dir.slice(exports.length+pattern.length+2)));
    return dir;
}
export function capture(dir){
    const rows=json(resolve(dir,'trials.json'));
    assert.equal(rows.length,94);
    assert.equal(new Set(rows.map(row=>row.name)).size,94);
    for(const {name,status} of rows){
        assert(/^[A-Za-z0-9_ ()-]+$/.test(name),name);
        if(status!=='no-dynamic'){
            const folder=resolve(dir,name);
            assert.equal(realpathSync(folder),folder);
        }
    }
    return rows;
}
