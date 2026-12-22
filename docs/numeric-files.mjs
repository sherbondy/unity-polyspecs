// Only publish results from authenticated pairs. The two raw recordings
// remain separate all the way to the last numeric value, including -0.
import {gzipSync,gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lattice,verifyLattice} from '../tools/lattice-measures.mjs';
import {compass,verifyCompass} from '../tools/compass-measures.mjs';

const literal=n=>Object.is(n,-0)?'-0':Number.isFinite(n)?n:String(n);
const batch=384;

export function numericFiles(write,read=file=>readFileSync('Validation/'+file)){
    const {modules}=JSON.parse(read('engine-api67.json'));
    const catalog={batch,types:{}};
    for(const [id,suite,verify] of [['lattice',lattice,verifyLattice],['compass',compass,verifyCompass]]){
        const proof=JSON.parse(read('simulator/'+id+'.json'));
        const probes=suite.src.split('\n').filter(s=>s.startsWith('        { ')&&s.endsWith(' End(); }'));
        const entries=suite.pages.flat();
        assert.equal(probes.length,entries.length);
        const samples=new Map(entries.map((e,i)=>[e,[
            e.type+'::'+e.signature,probes[i].slice(10,-9).trim(),[]
        ]]));
        const {values,inputs,exact,calls}=verify(proof,read(id+'.bin.gz'),(e,j,a,b)=>{
            const row=samples.get(e)[2];
            assert.equal(j,row.length);
            row.push([a.map(literal),b.map(literal)]);
        });
        let observed=0,equal=0,count=0;
        const pairs=new Map();
        for(const data of samples.values()){
            assert.equal(data[2].length,inputs);
            for(const [a,b] of data[2]){
                count++;observed+=a.length;
                equal+=a.filter((n,i)=>n===b[i]).length;
            }
            pairs.set(data[0],data);
        }
        assert.deepEqual([observed,equal,count],[values,exact,calls]);
        assert.equal(pairs.size,entries.length);
        // Use the same overload order as the API search index. A change to
        // the inventory requires a new capture for the affected types.
        const types=new Set(entries.map(e=>e.type)),rows=[];
        for(const pool of Object.values(modules))for(const [type,methods] of Object.entries(pool)){
            if(!types.has(type))continue;
            assert(!catalog.types[type]);
            catalog.types[type]=[id,rows.length];
            for(const [method] of methods){
                const key=type+'::'+method;
                assert(pairs.has(key),key);
                rows.push(pairs.get(key));
                pairs.delete(key);
            }
        }
        assert.equal(pairs.size,0);
        const version=proof.comparison.captureSha256.slice(0,16);
        catalog[id]={inputs,calls,exact,values,length:rows.length,version};
        const prefix='reports/values/'+id+'-'+version;
        for(let i=0;i<rows.length;i+=batch){
            const part=JSON.stringify(rows.slice(i,i+batch));
            const packed=gzipSync(part,{level:9});
            assert.equal(gunzipSync(packed).toString(),part);
            write(prefix+'-'+i/batch+'.bin',packed);
        }
        write(prefix+'.cs.txt',suite.src);
    }
    return catalog;
}
