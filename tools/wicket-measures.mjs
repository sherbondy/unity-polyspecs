import {pairedValues} from './paired-values.mjs';

export const {capture:captureWicket,verify:verifyWicket,checkLayout}=pairedValues({
    title:'Wicket',stages:[
        ['Second sprite boundary',88],
        ['One second boundary',88],
        ['Final sprite boundary',88],
        ['30 Hz timeline',759],
        ['48 Hz timeline',759],
        ['Uneven timeline',759],
        ['First seek',121],
        ['Middle seek',121],
        ['Last seek',121],
        ['Half step into 30 Hz',462],
        ['Per-key float seek boundaries',420],
        ['16 frames at 24 Hz',316],
        ['16 frames at 8 Hz',316],
        ['32 frames at 24 Hz',652],
        ['12 frames at 24 Hz',232],
        ['15 frames at 15 Hz',295],
        ['24 frames at 30 Hz',484],
        ['20 frames at 12 Hz',400],
        ['23 frames at 29 Hz',463]
    ],
    checks:1470,methods:13,calls:43,
    sources:['Players/Wicket/Runtime/WicketTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
