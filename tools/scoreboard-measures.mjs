import {pairedValues} from './paired-values.mjs';

const stages=[['Single label',84],
    ...Array.from({length:42},(_,i)=>['Label batch '+(i+1),168]),
    ...Array.from({length:64},(_,i)=>['Roster '+(i+1),6]),
    ['Managed and native copies',90],['Ring queue',18]
];

export const {capture:captureScoreboard,verify:verifyScoreboard,checkLayout}=pairedValues({
    title:'Scoreboard',stages,checks:568,methods:410,
    sources:['Players/Scoreboard/Runtime/ScoreboardTrial.cs','../tools/score-cases.py','Players/Scoreboard/Editor/ScoreboardExport.cs'],
    accept:(a,b)=>a===b
});
