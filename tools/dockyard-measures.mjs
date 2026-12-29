import {pairedValues} from './paired-values.mjs';

export const {capture:captureDockyard,verify:verifyDockyard,checkLayout}=pairedValues({
    title:'Dockyard',stages:[
        ['Corners and offsets',136],
        ['Move and resize edges',336],
        ['Keep a pivot fixed',278],
        ['Place inside a panel',264],
        ['Reject incompatible planes',176],
        ['Driven properties and child messages',13]
    ],checks:80,methods:14,
    sources:['Players/Dockyard/Runtime/DockyardTrial.cs','Players/Dockyard/Editor/DockyardExport.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.001
});
