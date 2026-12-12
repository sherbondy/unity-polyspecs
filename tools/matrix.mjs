// The matrix executes data-only probes. It rejects C# programs rather than
// evaluating any source from the projects in the survey.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {polyScene,decode} from './runtime.mjs';

const raw=process.argv.includes('--raw');
const label=raw?'raw':'matrix';
const folder=process.argv.slice(2).find(v=>!v.startsWith('--'))||
  readFileSync('.work/SampleLab/Builds/current-'+label+'.txt','utf8').trim();
const json=path=>JSON.parse(readFileSync(path,'utf8'));
const checks=raw?json(join(folder,'checks.json')).map(d=>({
  id:d.fixture,project:d.project,path:d.path,sha256:d.sha256,
  attemptPackage:true,packageAccepted:d.accepted,bytes:d.bytes,
  objects:d.unityObjects,meshNodes:d.renderers,bodies:d.rigidbodies,colliders:d.colliders,
  numericReplacements:d.numericReplacements,missingMaterialSlots:d.missingMaterialSlots,
  missingOnImport:d.missingOnImport,
  structure:d.objectCount===d.unityObjects&&d.meshNodes===d.renderers&&
    d.exportedBodies===d.rigidbodies&&d.exportedColliders===d.colliders,
})):readdirSync(folder).filter(f=>/^\d+\.json$/.test(f)).sort().map(f=>json(join(folder,f)));
const pins=json('Validation/projects.lock.json');
const fixtures=raw?checks:json('.work/SampleLab/Inputs/fixtures.json');
const frames=60;
const totals={projects:new Set(checks.map(t=>t.project)).size,fixtures:checks.length,structure:0,packages:0,
  simulated:0,framesPerFixture:frames,objects:0,meshNodes:0,colliders:0,bodies:0,largestPackage:0};
function finite(values){
  for(const value of values)if(!Number.isFinite(value))throw Error('Non-finite coordinate');
}
for(const item of checks){
  const dir=join(folder,item.id);
  try{
    assert(pins[item.project],'Unpinned project');
    const input=fixtures.find(f=>f.id===item.id);
    assert.equal(input.sha256,item.sha256,'Source changed');
    assert.equal(input.project,item.project);
    assert.equal(input.path,item.path);
    assert(item.structure,item.error||'Component mismatch');
    const report=json(join(dir,'report.json'));
    assert.equal(report.methods,0);
    assert.equal(report.objects,item.objects);
    totals.structure++;
    for(const k of ['objects','meshNodes','bodies','colliders'])totals[k]+=item[k];
    item.codes=[...new Set(report.issues.map(i=>i.code))].sort();
    if(item.attemptPackage){
      const spk=readFileSync(join(dir,'PolySpecs.spk'));
      assert(report.accepted&&item.packageAccepted&&report.signatureVerified,'Package checks failed');
      assert.equal(spk.length,item.bytes);
      assert(spk.length<=23_000_000);
      assert.equal(createHash('sha256').update(spk).digest('hex'),report.sha256);
      item.packageSha256=report.sha256;
      item.signatureVerified=report.signatureVerified;
      totals.largestPackage=Math.max(totals.largestPackage,spk.length);
      totals.packages++;
    }
    const doc=json(join(dir,'scene.json'));
    assert.equal(Object.keys(doc.types).length,0);
    assert.equal(doc.nodes.length,item.objects);
    for(const def of Object.values(doc.meshes))finite(decode(def).vertices);
    for(const node of doc.nodes)
      for(const part of node.parts||[])assert(doc.meshes[part.mesh]);
    const s=polyScene(doc,[]);
    for(let frame=0;frame<frames;frame++){
      s.tick(1/60);
      for(const n of s.nodes){
        const {p,q,s:sc}=s.world(n);
        finite([p.x,p.y,p.z,q.x,q.y,q.z,q.w,sc.x,sc.y,sc.z]);
        if(n.body)finite(Object.values(n.body.velocity));
      }
    }
    item.simulated=true;
    totals.simulated++;
  }catch(error){
    console.error(item.id,item.project,error.message);
    item.error=error.message;
    process.exitCode=1;
  }
}
console.log(totals);
if(!checks.length||checks.length!==fixtures.length)throw Error('Incomplete result set');
if(process.argv.includes('--write')){
  if(process.exitCode||totals.packages!==checks.length)throw Error('Only write complete signed runs');
  writeFileSync('Validation/'+label+'.json',JSON.stringify({totals,checks},null,2)+'\n');
}
