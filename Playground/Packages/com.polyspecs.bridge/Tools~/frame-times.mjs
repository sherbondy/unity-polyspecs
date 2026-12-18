#!/usr/bin/env node
// A single uninterrupted game session. A stream contains integer nanoseconds
// between completed updates and the time inside each update. Preserve order.
import {readFileSync} from 'node:fs';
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

export function frameSummary(run,{skip=0,count=run.entries.length-skip,target=30}={}){
    requireThat(Number.isSafeInteger(skip)&&skip>=0,'Skip must be a non-negative integer');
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

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    try{
        const {values,positionals}=parseArgs({allowPositionals:true,options:{
            skip:{type:'string'},count:{type:'string'},target:{type:'string'},
            simulator:{type:'boolean'},require:{type:'boolean'},help:{type:'boolean'}
        }});
        const usage='node frame-times.mjs <log> [--simulator] [--skip 60] [--count 300] [--target 30] [--require]';
        if(values.help)console.log(usage);
        else{
            requireThat(positionals.length===1,usage);
            const run=readFrameLog(readFileSync(positionals[0],'utf8'),values);
            const options={};
            for(const name of ['skip','count','target'])if(values[name]!==undefined){
                requireThat(/^\d+(?:\.\d+)?$/.test(values[name]),'Expected a number for --'+name);
                options[name]=Number(values[name]);
            }
            const r=frameSummary(run,options);
            console.log(JSON.stringify(r,null,2));
            if(values.require&&(!r.meetsRate||!r.meetsP95))process.exitCode=2;
        }
    }catch(error){console.error(error.message);process.exitCode=1}
}
