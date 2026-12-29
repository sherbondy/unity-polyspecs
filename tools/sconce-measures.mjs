import {pairedValues} from './paired-values.mjs';

export const {capture:captureSconce,verify:verifySconce,checkLayout}=pairedValues({
    title:'Sconce',stages:[
        ['Settings and clone ownership',64],
        ['Displayed pose 1',29],
        ['Displayed pose 2',29],
        ['Displayed pose 3',29],
        ['Displayed pose 4',29],
        ['Displayed pose 5',29],
        ['Displayed pose 6',29],
        ['Displayed pose 7',29],
        ['Displayed pose 8',29],
        ['Displayed pose 9',29],
        ['Displayed pose 10',29],
        ['Displayed pose 11',29],
        ['Displayed pose 12',29],
        ['Displayed pose 13',29],
        ['Displayed pose 14',29],
        ['Displayed pose 15',29],
        ['Displayed pose 16',29],
        ['Displayed pose 17',29],
        ['Displayed pose 18',29],
        ['Displayed pose 19',29],
        ['Displayed pose 20',29],
        ['Displayed pose 21',29],
        ['Displayed pose 22',29],
        ['Displayed pose 23',29],
        ['Displayed pose 24',29],
        ['Displayed pose 25',29],
        ['Displayed pose 26',29],
        ['Displayed pose 27',29],
        ['Displayed pose 28',29]
    ],
    checks:59,methods:14,calls:59,
    sources:['Players/Sconce/Runtime/SconceTrial.cs'],
    accept:(a,b)=>Math.abs(a-b)<=.00015
});
