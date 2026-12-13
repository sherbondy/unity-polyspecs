import test from 'node:test';
import assert from 'node:assert/strict';
import {names,recordedSheets,replaySheets} from '../tools/compare-sheets.mjs';
import {play,polyMath} from '../tools/runtime.mjs';

test('Six billboard variants reproduce all 288 BakeMesh poses on the Simulator and six portable schedules',()=>{
    const known=recordedSheets();
    assert.deepEqual(known.perMode.map(m=>m.name),names);
    for(const hz of [15,24,30,60,90,120]){
        const {points}=replaySheets(hz);
        for(let i=0;i<points.length;i++){
            for(let k=0;k<12;k++){
                const native=known.simulator[i][k];
                assert(Math.abs(native-points[i][k])<1e-6);
            }
        }
    }
});

test('Stretch handles stationary, nearly stationary and view-parallel motion with finite geometry',()=>{
    const a=play('../Validation/Fixtures/sheets');
    const {v}=polyMath(),s=a.state;
    a.tick();
    for(const name of names.slice(3)){
        const n=s.find(name);
        for(const velocity of [v(),v(0,0,1),v(1e-15,0,0),v(0,0,-.25)]){
            n.fx.items[0].total=velocity;
            const group=s.particles.geometry(n).values().next().value;
            if(group){
                assert.equal(group.vertices.length,48);
                assert(group.vertices.every(Number.isFinite));
            }
        }
    }
});
