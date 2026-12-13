// Only aggregate counts leave the private Unity + Lens Studio workspaces.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {fromProject,decode,polyMath} from './runtime.mjs';
const [harvest]=process.argv.slice(2);
if(!harvest)throw Error('Usage: node tools/tilemaps.mjs <Harvest project> [--write]');
const {v,vec,len,sub}=polyMath(),rows=[];
for(const scene of ['Farm_Outdoor','House_Interior']){
    const folder=join(readFileSync(join(harvest,'Builds/latest-tiles.txt'),'utf8').trim(),scene);
    const {doc,state:s,tick,logs}=fromProject(join(folder,'Project'));
    const refs=JSON.parse(readFileSync(join(folder,'reference.json'),'utf8'));
    const report=JSON.parse(readFileSync(join(folder,'report.json'),'utf8'));
    assert(report.accepted&&report.signatureVerified);
    assert(!s.nodes.some(n=>n.sound));
    let cells=0,sprites=0,chunks=0,instances=0,triangles=0,maxError=0,changes=0;
    const read=id=>decode(doc.meshes[id]);
    const invoke=(m,method,...args)=>s.call(m.$type,method,m,args);
    for(const ref of refs){
        const n=s.find(ref.node),m=n.tilemap;
        assert.equal(m.cells.size,ref.cells.length);
        cells+=m.cells.size;
        for(const stage of ['authored','refreshed']){
            if(stage==='refreshed')invoke(m,'RefreshAllTiles');
            const parts=s.tiles.geometry(m,read);
            for(const expected of ref.cells){
                const p=vec(expected.p);
                assert.equal(invoke(m,'GetTile',p).name,expected.tile);
                assert.equal(invoke(m,'GetSprite',p)?.name??null,expected.sprite,stage+' sprite '+ref.node+' '+expected.p);
                const c=invoke(m,'GetCellCenterWorld',p);
                maxError=Math.max(maxError,len(sub(c,vec(expected.center))));
                const obj=invoke(m,'GetInstantiatedObject',p);
                assert.equal(obj?.$node.name.replace(/\(Clone\)$/,'')??null,expected.prefab,stage+' prefab '+ref.node+' '+expected.p);
                if(obj)maxError=Math.max(maxError,len(sub(s.world(obj.$node).p,vec(expected.position))));
                if(stage==='authored'){if(obj)instances++;if(expected.sprite)sprites++;}
            }
            if(stage==='refreshed'){
                chunks+=parts.size;
                for(const part of parts.values()){
                    assert(part.vertices.every(Number.isFinite));
                    assert(part.vertices.length/12<=65535);
                    assert(part.indices.every(i=>i>=0&&i<part.vertices.length/12));
                    triangles+=part.indices.length/3;
                }
            }
        }
    }
    const edits=s.find('Changes')?.tilemap;
    if(edits){
        const objects=s.nodes.filter(n=>!n.dead).length;
        const stages=Array.from(edits.cells.values(),c=>c.tile);
        const k=v(-3,0,0);
        let last;
        for(const item of stages){
            invoke(edits,'SetTile',k,item);
            const obj=invoke(edits,'GetInstantiatedObject',k)?.$node;
            assert(obj&&!obj.dead&&obj.name===item.prefab.$node.name+'(Clone)');
            if(last)assert(last.dead);
            changes++;last=obj;
        }
        invoke(edits,'SetTile',k,null);tick();
        assert(last.dead&&!invoke(edits,'GetInstantiatedObject',k));
        assert.equal(s.nodes.filter(n=>!n.dead).length,objects);
    }
    tick(60);
    assert.equal(logs.length,0,logs.join(' / '));
    const row={scene,maps:refs.length,cells,sprites,instances,chunks,triangles,changes,maxError,packageBytes:report.packageBytes,sha256:report.sha256};
    console.log(row);rows.push(row);
    assert(maxError<.0001,'Inspect tile coordinate mapping');
}
const results={sample:'Happy Harvest',reference:'Unity Tilemap and 2D Tilemap Extras',
    scope:'Isolated tile layers. Every occupied cell checked before and after rule refresh. Additional prefab swaps use a test layer. Audio excluded.',rows};
if(process.argv.includes('--write'))writeFileSync('Validation/tilemaps.json',JSON.stringify(results,null,2)+'\n');
