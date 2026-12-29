import {pairedValues} from './paired-values.mjs';

// Check every gameplay frame of the original level. Each reported position
// is an independent Unity measurement in world units.
export const {capture:captureCrosswire,verify:verifyCrosswire,checkLayout}=pairedValues({
    title:'Crosswire',stages:Array.from({length:30},(_,i)=>['Frames '+(5*i+1)+'–'+(5*i+5),5*16]),
    checks:153,methods:31,
    sources:['Players/Crosswire/Runtime/CrosswireTrial.cs','Players/Crosswire/Runtime/CrosswireControl.cs',
        'Players/Crosswire/Editor/CrosswireExport.cs'],
    accept:(a,b,_section,i)=>{
        const field=i%16;
        return field>=7&&field<=10 ? Math.abs(a-b)<=.01 : a===b;
    }
});
