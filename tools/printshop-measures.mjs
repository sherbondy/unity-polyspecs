import {pairedValues} from './paired-values.mjs';

const names=['Texture','Twice the resolution','Left eye','Render texture','ReadPixels',
    'PNG','Double-size PNG','Left eye PNG'];

export const {capture:capturePrintshop,verify:verifyPrintshop,checkLayout}=pairedValues({
    title:'Printshop',stages:names.map(n=>[n,17]),checks:63,methods:6,
    sources:['Players/Printshop/Runtime/PrintshopTrial.cs','Players/Printshop/Editor/PrintshopExport.cs'],
    accept:(a,b,i,k)=>k<2?a===b:Math.abs(a-b)<=1/255
});
