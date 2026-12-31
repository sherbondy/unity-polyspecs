// Derive the guide examples from their actual paired Unity and Simulator
// captures. A matching query never counts as an agent following its route.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyStrands,clips} from './strands-measures.mjs';
import {verifyRoutes,routes} from './routes-measures.mjs';
import {verifySentry} from './sentry-measures.mjs';
import {verifyCutscene} from './cutscene-measures.mjs';
import {verifyAvatar} from './avatar-traces.mjs';
import {verifyMuscles} from './muscle-traces.mjs';
import {verifySlope} from './slope-traces.mjs';

const count=n=>n.toLocaleString('en-US');
const title={
    gatewidth:'Multiple agent sizes',deckdrop:'Dropping a plank',
    bankturn:'Surface rotation',endlesspath:'Sliding window',
    islandpath:'Terrain window',sculptpath:'Changing a mesh',
    tilemaze:'Dungeon',stairpath:'Stair height',cornerpace:'Cornering'
};
const run=(label,check)=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/'+label+'.json'));
    assert.equal(proof.label,label);
    return check(proof,readFileSync('Validation/'+label+'.bin.gz'));
};

export function projectCoverage(){
    const rig=Object.keys(clips).map(label=>run(label,verifyStrands));
    const shots=run('sentry',verifySentry);
    const movie=run('cutscene',verifyCutscene);
    const objects=Object.values(movie.poses);
    assert.deepEqual(Object.keys(routes).sort(),Object.keys(title).sort());
    const tracked=Object.keys(routes).map(label=>({label,...run(label,verifyRoutes)}));
    const sum=(rows,k)=>rows.reduce((t,row)=>t+row[k],0);
    const all=sum(tracked,'count'),measured=sum(tracked,'comparable');
    const clocks=tracked.map(t=>t.beforeGoalChange);
    const values={
        count:all,near:sum(tracked,'near'),status:sum(tracked,'status'),
        queries:sum(tracked,'queries'),measured,pre:sum(clocks,'count'),preNear:sum(clocks,'near')
    };
    assert.equal(sum(rig,'count'),10600);
    assert.equal(sum(rig,'close'),sum(rig,'count'));
    assert.equal(sum(objects,'close'),7920);
    assert.equal(all,496);
    assert.equal(measured,all,'A low-level query had no paired result');
    // Keep the full denominator and require all previously verified status
    // results. Movement has a separate, incomplete score.
    assert.equal(values.queries,all);
    assert(values.status>=493&&values.near>=305,'Inspect the route regressions');
    const fps=rig.map(s=>s.fps);
    const overview=[
        'The six [animation jobs](Animation.md#check-the-supplied-pose) matched '+count(sum(rig,'close'))+
            ' of '+count(sum(rig,'count'))+' joint poses at 1 mm and 0.25°. Their Simulator runs averaged '+
            Math.min(...fps).toFixed(1)+'–'+Math.max(...fps).toFixed(1)+' fps. The [Timeline demo](Playables.md#inspect-a-timeline) matched '+
            count(sum(objects,'close'))+' poses at 1 cm and 1°. It averaged '+movie.fps.toFixed(1)+' fps with a '+
            movie.p95.toFixed(2)+' ms frame p95.',
        'In [Onslaught](Projects.md#start-a-wave), '+shots.player.shots+' shots and the first wave matched the Unity player over '+
            shots.frames+' updates. The Simulator averaged '+shots.fps.toFixed(1)+' fps. Across nine [AI Navigation scenes](Navigation.md#compare-the-nine-samples), '+
            values.queries+' of '+values.measured+' path search outcomes agreed. Only '+values.near+' of '+all+' agent positions were within 1 cm.'
    ].join('\n\n');
    const rows=['| Unity example | Search result | Agent state | Within 1 cm | Worst gap | Simulator fps | Frame p95 | Over 33.33 ms |',
        '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
    for(const q of tracked){
        const distance=q.worst<.001?'<1 mm':q.worst<1?(q.worst*1000).toFixed(1)+' mm':q.worst.toFixed(2)+' m';
        rows.push('| ['+title[q.label]+'](../Validation/simulator/'+q.label+'.json) | '+
            q.queries+' / '+q.comparable+' | '+q.status+' / '+q.count+' | '+q.near+' / '+q.count+' | '+
            distance+' | '+q.fps.toFixed(1)+' | '+q.p95.toFixed(2)+' ms | '+q.late+' / '+q.frames+' |');
    }
    const table=rows.join('\n')+'\n\nThe search result matched at '+values.queries+' of '+measured+
        ' points. Agent state matched at '+values.status+' of '+all+'. Positions matched within 1 cm at '+
        values.near+' of '+all+'. Before each agent’s first destination difference over 1 cm, '+
        values.preNear+' of '+values.pre+' positions met that tolerance.';
    return {table,overview,values};
}

// Only compare metrics from a single Editor baseline. Endpoints are a subset
// of the all-bones test, and must never be counted twice as a combined score.
export function characterTable(load=label=>JSON.parse(readFileSync('Validation/simulator/'+label+'.json'))){
    const names=['Dummy','Pilot','Teddy'];
    const groups=[
        ['avatar',verifyAvatar,p=>p.avatar.stats,[['endpoints','Reach targets'],['allBones','IK bone poses']]],
        ['muscle',verifyMuscles,p=>p.muscles.metrics,[['bones','Applied poses'],['channels','Channels read back']]],
        ['slope',verifySlope,p=>p.slope.stats,[['idle','Tilted idle'],['stride','Tilted stride']]]
    ];
    const lines=['| Measurement | '+names.join(' | ')+' | Total |','| --- | ---: | ---: | ---: | ---: |'];
    const format=(n,d)=>count(n)+' / '+count(d);
    for(const [kind,verify,metrics,fields] of groups){
        const runs=names.map(name=>{
            const label='pkg'+kind+name.toLowerCase();
            const data=load(label);
            assert.equal(data.label,label);
            assert.equal(data.unity,'6000.7.1f1');
            verify(data);
            return {label,stats:metrics(data)};
        });
        for(const [field,title] of fields){
            let passed=0,tested=0;
            const cells=runs.map(({label,stats})=>{
                const g=stats[field];
                passed+=g.within;
                tested+=g.tested;
                return '['+format(g.within,g.tested)+'](../Validation/simulator/'+label+'.json)';
            });
            lines.push('| '+title+' | '+cells.join(' | ')+' | '+format(passed,tested)+' |');
        }
    }
    return lines.join('\n');
}

export function characterGuide(guide,table=characterTable()){
    const head='| Measurement | Dummy | Pilot | Teddy | Total |';
    const start=guide.indexOf(head),end=guide.indexOf('\n\n',start);
    assert(start>0&&end>start&&start===guide.lastIndexOf(head));
    return guide.slice(0,start)+table+guide.slice(end);
}

export function navigationGuide(guide,table){
    const start=guide.indexOf('| Unity example | Search result |');
    const end=guide.indexOf('\n\n',guide.indexOf('\n\n',start)+2);
    assert(start>0&&end>start&&start===guide.lastIndexOf('| Unity example | Search result |'));
    return guide.slice(0,start)+table+guide.slice(end);
}
