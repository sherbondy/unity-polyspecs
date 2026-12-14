// Replay the reviewed C# tests from a private SampleLab export. Only the
// public response fixture is stubbed here. Lens Studio performs a real GET.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join,sep} from 'node:path';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {fromProject} from './runtime.mjs';

const base=resolve('.work/SampleLab/Builds');
const digest=data=>createHash('sha256').update(data).digest('hex');
const schedules=[30,60,90,120].map(hz=>[hz,()=>1/hz]);
const stalls=[[1/60,.12,.11,.38,.28,.12,.4],[3.4,.02,.05,.06,.07],[.2,1.4,.07,.093,.19],
    [.21,.15,2.28,.17,.22],[1/60,1.6,1/60],[.4,.4,.4,.4,.4,.4]];
for(const [i,pattern] of stalls.entries())schedules.push(['stall-'+i,j=>pattern[j]??1/60]);

const samples=[
    ['cues','Cue','two silent tracks','cueReference'],
    ['muted','Cue','metadata only','cueReference'],
    ['transform','Transform','invalid transforms and dependencies','transformReference'],
    ['request','Request','GET, completion order, 404 and abort'],
    ['guide-read','GuideRead','two shifted transforms, one shot and public icon']
];
for(const [key,trial,marker,reference] of samples){
    const root=readFileSync(join(base,'latest-'+key+'.txt'),'utf8').trim();
    assert(resolve(root).startsWith(base+sep),'Use a local SampleLab build');
    const report=JSON.parse(readFileSync(join(root,'report.json')));
    const source=readFileSync(join(root,'Project/Assets/Bridge.js'),'utf8');
    assert(report.accepted&&report.signatureVerified&&report.packageBytes<=25000000);
    assert.equal(report.sha256,digest(readFileSync(join(root,'PolySpecs.spk'))));
    const online=trial==='Request'||trial==='GuideRead';
    assert.equal(source.includes('LensStudio:InternetModule'),online);
    const fixture=reference?{[reference]:JSON.parse(readFileSync(join(root,'reference.json')))}:{};
    const test=readFileSync('Validation/Interop/'+trial+'Trace.js','utf8')+'\npolyExtension.beforeTick';
    for(const [label,delta] of schedules){
        const pending=[],events=[];
        const webRead=(url,method,headers,limit,ticket)=>{pending.push({url,method,ticket})};
        const ext=runInNewContext(test,{...fixture,print:s=>events.push(s)});
        const player=fromProject(join(root,'Project'),{webRead});
        for(let step=0;step<440&&!events.length;step++){
            if(step%3===2)for(const {url,method,ticket} of pending.splice(0)){
                assert.equal(method,'GET');
                assert(['https://polyspecs.dev/icon.svg','https://polyspecs.dev/validation/absent-resource.json'].includes(url));
                if(!ticket.finish)continue;
                const ok=url.endsWith('svg');
                ticket.finish({url,status:ok?200:404,headers:[['Content-Type',ok?'image/svg+xml':'text/plain']],
                    bytes:Buffer.from(ok?'<svg class="brand-mark">'+' '.repeat(80)+'</svg>':'missing')});
            }
            ext(player.state);
            player.tick(1,delta(step));
        }
        assert(events.some(x=>x.includes(marker)&&x.endsWith('PASS')),key+' '+label);
        if(key==='muted')assert.equal(player.audio.length,0);
        if(key==='cues')assert(player.audio.length>0);
    }
    console.log(key,schedules.length+' input schedules passed',report.packageBytes+' bytes');
}
