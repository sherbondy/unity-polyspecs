import {pairedValues} from './paired-values.mjs';

export const {capture:captureSwitchback,verify:verifySwitchback,checkLayout}=pairedValues({
    title:'Switchback',stages:Array.from({length:60},(_,i)=>['Tick '+(i+1),85]),
    checks:79,methods:26,
    sources:['Players/Switchback/Runtime/SwitchbackTrial.cs','Players/Switchback/Editor/SwitchbackExport.cs'],
    accept:(a,b,_section,i)=>{
        if(i===0)return a===b;
        const field=(i-1)%6;
        if(field===2||field===5)return Math.abs(a-b)<.1;
        return Math.abs(a-b)<.001;
    }
});
