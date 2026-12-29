import {pairedValues} from './paired-values.mjs';

const sections=Array.from({length:8},(_,i)=>[
    ['Reflection '+(i+1),75],['Source '+(i+1),52]
]).flat().concat(Array.from({length:8},(_,i)=>['Sky '+(i+1),i===7?242:71]));

export const {capture:captureWaterline,verify:verifyWaterline,checkLayout}=pairedValues({
    title:'Waterline',stages:sections,checks:153,methods:18,
    sources:['Players/Waterline/Runtime/WaterlineTrial.cs','Players/Waterline/Editor/WaterlineExport.cs','Players/Waterline/Editor/WaterProfile.cs'],
    accept:(a,b,i,k)=>{
        if(i>=16){
            if(k<9||k>=62)return k===7||(k>=62&&(k-62)%9===7)?Math.abs(a-b)<.00015:a===b;
            if(k>=41)return Math.abs(a-b)<=1/255;
            return k===9||k===40?a===b:Math.abs(a-b)<.00015+.000003*Math.abs(a);
        }
        if(i%2===1&&k>=40&&k<49)return Math.abs(a-b)<=1/255;
        if(i%2===0?(k>=62&&k!==72):(k>=38&&k!==50))return a===b;
        return Math.abs(a-b)<.00015+.000003*Math.abs(a);
    }
});
