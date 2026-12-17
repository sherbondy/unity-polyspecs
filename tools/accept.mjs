// Run a generated project in an open Lens Studio. Do not push to a device.
// Assert the associated signed SPK separately. Simulator executes the editor
// project and the macOS native sibling, never the SPK's ARM64 library.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {existsSync,readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {verifyReceiptTarget} from './simulator-receipt.mjs';
import {hasRuntimeFailure,projectPrints} from './preview-lines.mjs';
import {readUsage} from '../Playground/Packages/com.polyspecs.bridge/Tools~/api-usage.mjs';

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
const regatta=label==='regatta'&&report.packageId==='dev.polyspecs.tests.regatta';
const result=regatta?await (await import('./game-window.mjs')).followGame(logs,'4 new boats, throttle PASS',windowMs):
    logs({mode:'refresh',maxWindowMs:windowMs,untilText:waitFor||'60 frames |'});
try{
    const warnings=result.errors.filter(e=>e.startsWith('W '));
    const errors=result.errors.filter(e=>!e.startsWith('W '));
    const source=/^(?:source|render)-[a-z0-9]+$/.test(label)&&report.packageId==='dev.polyspecs.tests.'+label.replace('-','');
    const cloth=/^cloth-(30|50|60|90|api)$/.test(label)&&report.packageId==='dev.polyspecs.tests.fabric';
    const prints=source||cloth?projectPrints(result,waitFor):result.prints;
    const lines=prints.filter(p=>p.includes('[PolySpecs]')).map(p=>p.slice(p.indexOf('[PolySpecs]')+11).trim());
    // Pixel and pose transfers contain large private samples. Keep failure
    // diagnostics useful without printing the transfer payloads.
    const diagnostic=lines.filter(v=>!/(?:^Pose data |^Surface data |^Surface checkpoint |^Ink |^Window \d|^Grade \d|^Renderer pixels |[A-Za-z0-9+/]{96})/.test(v)).slice(-12);
    if(errors.length||result.status!=='success'||result.errorsCapped||!source&&!cloth&&result.printsCapped)throw Error(JSON.stringify({
        status:result.status,errorsCapped:result.errorsCapped,printsCapped:result.printsCapped,
        events:lines.length,diagnostic,errors:errors.slice(0,6)
    }));
    assert(lines.some(l=>l.includes('60 frames |')),'No 60-frame checkpoint');
    assert(lines.some(l=>l.includes('ready | '+report.objects+' objects')&&l.includes('| '+report.methods+' methods | '+(report.nativeBytes?'NDK':'portable'))),'Unexpected program or backend');
    if(marker)assert(lines.some(l=>l.includes(marker)),'Expected '+marker+' in '+JSON.stringify(diagnostic));
    const proof={label,runner:'Lens Studio Simulator',unity:report.unity,mode:report.mode,packageId:report.packageId,
        packageSha256:hash(bytes),scriptSha256:hash(readFileSync(join(folder,'Assets','Bridge.js'))),
        packageBytes:bytes.length,signatureVerified:report.signatureVerified,
        meshCount:report.meshes,triangles:report.triangles,textures:report.textures,nativeBytes:report.nativeBytes,
        objects:report.objects,scripts:report.scripts,methods:report.methods,
        diagnostics:report.issues.map(d=>d.code),warningCount:warnings.length,errors:errors.length,
        // Keep machine paths, connection details and user print messages out of reports.
        checkpoints:lines.filter(l=>/ready \||^60 frames \|| PASS$|^Unwind \| \d+ markers sampled$|^Project .*s sampled$|^Package .* measurements sampled$/.test(l)&&!l.includes('://')&&!l.includes('/Users/'))};
    if(report.apiUsageId){
        const {snapshot,detail}=readUsage(report,lines);
        assert(detail.totals.reached>0&&detail.totals.entered>0,'No managed API activity');
        proof.usage={...snapshot,...detail.totals};
    }
    // A diagnostic run may retain the evidence of a failure. It must
    // still fail this command and must never be counted as a passing run.
    const exceptions=lines.filter(l=>l.startsWith('ManagedException '));
    const total=lines.filter(l=>/^Callback exceptions [0-9]+$/.test(l));
    if(exceptions.length&&process.argv.includes('--record-errors')){
        assert.equal(total.length,1,'Missing exact callback exception count from observer');
        proof.errors=Number(total[0].split(' ').at(-1));
        assert(Number.isSafeInteger(proof.errors)&&proof.errors>=exceptions.length);
        proof.status='failed';
        proof.exceptionTypes=[...new Set(exceptions.map(l=>l.split(' ')[1])
            .map(t=>/^System\.\w*Exception$/.test(t)?t:'ManagedException'))].sort();
        mkdirSync('Validation/simulator',{recursive:true});
        const target='Validation/simulator/'+label+'.json';
        if(existsSync(target))verifyReceiptTarget(JSON.parse(readFileSync(target,'utf8')),proof);
        writeFileSync(target,JSON.stringify(proof,null,2)+'\n');
        throw Error('Recorded failed comparison with '+proof.errors+' managed exceptions');
    }
    assert(!lines.some(l=>hasRuntimeFailure(l,source?'Pose data':cloth?'Fabric':undefined)),JSON.stringify(diagnostic));
    assert(total.every(l=>l==='Callback exceptions 0'),'Observer reported unhandled exceptions');
    mkdirSync('Validation/simulator',{recursive:true});
    if(label.startsWith('urp-')&&proof.packageId==='dev.polyspecs.tests.'+label.slice(4)){
        const {captureFilters}=await import('./compare-filters.mjs');
        captureFilters(lines,proof,readFileSync(join(folder,'Assets','Bridge.js'),'utf8'));
    }
    if(label.startsWith('pkg-')&&proof.packageId==='dev.polyspecs.tests.pkg'+label.slice(4)){
        const {capturePackage}=await import('./package-traces.mjs');
        capturePackage(lines,proof,parent,report);
    }
    if(cloth){
        const {captureCloth}=await import('./cloth-traces.mjs');
        captureCloth(proof,lines,parent);
    }
    if(label==='loop'){
        const {captureLoop}=await import('./loop-evidence.mjs');
        captureLoop(proof,lines,parent);
    }
    if(label.startsWith('slope-')&&proof.packageId==='dev.polyspecs.tests.pkgslope'+label.slice(6)){
        const {captureSlope}=await import('./slope-traces.mjs');
        captureSlope(lines,proof,parent);
    }
    if(label.startsWith('muscle-')&&proof.packageId==='dev.polyspecs.tests.pkgmuscle'+label.slice(7)){
        const {captureMuscles}=await import('./muscle-traces.mjs');
        captureMuscles(lines,proof,parent);
    }
    if(label.startsWith('avatar-')&&proof.packageId==='dev.polyspecs.tests.pkgavatar'+label.slice(7)){
        const {captureAvatar}=await import('./avatar-traces.mjs');
        captureAvatar(lines,proof,parent);
    }
    if(source){
        const {captureProject}=await import('./project-traces.mjs');
        captureProject(lines,proof,parent,report);
    }
    if(['selection','choices','keycaps'].includes(label)){
        const {captureControls}=await import('./managed-controls.mjs');
        captureControls(lines,proof,parent,report);
    }
    if(['viewstudio','renderrequests','renderstamp','renderlist','vertexroom','lensoptics','colorgamma','colorlinear','colorhdr'].includes(label)){
        const {captureCamera}=await import('./camera-evidence.mjs');
        captureCamera(lines,proof,folder);
    }
    if(['scalescreen','scenecopies','arithmetic','libraryapi','highvolume','extent','streamdata','spritegrid','probebox','cubecapture','mirrorview','waterview','residentcopy'].includes(label)){
        const {captureRendering}=await import('./scene-evidence.mjs');
        captureRendering(lines,proof,folder);
    }
    if(regatta){
        const {captureRegatta}=await import('./race-evidence.mjs');
        captureRegatta(lines,proof,folder,report);
    }
    if(label==='texels'){
        const {captureTexture}=await import('./texture-evidence.mjs');
        captureTexture(lines,proof,folder);
    }
    if(label==='framework'){
        const {captureFramework}=await import('./framework-evidence.mjs');
        captureFramework(lines,proof,folder);
    }
    if(label==='metadata'){
        const {captureMetadata}=await import('./metadata-evidence.mjs');
        captureMetadata(lines,proof,folder);
    }
    if(label==='graphicsprofile'){
        const {captureGraphics}=await import('./graphics-evidence.mjs');
        captureGraphics(lines,proof,folder);
    }
    if(label==='surface'){
        const {captureSurface}=await import('./surface-evidence.mjs');
        captureSurface(lines,proof,folder);
    }
    if(label==='transition'){
        const {captureTransition}=await import('./transition-evidence.mjs');
        captureTransition(lines,proof,folder);
    }
    if(label==='coordinate'){
        const {captureCoordinate}=await import('./coordinate-evidence.mjs');
        captureCoordinate(lines,proof,folder);
    }
    if(label==='kernel'){
        const {captureKernel}=await import('./kernel-evidence.mjs');
        captureKernel(lines,proof,folder);
    }
    if(label==='ordering'){
        const {captureOrdering}=await import('./ordering-evidence.mjs');
        captureOrdering(lines,proof,folder);
    }
    if(label==='phases'){
        const {capturePhases}=await import('./phases-evidence.mjs');
        capturePhases(lines,proof,folder);
    }
    if(label==='timers'){
        const {captureTimers}=await import('./timers-evidence.mjs');
        captureTimers(lines,proof,folder);
    }
    if(label==='texelvolumes'){
        const {captureVolume}=await import('./volume-evidence.mjs');
        captureVolume(lines,proof,folder);
    }
    if(label==='interpolation'){
        const {capturePrecision}=await import('./precision-evidence.mjs');
        capturePrecision(lines,proof,folder);
    }
    if(label==='contacts'){
        const {captureContacts}=await import('./contacts-evidence.mjs');
        captureContacts(lines,proof,folder);
    }
    if(label==='physicsworlds'){
        const {captureIslands}=await import('./islands-evidence.mjs');
        captureIslands(lines,proof,folder);
    }
    if(label==='affine'){
        const {captureAffine}=await import('./affine-evidence.mjs');
        captureAffine(lines,proof,folder);
    }
    if(label==='raysurfaces'){
        const {captureRays}=await import('./rays-evidence.mjs');
        captureRays(lines,proof,folder);
    }
    if(label==='swing'){
        const {captureSwing}=await import('./swing-evidence.mjs');
        captureSwing(lines,proof,folder);
    }
    if(label==='sweep'){
        const {captureSweep}=await import('./sweep-evidence.mjs');
        captureSweep(lines,proof,folder);
    }
    if(label==='scale'){
        const {captureScale}=await import('./scale-evidence.mjs');
        captureScale(lines,proof,folder);
    }
    if(label==='copies'){
        const {captureCopies}=await import('./copies-evidence.mjs');
        captureCopies(lines,proof,folder);
    }
    if(label==='imports'){
        const {captureImport}=await import('./import-evidence.mjs');
        captureImport(lines,proof,folder);
    }
    if(label==='ranges'){
        const {captureRange}=await import('./range-evidence.mjs');
        captureRange(lines,proof,folder);
    }
    if(label==='memoryviews'){
        const {captureViews}=await import('./views-evidence.mjs');
        captureViews(lines,proof,folder);
    }
    if(label==='digest'){
        const {captureDigest}=await import('./digest-evidence.mjs');
        captureDigest(lines,proof,folder);
    }
    if(label==='binaryio'){
        const {captureBinaryIO}=await import('./binaryio-evidence.mjs');
        captureBinaryIO(lines,proof,folder);
    }
    if(label==='fileio'){
        const {captureFileIO}=await import('./fileio-evidence.mjs');
        captureFileIO(lines,proof,folder);
    }
    if(label==='chario'){
        const {captureCharIO}=await import('./chario-evidence.mjs');
        captureCharIO(lines,proof,folder);
    }
    if(label==='linq'){
        const {captureLinq}=await import('./linq-evidence.mjs');
        captureLinq(lines,proof,folder);
    }
    if(label==='ownership'){
        const {captureOwnership}=await import('./ownership-evidence.mjs');
        captureOwnership(lines,proof,folder);
    }
    if(label==='hashing'){
        const {captureHashing}=await import('./hashing-evidence.mjs');
        captureHashing(lines,proof,folder);
    }
    if(label==='bundle'){
        const {captureBundle}=await import('./bundle-evidence.mjs');
        captureBundle(lines,proof,folder);
    }
    if(label==='downloads'){
        const {captureDownloads}=await import('./downloads-evidence.mjs');
        captureDownloads(lines,proof,folder);
    }
    if(label==='freight'){
        const {captureFreight}=await import('./freight-evidence.mjs');
        captureFreight(lines,proof,folder);
    }
    if(label==='folders'){
        const {captureFolders}=await import('./folders-evidence.mjs');
        captureFolders(lines,proof,folder);
    }
    if(label==='tuples'){
        const {captureTuples}=await import('./tuples-evidence.mjs');
        captureTuples(lines,proof,folder);
    }
    if(label==='versions'){
        const {captureVersions}=await import('./versions-evidence.mjs');
        captureVersions(lines,proof,folder);
    }
    if(label==='headers'){
        const {captureHeaders}=await import('./headers-evidence.mjs');
        captureHeaders(lines,proof,folder);
    }
    if(label==='stepper'){
        const {captureStepper}=await import('./stepper-evidence.mjs');
        captureStepper(lines,proof,folder);
    }
    if(label==='mass'){
        const {captureMass}=await import('./mass-evidence.mjs');
        captureMass(lines,proof,folder);
    }
    if(label==='readback'){
        const {captureReadback}=await import('./readback-evidence.mjs');
        captureReadback(lines,proof,folder);
    }
    if(label==='uploads'){
        const {captureUploads}=await import('./uploads-evidence.mjs');
        captureUploads(lines,proof,folder);
    }
    if(label==='cooperation'){
        const {captureCooperation}=await import('./cooperation-evidence.mjs');
        captureCooperation(lines,proof,folder);
    }
    if(label==='guideexamples'){
        const {captureGuide}=await import('./guide-examples.mjs');
        captureGuide(lines,proof,folder);
    }
    if(label==='exception'){
        const {captureException}=await import('./exception-evidence.mjs');
        captureException(lines,proof,folder);
    }
    if(label==='forms'){
        const {captureForms}=await import('./forms-evidence.mjs');
        captureForms(lines,proof,folder);
    }
    if(label==='layoutgroups'){
        const {captureLayout}=await import('./layout-evidence.mjs');
        captureLayout(lines,proof,folder);
    }
    if(label==='masks'){
        const {captureMask}=await import('./mask-evidence.mjs');
        captureMask(lines,proof,folder);
    }
    if(label==='worldtext'){
        const {captureWorldText}=await import('./world-text.mjs');
        captureWorldText(lines,proof,folder);
    }
    if(label==='sheets'&&proof.packageId==='dev.polyspecs.tests.sheets'){
        const {captureSheets}=await import('./compare-sheets.mjs');
        captureSheets(lines,proof);
    }
    const target='Validation/simulator/'+label+'.json';
    if(existsSync(target))verifyReceiptTarget(JSON.parse(readFileSync(target,'utf8')),proof);
    writeFileSync(target,JSON.stringify(proof,null,2)+'\n');
    console.log(JSON.stringify(proof,null,2));
    if(warnings.length)console.warn(warnings.slice(0,5));
}finally{logs({mode:'close'})}
