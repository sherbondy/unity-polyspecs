import {pairedValues} from './paired-values.mjs';

// One section holds four consecutive frames, with no decimation.
export const {capture:captureRidgeline,verify:verifyRidgeline,checkLayout}=pairedValues({
    title:'Ridgeline',stages:Array.from({length:60},(_,i)=>['Frames '+(4*i+1)+'–'+(4*i+4),4*58]),
    checks:493,methods:20,
    sources:['Players/Ridgeline/Runtime/RidgelineTrial.cs','Players/Ridgeline/Runtime/RidgelineInput.cs',
        'Players/Ridgeline/Editor/RidgelineExport.cs'],
    accept:(a,b,_section,i)=>{
        const field=i%58;
        if(field===0||field>=11&&field<=13||field===27||field===28||field>=31&&field<=33)return a===b;
        if(field===1)return Math.abs(a-b)<.000001;
        if(field>=8&&field<=10)return Math.abs(a-b)<.05;
        if(field===29)return Math.abs(a-b)<.015;
        return Math.abs(a-b)<.02;
    }
});
