// Run a generated project in an open Lens Studio. Do not push to a device.
// Assert the associated signed SPK separately. Simulator executes the editor
// project and the macOS native sibling, never the SPK's ARM64 library.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const [folder,label,marker,waitFor,windowArg]=process.argv.slice(2);
const windowMs=Number(windowArg||(waitFor?55000:15000));
if(!Number.isInteger(windowMs)||windowMs<1000||windowMs>600000)throw Error('Use a 1–600 second log window in milliseconds.');
if(!folder||!label||!/^[\w-]+$/.test(label))throw Error('Usage: node tools/accept.mjs <Project directory> <test-name> ["required text"]');
const preview=fileURLToPath(new URL('./lens-preview.mjs',import.meta.url));
function tool(name,args={}){
    return JSON.parse(execFileSync(process.execPath,[preview,folder,name,JSON.stringify(args)],
        {encoding:'utf8',timeout:Math.max(100000,windowMs+65000),maxBuffer:8*1024*1024}));
}
const logs=opts=>tool('RunAndCollectLogsTool',{previewName:'Simulator',...opts});
const parent=resolve(folder,'..');
const report=JSON.parse(readFileSync(join(parent,'report.json'),'utf8'));
const bytes=readFileSync(join(parent,'PolySpecs.spk'));
const hash=buffer=>createHash('sha256').update(buffer).digest('hex');
assert(report.accepted&&report.signatureVerified&&report.mode==='Standalone');
assert.equal(report.sha256,hash(bytes));
assert.equal(bytes.length,report.packageBytes);
assert(bytes.length<=25_000_000&&bytes.length<=report.budgetBytes);
const hasTS=readdirSync(join(folder,'Assets'),{recursive:true}).some(p=>p.endsWith('.ts'));
const typescript=hasTS?tool('RecompileTypeScriptTool'):{status:'succeeded'};
if(typescript.status!=='succeeded')throw Error('Compilation failed: '+JSON.stringify(typescript.errors));
const result=logs({mode:'refresh',maxWindowMs:windowMs,untilText:waitFor||'60 frames |'});
try{
    const warnings=result.errors.filter(e=>e.startsWith('W '));
    const errors=result.errors.filter(e=>!e.startsWith('W '));
    const lines=result.prints.filter(p=>p.includes('[PolySpecs]')).map(p=>p.slice(p.indexOf('[PolySpecs]')+11).trim());
    if(errors.length||result.status!=='success'||result.errorsCapped||result.printsCapped)throw Error(JSON.stringify({errors,lines,status:result.status}));
    assert(lines.some(l=>l.includes('60 frames |')),'No 60-frame checkpoint');
    assert(lines.some(l=>l.includes('ready | '+report.objects+' objects')&&l.includes('| '+report.methods+' methods | '+(report.nativeBytes?'NDK':'portable'))),'Unexpected program or backend');
    assert(!lines.some(l=>/FAULT|FAIL|Exception/.test(l)),JSON.stringify(lines));
    if(marker)assert(lines.some(l=>l.includes(marker)),'Expected '+marker+' in '+JSON.stringify(lines));
    const proof={label,runner:'Lens Studio Simulator',unity:report.unity,mode:report.mode,packageId:report.packageId,
        packageSha256:hash(bytes),scriptSha256:hash(readFileSync(join(folder,'Assets','Bridge.js'))),
        packageBytes:bytes.length,signatureVerified:report.signatureVerified,
        meshCount:report.meshes,triangles:report.triangles,textures:report.textures,nativeBytes:report.nativeBytes,
        objects:report.objects,scripts:report.scripts,methods:report.methods,
        diagnostics:report.issues.map(d=>d.code),warningCount:warnings.length,errors:errors.length,
        // Keep machine paths, connection details and user print messages out of reports.
        checkpoints:lines.filter(l=>/ready \||^60 frames \|| PASS$/.test(l)&&!l.includes('://')&&!l.includes('/Users/'))};
    mkdirSync('Validation/simulator',{recursive:true});
    if(label.startsWith('urp-')&&proof.packageId==='dev.polyspecs.tests.'+label.slice(4)){
        const {captureFilters}=await import('./compare-filters.mjs');
        captureFilters(lines,proof,readFileSync(join(folder,'Assets','Bridge.js'),'utf8'));
    }
    if(label==='sheets'&&proof.packageId==='dev.polyspecs.tests.sheets'){
        const {captureSheets}=await import('./compare-sheets.mjs');
        captureSheets(lines,proof);
    }
    writeFileSync('Validation/simulator/'+label+'.json',JSON.stringify(proof,null,2)+'\n');
    console.log(JSON.stringify(proof,null,2));
    if(warnings.length)console.warn(warnings.slice(0,5));
}finally{logs({mode:'close'})}
