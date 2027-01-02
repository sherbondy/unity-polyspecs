// Each phase has a fixed layout from an independent Unity Player.
// Compare numbers exactly unless a float channel has an explicit tolerance.
// A rule selects half-open field ranges in one repeating record. The phase
// index is zero based. Discrete state never inherits a numeric tolerance.
import assert from 'node:assert/strict';
import {pairedValues} from './paired-values.mjs';

function fields(obj,required,optional=[]){
    assert(obj && typeof obj==='object' && !Array.isArray(obj));
    for(const key of required)assert(Object.hasOwn(obj,key),'Missing '+key);
    for(const key of Object.keys(obj))assert(required.includes(key)||optional.includes(key),'Unexpected '+key);
}
function natural(n,max=1_000_000){
    assert(Number.isSafeInteger(n)&&n>0&&n<=max,'Invalid count '+n);
}
function name(s){
    assert.equal(typeof s,'string');
    assert.match(s,/^[A-Z][A-Za-z0-9]+$/);
}

export function channels(stages,rules=[]){
    assert(Array.isArray(stages)&&Array.isArray(rules));
    natural(stages.length,4096);
    let total=0;
    const plans=stages.map(stage=>{
        assert(Array.isArray(stage)&&stage.length===2);
        assert.equal(typeof stage[0],'string');
        assert.match(stage[0],/^[^|\n\r]+$/);
        natural(stage[1]);
        total+=stage[1];
        natural(total);
        return new Float64Array(stage[1]);
    });
    for(const rule of rules){
        fields(rule,['stride','ranges','below'],['phases','skip']);
        const {stride,ranges,below,phases,skip=0}=rule;
        assert(Number.isSafeInteger(skip)&&skip>=0,'Invalid record header');
        natural(stride);
        assert(Number.isFinite(below)&&below>0);
        const ids=phases===undefined?plans.map((_,i)=>i):phases;
        assert(Array.isArray(ids)&&ids.length&&Array.isArray(ranges)&&ranges.length);
        for(const i of ids){
            assert(Number.isSafeInteger(i)&&i>=0&&i<plans.length,'Unknown phase');
            const plan=plans[i];
            // Some records follow counts, flags, or an exact index buffer.
            assert(skip<plan.length,'Missing records after header');
            assert.equal((plan.length-skip)%stride,0,'Incomplete record in '+stages[i][0]);
            for(const interval of ranges){
                assert(Array.isArray(interval)&&interval.length===2);
                const [a,b]=interval;
                assert(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=0&&a<b&&b<=stride,'Field range');
                for(let start=skip;start<plan.length;start+=stride){
                    for(let j=start+a;j<start+b;j++){
                        assert.equal(plan[j],0,'Overlapping tolerance rules');
                        plan[j]=below;
                    }
                }
            }
        }
    }
    return (a,b,i,j)=>Number.isFinite(a)&&Number.isFinite(b)&&(a===b||Math.abs(a-b)<plans[i][j]);
}

export function indexComparisons(data,profiles){
    fields(data,['schema','topics']);
    assert.equal(data.schema,1);
    assert(Array.isArray(data.topics)&&data.topics.length);
    const readers=new Map(),groups=[],entries=[],timed=[],open=[];
    for(const topic of data.topics){
        fields(topic,['title','intro','labs']);
        for(const text of [topic.title,topic.intro]){
            assert.equal(typeof text,'string');
            assert.match(text,/^[^|\n\r]+$/);
        }
        const keys=Object.keys(topic.labs);
        fields(topic.labs,keys);
        natural(keys.length);
        const order=[];
        for(const title of keys){
            name(title);
            const id=title.toLowerCase(),row=topic.labs[title];
            assert(!readers.has(id),'Duplicate project '+id);
            fields(row,['summary','stages','checks','methods','calls'],['extra','tolerances','difference','completeExcept']);
            const {summary,stages,checks,methods,calls,extra=[],tolerances,completeExcept}=row;
            assert.equal(typeof summary,'string');
            assert.match(summary,/^[^|\[\]\n\r]+$/);
            for(const n of [checks,methods,calls])natural(n);
            const accept=channels(stages,tolerances);
            assert(Object.hasOwn(profiles,title)&&profiles[title].sections===stages.length,'Profile '+title);
            const sources=['Players/'+title+'/Runtime/'+title+'Trial.cs'];
            assert(Array.isArray(extra));
            for(const source of extra){
                assert.equal(typeof source,'string');
                assert(/^[a-z][a-z0-9-]*\.json$/.test(source)||
                    source.startsWith('Players/'+title+'/')&&(
                        /^Players\/[A-Za-z0-9]+\/(?:Editor|Runtime)\/[A-Za-z0-9]+\.cs(?:\.meta)?$/.test(source)||
                        /^Players\/[A-Za-z0-9]+\/Fixtures\/(?:sources\.json|[A-Za-z0-9]+\.shader)$/.test(source)),
                    'Invalid extra input');
                assert(!sources.includes(source),'Repeated input');
                sources.push(source);
            }
            const reader=pairedValues({title,stages,checks,methods,calls,sources,accept,completeExcept});
            readers.set(id,Object.freeze({title,...reader}));
            const entry=[id,summary,reader.verify];
            // An open comparison belongs in the difference report alone.
            // Keep the ordinary verifier and every channel rule intact.
            if(Object.hasOwn(row,'difference')){
                const {difference}=row;
                fields(difference,['reason','missed']);
                assert.equal(typeof difference.reason,'string');
                assert.match(difference.reason,/^[^|\[\]\n\r]+$/);
                assert(difference.reason.trim());
                natural(difference.missed,stages.reduce((s,[,n])=>s+n,0));
                open.push({id,title,summary,...difference});
            }
            else if(profiles[title].timing)timed.push(entry);
            else {entries.push(entry);order.push(id)}
        }
        if(order.length)groups.push([topic.title,topic.intro,order]);
    }
    function reader(title){
        name(title);
        const item=readers.get(title.toLowerCase());
        assert(item&&item.title===title,'Unknown comparison '+title);
        return item;
    }
    return {reader,groups,entries,timed,open};
}
