#!/usr/bin/env node
// A single uninterrupted game session. A stream contains integer nanoseconds
// between completed updates and the time inside each update. Preserve order.
import {readFileSync,statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

function requireThat(ok,reason){
    if(!ok)throw new Error(reason);
}
const prefix='Frame intervals | ';
export function readFrameLog(lines,{simulator=false}={}){
    const entries=[];
    let clock='',source='';
    for(const input of typeof lines==='string'?lines.split(/\r?\n/):lines){
        const line=input.trim(),i=line.indexOf(prefix);
        if(i<0)continue;
        const header=line.slice(0,i);
        const channel=header.match(/\[(Simulator|Preview) (\d+)\]/);
        if(simulator&&channel?.[1]!=='Simulator')continue;
        const origin=channel?channel[1]+' '+channel[2]:'Log';
        if(source)requireThat(source===origin,'Mixed sources. Isolate one Simulator or device session.');
        source=origin;
        const payload=line.slice(i+prefix.length);
        if(payload.startsWith('begin ')){
            requireThat(!clock,'Multiple starts. Use one uninterrupted session.');
            clock=payload.slice(6);
            requireThat(clock==='ms'||clock==='ns','Unknown clock source');
            continue;
        }
        requireThat(clock,'Missing start of recording');
        requireThat(payload!=='clock fault','Clock changed during capture');
        const parts=payload.split(' '),first=parts.shift(),number=parts.shift();
        requireThat(first===String(entries.length+1),'Gap or duplicate in frame log');
        requireThat(parts.length>0&&parts.length<=24&&number===String(parts.length),'Invalid block size');
        for(const token of parts){
            const m=/^(\d{1,16}):(\d{1,16})$/.exec(token);
            requireThat(m,'Invalid frame record');
            const ns=Number(m[1]),cpu=Number(m[2]);
            requireThat(Number.isSafeInteger(ns)&&cpu<=ns,'Invalid frame duration');
            entries.push([ns,cpu]);
        }
    }
    requireThat(clock&&entries.length,'No completed frame intervals found');
    return {source,clock,entries};
}

function bounds(series){
    const x=series.slice().sort((a,b)=>a-b);
    const ms=n=>n/1e6;
    const sum=x.reduce((a,b)=>a+b,0);
    requireThat(Number.isSafeInteger(sum),'Capture is too long');
    const pct=n=>ms(x[Math.ceil(n*x.length/100)-1]);
    return {mean:ms(sum)/x.length,p50:pct(50),p95:pct(95),p99:pct(99),peak:ms(x.at(-1))};
}

// A fixed-duration run keeps the entire frame that crosses the deadline.
// Dropping or shortening that frame would hide long end-of-run stalls.
function durationCount(entries,skip,seconds){
    const ns=Math.round(seconds*1e9);
    requireThat(Number.isFinite(seconds)&&Number.isSafeInteger(ns)&&ns>0,'Invalid duration in seconds');
    let total=0;
    for(let i=skip;i<entries.length;i++){
        total+=entries[i][0];
        if(total>=ns)return i-skip+1;
    }
    throw new Error('Incomplete duration. Record for longer after warmup.');
}

export function frameSummary(run,{skip=0,count,seconds,target=30}={}){
    requireThat(Number.isSafeInteger(skip)&&skip>=0,'Skip must be a non-negative integer');
    if(seconds!==undefined){
        requireThat(count===undefined,'Choose either --count or --seconds');
        count=durationCount(run.entries,skip,seconds);
    }else if(count===undefined)count=run.entries.length-skip;
    requireThat(Number.isSafeInteger(count)&&count>0&&count<=run.entries.length-skip,'Incomplete measurement window');
    requireThat(Number.isFinite(target)&&target>0&&target<=1000,'Expected target in (0, 1000]');
    const slice=run.entries.slice(skip,skip+count);
    const wall=slice.map(x=>x[0]),ticks=slice.map(x=>x[1]);
    const elapsedNs=wall.reduce((a,b)=>a+b,0);
    requireThat(elapsedNs>0,'Clock did not advance');
    const fps=count*1e9/elapsedNs;
    const missed=wall.filter(t=>t*target>1e9).length;
    const frameMs=bounds(wall),tickMs=bounds(ticks);
    return {source:run.source,clock:run.clock,available:run.entries.length,skip,count,elapsedNs,
        target,fps,frameMs,tickMs,missed,slowest:skip+wall.indexOf(wall.reduce((a,b)=>Math.max(a,b),0))+1,
        meetsRate:fps>=target,meetsP95:missed*100<=count*5};
}

function midpoint(numbers){
    const sorted=numbers.slice().sort((a,b)=>a-b),i=sorted.length>>1;
    return sorted.length%2?sorted[i]:(sorted[i-1]+sorted[i])/2;
}

// Report each pair before computing the median change. Independent medians
// on either side can erase a regression on a slower device.
export function compareFrameRuns(baseline,candidate,options={}){
    requireThat(baseline.length&&baseline.length===candidate.length,'Supply one baseline per candidate run');
    const first=baseline[0];
    const origin=run=>run.source?.replace(/^(Preview|Simulator) \d+$/,'$1');
    const summarize=run=>{
        requireThat(run.clock===first.clock&&origin(run)===origin(first),'Mixed capture sources or clock resolutions');
        return frameSummary(run,options);
    };
    const pairs=baseline.map((run,i)=>{
        const before=summarize(run),after=summarize(candidate[i]);
        const delta={fps:after.fps-before.fps,frameP95Ms:after.frameMs.p95-before.frameMs.p95,
            tickP95Ms:after.tickMs.p95-before.tickMs.p95,missedFraction:after.missed/after.count-before.missed/before.count};
        return {before,after,delta};
    });
    if(options.seconds===undefined)
        requireThat(pairs.every(p=>p.before.count===pairs[0].before.count&&p.after.count===p.before.count),
            'Unequal frame counts. Choose a common --count or --seconds window.');
    const medianChange=Object.fromEntries(Object.keys(pairs[0].delta).map(k=>[k,midpoint(pairs.map(p=>p.delta[k]))]));
    return {pairs,medianChange,meetsRate:pairs.every(p=>p.after.meetsRate),meetsP95:pairs.every(p=>p.after.meetsP95)};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    try{
        const {values,positionals}=parseArgs({allowPositionals:true,options:{
            skip:{type:'string'},count:{type:'string'},seconds:{type:'string'},target:{type:'string'},
            baseline:{type:'string',multiple:true},
            simulator:{type:'boolean'},require:{type:'boolean'},help:{type:'boolean'}
        }});
        const usage='node frame-times.mjs [--baseline old.log] <log> [--simulator] [--skip 60] [--count 300 | --seconds 600] [--target 30] [--require]';
        if(values.help)console.log(usage);
        else{
            requireThat(positionals.length===(values.baseline?.length??1),usage);
            const used=new Set();
            const read=file=>{
                const {dev,ino}=statSync(file,{bigint:true}),key=dev+':'+ino;
                requireThat(!used.has(key),'Use a separate log for each run');
                used.add(key);
                return readFrameLog(readFileSync(file,'utf8'),values);
            };
            const options={};
            for(const name of ['skip','count','seconds','target'])if(values[name]!==undefined){
                requireThat(/^\d+(?:\.\d+)?$/.test(values[name]),'Expected a number for --'+name);
                options[name]=Number(values[name]);
            }
            const r=values.baseline?compareFrameRuns(values.baseline.map(read),positionals.map(read),options):
                frameSummary(read(positionals[0]),options);
            console.log(JSON.stringify(r,null,2));
            if(values.require&&(!r.meetsRate||!r.meetsP95))process.exitCode=2;
        }
    }catch(error){console.error(error.message);process.exitCode=1}
}
