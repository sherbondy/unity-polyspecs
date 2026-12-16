// Keep workflow acceptance, original scenes and focused clients independent.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const read=path=>JSON.parse(readFileSync(path,'utf8'));
const number=n=>n.toLocaleString('en-US');
const heading='## Compatibility at a glance';
const next='## Choose a download';
function runner(label,{rows,totals:t}){
    assert.equal(rows.length,t.total);
    assert.equal(t.total,84);
    assert.equal(new Set(rows.map(r=>r.id)).size,t.total);
    assert.equal(t.ran,rows.filter(r=>r.frames).length);
    assert.equal(t.blocked,rows.filter(r=>r.blocked).length);
    assert.equal(t.unavailable??0,rows.filter(r=>r.unavailable).length);
    assert.equal(t.ran+t.blocked+(t.unavailable??0),t.total);
    const matched=rows.filter(r=>r.frames&&r.matched).length;
    assert.equal(t.matched,matched);
    assert.equal(t.percent,Math.round(1000*matched/t.total)/10);
    return '| '+label+' | '+matched+' / '+t.total+' ('+t.percent+'%) | '+(t.ran-matched)+' | '+t.blocked+' | '+(t.unavailable??0)+' |';
}
export function releaseSummary(version,parity,projects){
    assert.equal(version,parity.version);
    assert.equal(version,projects.version);
    assert.equal(projects.schema,2);
    const {total,benchmark}=parity,now=parity.releases[version],focus=parity.priorities[version];
    const ids=new Set(Object.values(parity.groups).flat().map(row=>row.id));
    const passed=new Set(now.passed);
    assert.equal(passed.size,now.passed.length);
    assert.equal(ids.size,total);
    assert(now.passed.every(id=>ids.has(id)));
    assert.equal(now.score,100*passed.size/total);
    const priorities=Object.entries(focus).map(([id,name])=>{
        assert(ids.has(id)&&!passed.has(id));
        assert.match(name,/^[\w .+&()-]+$/);
        return '['+name+'](https://polyspecs.dev/benchmark/#check-'+id+')';
    });
    assert.equal(priorities.length,Math.min(3,total-passed.size));
    const t=projects.totals;
    assert.equal(t.clients,projects.clients.length);
    for(const k of ['observations','checks'])assert.equal(t[k],projects.clients.reduce((n,r)=>n+r[k],0));
    assert.deepEqual(projects.rows.map(r=>r.id),projects.player.rows.map(r=>r.id));
    return [
        heading,'',
        '**'+now.score+'% of the [fixed benchmark '+benchmark+'](Benchmark.md)** · '+passed.size+' of '+total+
            ' scenarios met. '+(total-passed.size)+' remain open. This score measures the listed workflows.',
        ...(priorities.length?['','Top priorities include '+priorities.join(' · ')+'.']:[]),
        '',
        'The [original package scenes](Packages.md#compare-the-scenes) have a separate score for each Unity reference. Both counts include every scene in the catalog.',
        '',
        '| Unity reference | Matched | Differed | Export blocked | No reference |',
        '| --- | --- | --- | --- | --- |',
        runner('macOS player (Metal)',projects.player),
        runner('Editor Play Mode',projects),
        '',
        'The [focused clients](Packages.md#what-ran-in-the-simulator) ran '+number(t.checks)+' checks across '+t.clients+
             ' programs and '+number(t.observations)+' measurements. A matching trace covers only the tested actions.',
        ''
    ].join('\n');
}
export function checkSummary(write=false){
    const file='Manual/Releases.md',manual=readFileSync(file,'utf8');
    const version=read('Playground/Packages/com.polyspecs.bridge/package.json').version;
    const expected=releaseSummary(version,read('Validation/parity.json'),read('Validation/package-survey.json'));
    const start=manual.indexOf(heading+'\n'),end=manual.indexOf(next+'\n');
    assert(start>0&&end>start&&start===manual.lastIndexOf(heading+'\n'));
    assert(manual.slice(0,start).includes('PolySpecs '+version+' '),'Check the SDK version in the introduction');
    const current=manual.slice(0,start)+expected+'\n'+manual.slice(end);
    if(write)writeFileSync(file,current);
    else assert.equal(manual,current,'Run npm run release:summary after updating the evidence');
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
    assert(process.argv.slice(2).every(x=>x==='--write'));
    checkSummary(process.argv.includes('--write'));
}
