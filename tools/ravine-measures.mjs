import {pairedValues} from './paired-values.mjs';

export const {capture:captureRavine,verify:verifyRavine,checkLayout}=pairedValues({
    title:'Ravine',stages:[['Worker isolation',25],['West heights',2813],['Smooth terrain',1157],
        ['East heights',2813],['Faceted terrain',1157]],checks:32,methods:20,
    sources:['Players/Ravine/Runtime/RavineTrial.cs','Players/Ravine/Editor/RavineExport.cs'],
    accept:(a,b,section,i)=>{
        if(section===0||i<2)return a===b;
        if(section%2)return Math.abs(a-b)<.001;
        if(i<5||(i-5)%9===8)return a===b;
        return Math.abs(a-b)<.001;
    }
});
