// Require the same fixed-step schedule in every run and reproducible
// states within each solver. Different arithmetic can give different
// digests across solvers. Unity pose comparisons are a separate check.
import assert from 'node:assert/strict';

export function summarizePlanar(pairs){
    assert.equal(pairs.length,5);
    const median=v=>v.sort((a,b)=>a-b)[2];
    const sum=a=>a.reduce((x,y)=>x+y,0);
    const result={};
    for(const mode of ['script','native']){
        const rows=pairs.map(r=>r[mode]);
        for(const row of rows){
            assert.equal(row.times.length,10);
            assert(row.times.every(t=>Number.isFinite(t)&&t>0));
            assert.match(row.digest,/^[0-9a-f]{64}$/);
            assert.equal(row.digest,rows[0].digest);
            assert.deepEqual(row.steps,[2,4,6,7,9,11,12,14,16,17]);
        }
        const sampled=rows.flatMap(v=>v.times.slice(1)).sort((a,b)=>a-b);
        result[mode]={
            firstMs:median(rows.map(v=>v.times[0])),
            totalMs:median(rows.map(v=>sum(v.times))),
            meanAfterFirstMs:median(rows.map(v=>sum(v.times.slice(1))/9)),
            p95AfterFirstMs:sampled[Math.ceil(sampled.length*.95)-1],
            maximumMs:Math.max(...rows.flatMap(v=>v.times))
        };
    }
    result.totalSpeedup=result.script.totalMs/result.native.totalMs;
    result.afterFirstSpeedup=result.script.meanAfterFirstMs/result.native.meanAfterFirstMs;
    return result;
}
