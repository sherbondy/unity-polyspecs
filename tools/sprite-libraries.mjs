// Compare local packages with Unity's selections. Do not copy any sprite
// names, keys or project data into the public report.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {fromProject} from './runtime.mjs';
const [gem,harvest]=process.argv.slice(2);
if(!harvest)throw Error('Usage: node tools/sprite-libraries.mjs <Gem project> <Harvest project> [--write]');
const rows=[];
for(const [root,sample] of [[gem,'Gem Hunter Match'],[harvest,'Happy Harvest']]){
    const dir=readFileSync(join(root,'Builds/latest-libraries.txt'),'utf8').trim();
    const {state:s,tick,logs}=fromProject(join(dir,'Project'));
    const {list,tracks}=JSON.parse(readFileSync(join(dir,'reference.json'),'utf8'));
    const report=JSON.parse(readFileSync(join(dir,'report.json'),'utf8'));
    assert(report.accepted&&report.signatureVerified);
    assert(!s.nodes.some(n=>n.sound));
    let keys=0,entries=0,applications=0;
    assert(tracks>0);
    for(const ref of list){
        const n=s.find(ref.node),c=n.resolver;
        const invoke=(method,...args)=>s.call(c.$type,method,c,args);
        const byHash=new Map();
        for(const row of ref.rows){
            assert.equal(invoke('SetCategoryAndLabel',row.category,row.label),1);
            assert.equal(invoke('GetCategory'),row.category);
            assert.equal(invoke('GetLabel'),row.label);
            assert.equal(n.spriteHash,row.key);
            assert.equal(n.sprite?.name??null,row.sprite);
            byHash.set(row.key,row);entries++;
        }
        const exported=n.animator?.config.clips||[];
        assert.equal(exported.length,ref.tracks.length);
        for(const [index,values] of ref.tracks.entries()){
            const clip=exported[index];
            assert.equal(clip.tracks.length,1);
            const channel=clip.tracks[0];
            assert.equal(channel.key,'spriteHash');
            assert.deepEqual(Array.from(channel.values),values);
            applications++;
            for(const key of values){
                assert.equal(s.libraries.resolve(n,key),1);
                const row=byHash.get(key);
                assert.equal(n.sprite?.name??null,row.sprite);
                assert.equal(invoke('GetCategory'),row.category);
                assert.equal(invoke('GetLabel'),row.label);
                keys++;
            }
        }
    }
    tick(60);
    assert.equal(logs.length,0,logs.join(' / '));
    rows.push({sample,libraries:list.length,entries,tracks,applications,keys,packageBytes:report.packageBytes,sha256:report.sha256});
}
const results={reference:'Unity SpriteResolver.SetCategoryAndLabel and AnimationUtility.GetEditorCurve',
    scope:'Private library assets and isolated selector tracks. A track can match multiple libraries. No game code or audio.',rows};
console.log(JSON.stringify(rows,null,2));
if(process.argv.includes('--write'))writeFileSync('Validation/sprite-libraries.json',JSON.stringify(results,null,2)+'\n');
