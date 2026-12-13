import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const {v,ar}=polyMath();
const path='../Validation/Fixtures/layouts';
test('Unity Grid, GridLayout and transform matrices on all 24 cell layout and axis combinations',()=>{
    const {tick,state:s}=play(path);
    const refs=JSON.parse(readFileSync(new URL(path+'/reference.json',import.meta.url)));
    assert.equal(refs.length,24);
    tick();
    let count=0;
    const misses=new Map();
    for(const ref of refs){
        const n=s.find(ref.node),g=n.grid,probe=n.scripts[0];
        const call=(method,...args)=>s.call('GridLayout',method,g,args);
        function compare(row,key,actual){
            count++;
            const wanted=row[key],value=ar(actual),error=Math.max(...wanted.map((x,i)=>Math.abs(x-value[i])));
            if(error<=.000035)return;
            const label=ref.node.split(' ')[0]+' '+key;
            const miss=misses.get(label)||{count:0,example:{node:ref.node,p:row.p,wanted,value}};
            miss.count++;misses.set(label,miss);
        }
        for(const key of ['center','cell','point','inverse'])compare(ref,key,probe[key]);
        for(const row of ref.values){
            const p=v(...row.p),k=v(...row.k);
            compare(row,'local',call('CellToLocalInterpolated',p));
            compare(row,'world',call('CellToWorld',k));
            compare(row,'pivot',call('GetCellCenterLocal',k));
            compare(row,'coord',call('WorldToCell',p));
            compare(row,'integer',call('LocalToCell',p));
            compare(row,'fraction',call('LocalToCellInterpolated',p));
            const cell=call('GetBoundsLocal',k),region=call('GetBoundsLocal',k,v(2,3,4));
            compare(row,'min',cell.min);compare(row,'max',cell.max);
            compare(row,'region',region.center);compare(row,'size',region.size);
            const ordered=s.call('Grid','Swizzle',null,[g.cellSwizzle,p]);
            assert.deepEqual(ar(s.call('Grid','InverseSwizzle',null,[g.cellSwizzle,ordered])),ar(p));
        }
    }
    assert.equal(count,6576);
    assert.equal(misses.size,0,JSON.stringify(Object.fromEntries(misses)));
});
