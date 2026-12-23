import {strict as assert} from 'node:assert';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';

const counts=[26,36,45,58,66,78,85,96,100],marker='Menus | 100 menu checks PASS';
const hash=data=>createHash('sha256').update(data).digest('hex');
export function captureMenus(lines,proof,parent,root='Validation'){
    const b=read(join(parent,'menus.values'));
    const log=read(join(parent,'capture.log'),'utf8');
    assert(log.includes('Menus checks 100 9 True')&&!log.includes('Exception:'));
    const groups=lines.filter(line=>line.startsWith('Menus groups '));
    assert.equal(groups.length,1);
    proof.menu={source:hash(read(join(root,'Runtime/MenusTrial.cs'))),
        layout:hash(read(join(root,'Runtime/Menus.uxml'))),desktop:b.toString('base64'),desktopSha256:hash(b),lens:JSON.parse(groups[0].slice(13))};
    verifyMenus(proof,root);
}
export function verifyMenus(p,root='Validation'){
    assert.equal(p.runner,'Lens Studio Simulator');
    assert.equal(p.label,'menus');
    assert.equal(p.packageId,'dev.polyspecs.tests.menus');
    assert.equal(p.mode,'Standalone');
    assert.equal(p.unity,'6000.7.1f1');
    assert(p.signatureVerified&&p.packageBytes>0&&p.packageBytes<=25_000_000&&p.usage.entered>=5);
    assert.equal(p.errors,0);
    assert(p.checkpoints.includes(marker)&&p.checkpoints.some(l=>l.startsWith('60 frames |')));
    const record=p.menu,b=Buffer.from(record.desktop,'base64');
    assert.equal(b.toString('base64'),record.desktop);
    assert.equal(b.length,168*4);
    assert.equal(record.source,hash(read(join(root,'Runtime/MenusTrial.cs'))));
    assert.equal(record.desktopSha256,hash(b));
    assert.equal(record.layout,hash(read(join(root,'Runtime/Menus.uxml'))));
    const desktop=Array.from({length:168},(_,i)=>b.readInt32LE(i*4));
    assert.deepEqual(desktop.slice(0,12),[9,100,156,...counts]);
    // Each full read logs two ids and every source position. Reconstruct the
    // order independently so a matching wrong data source cannot pass.
    const times=[38,52,45,22,28,29,35,51,46,39,53,42];
    const original=Array.from(times.keys());
    const ranked=original.slice().sort((a,b)=>times[a]-times[b]);
    for(const [at,expected] of [[59,original],[84,ranked],[118,ranked.slice().reverse()],[145,original]])
        assert.deepEqual(desktop.slice(at,at+times.length),expected,'team order at offset '+at);
    assert.deepEqual(record.lens,desktop);
    return counts.at(-1);
}
