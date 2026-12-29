import {pairedValues} from './paired-values.mjs';

export const {capture:captureSonar,verify:verifySonar,checkLayout}=pairedValues({
    title:'Sonar',stages:[
        ['Rays',477],
        ['Line segments',366],
        ['Circular sweeps',477],
        ['Rotated box sweeps',477],
        ['Capsule sweeps',477],
        ['Point overlaps',36],
        ['Disc overlaps',54],
        ['Corner overlaps',54],
        ['Oriented overlaps',54],
        ['Horizontal capsule overlaps',54],
        ['Camera and depth intersections',146],
        ['Normals, layers, depth and sensors',244],
        ['Sweeps from inside and beside surfaces',826],
        ['Parallel support faces',1080]
    ],
    checks:961,methods:34,calls:309,
    sources:['Players/Sonar/Runtime/SonarTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.0001
});
