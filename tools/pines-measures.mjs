import {pairedValues} from './paired-values.mjs';

// Each stage contains four complete actor samples and the live token count.
export const {capture:capturePines,verify:verifyPines,checkLayout}=pairedValues({
    title:'Pines',stages:Array.from({length:40},(_,i)=>['Frames '+(4*i+1)+'–'+(4*i+4),4*30+2]),
    checks:324,methods:575,calls:582,
    sources:['Players/Pines/Runtime/PinesTrial.cs','Players/Pines/Editor/PinesExport.cs'],
    accept:(a,b,_section,i)=>{
        const field=i%30;
        if(i>=120||field>=9&&field<=14||field===16||field===17||field>=23&&field<=25)return a===b;
        if(field===18)return Math.abs(a-b)<.0005;
        if(field>=19&&field<=22)return Math.abs(a-b)<.002;
        return Math.abs(a-b)<.001;
    }
});
