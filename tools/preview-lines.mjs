// The MCP transport returns at most 200 print records even when a
// Simulator run reaches its requested sentinel. Keep each run isolated.
// Only project observers may recover data, never user console text.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {basename,isAbsolute} from 'node:path';
import {lstatSync} from 'node:fs';

const prefix=/^I [\d:.]+ (\[Simulator \d+\] \[Bridge\.js:\d+\] \[PolySpecs\] .*)$/;
const tag=/^\[Simulator (\d+)\]/;
function readWindow({byteOffset,newBytes,logFile},number){
    assert(isAbsolute(logFile)&&/^LensStudioLog-[\w-]+\.txt$/.test(basename(logFile)));
    const info=lstatSync(logFile);
    assert(info.isFile()&&info.size>=byteOffset+newBytes,'Simulator log was rotated');
    // Arguments are positional. Filter at the source and bound the window
    // to the bytes actually collected for this one refresh.
    const script=`tail -c "+$1" "$2" | head -c "$3" | awk -v tag="[Simulator $4] [Bridge.js:" '
        $1=="I" && index($0,tag) && index($0,"[PolySpecs] ") {print substr($0,index($0,tag))}
        ($1=="E" || $1=="F") {print "unexpected error"}'`;
    return execFileSync('/bin/sh',['-c',script,'window',String(byteOffset+1),logFile,String(newBytes),number],
        {encoding:'utf8',maxBuffer:4*1024*1024,env:{LC_ALL:'C',PATH:'/usr/bin:/bin'}})
        .split(/\r?\n/).filter(Boolean);
}
export function projectPrints(result,waitFor,read=readWindow){
    if(!result.printsCapped)return result.prints;
    assert(!result.rotated&&!result.errorsCapped&&result.status==='success'&&result.untilTextSeen&&waitFor,
        'Incomplete Simulator window');
    assert(Number.isSafeInteger(result.byteOffset)&&result.byteOffset>=0&&Number.isSafeInteger(result.newBytes)&&
        result.newBytes>0&&result.newBytes<=4*1024*1024,'Unsafe log window');
    const head=result.prints.map(s=>prefix.exec(s)?.[1]).filter(Boolean);
    const number=tag.exec(head[0])?.[1];
    assert(number&&head.length>=2&&head.every(s=>tag.exec(s)?.[1]===number),'Mixed Simulator instances');
    const full=read(result,number);
    assert(full.length>=head.length&&head.every((s,i)=>s===full[i]),'Simulator window does not match MCP');
    assert(full.every(s=>tag.exec(s)?.[1]===number&&s.includes('[PolySpecs] ')),'Incomplete or contaminated log');
    assert(full.filter(s=>s.includes('ready | ')).length===1&&full.filter(s=>s.includes(waitFor)).length===1,
        'Ambiguous or incomplete project run');
    return full;
}
