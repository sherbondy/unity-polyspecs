import {pairedValues} from './paired-values.mjs';

const stages=["Rail","Trolley 1","Trolley 2","Trolley 3","Trolley 4","Trolley 5","Trolley 6","Trolley 7","Trolley 8","Trolley 9","Trolley 10","Trolley 11","Trolley 12","Trolley 13","Trolley 14","Trolley 15","Trolley 16","Trolley 17","Trolley 18","Trolley 19","Trolley 20","Trolley 21","Trolley 22","Trolley 23","Trolley 24","Assemble","Wrist 1","Wrist 2","Wrist 3","Wrist 4","Wrist 5","Wrist 6","Wrist 7","Wrist 8","Wrist 9","Wrist 10","Wrist 11"];
const sizes=[76,54,54,54,54,54,54,54,54,123,54,54,54,54,54,54,114,54,54,54,54,54,54,54,114,268,65,65,65,65,339,65,65,65,65,65,355];

export const {capture:captureHoist,verify:verifyHoist}=pairedValues({
    title:'Hoist',stages:stages.map((name,i)=>[name,sizes[i]]),checks:96,methods:16,
    sources:['Runtime/HoistTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=1e-5*Math.max(1,Math.abs(a))
});
