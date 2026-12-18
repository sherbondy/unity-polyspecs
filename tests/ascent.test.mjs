import test from 'node:test';
import assert from 'node:assert/strict';
import {ascentMeasurements} from '../tools/ascent-evidence.mjs';

// Sanitized events from a deliberately stopped Simulator run. This is a
// negative fixture only. It must never count toward platformer parity.
const partial=[
    "view menu 18 1024x768 range 35..230 mean 111 hash 745053604 camera 2",
    "released Start 34",
    "Level1 90 player 564 camera 559 objects 19712",
    "checkpoint 1 at 90",
    "view start 94 1024x768 range 30..228 mean 142 hash 1816454021 camera 559",
    "frame 150 after 93583ms",
    "fall 162",
    "respawn 289 error 0.307",
    "frame 300 after 188392ms",
    "point 0 at 303",
    "point 5 at 343",
    "checkpoint 2 at 373",
    "staff 384",
    "point 10 at 397",
    "view climb 400 1024x768 range 30..229 mean 139 hash -898992443 camera 559",
    "combo 412",
    "frame 450 after 356827ms",
    "checkpoint 3 at 470",
    "point 15 at 477",
    "point 20 at 541",
    "frame 600 after 582646ms",
    "point 25 at 639",
    "checkpoint 4 at 724",
    "point 30 at 729",
    "frame 750 after 811065ms",
    "point 35 at 843",
    "checkpoint 5 at 857"
];

test('reaching five checkpoints without the level transition is incomplete',()=>{
    assert.equal(partial.at(-1),'checkpoint 5 at 857');
    assert.throws(()=>ascentMeasurements(partial),/Incomplete level transition/);
    assert.throws(()=>ascentMeasurements([...partial,'Start, checkpoints, respawn, three switches, Level2 movement PASS']),/Unknown game event/);
    assert.throws(()=>ascentMeasurements([...partial,'switch 2 at 890']),assert.AssertionError);
    assert.throws(()=>ascentMeasurements([...partial,'switch 1 at 814']),/Event order/);
    assert.throws(()=>ascentMeasurements([...partial,partial.at(-1)]),assert.AssertionError);
});

test('the measured 300-frame window uses wall time, independent of the game clock',()=>{
    const samples=partial.map(e=>/^frame (\d+) after (\d+)ms$/.exec(e)).filter(Boolean);
    const [a,b]=[samples[2],samples[4]];
    assert.equal(b[1]-a[1],300);
    assert.equal(b[2]-a[2],454238);
    assert.equal(((b[1]-a[1])*1000/(b[2]-a[2])).toFixed(2),'0.66');
});
