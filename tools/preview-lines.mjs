// The MCP transport caps record count and can also stop at a byte limit
// without setting printsCapped. The collector still sees the final marker.
// Require a matching prefix and isolate each run by its Simulator id.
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
    // to the bytes actually collected for this one refresh. Studio's own
    // analytics transmitter can report authentication errors while the
    // Simulator runs. Exclude just that host diagnostic. Preserve every
    // Simulator error, every other error and all fatal log entries.
    const script=`tail -c "+$1" "$2" | head -c "$3" | awk -v tag="[Simulator $4] [Bridge.js:" '
        $1=="I" && index($0,tag) && index($0,"[PolySpecs] ") {print substr($0,index($0,tag))}
        $1=="E" && $3=="StudioKit/Analytics/Src/Blizzard/Transmitter/OverNetworkTransmitter.cpp:69" &&
            !index($0,"[Simulator ") && !index($0,"[Bridge.js:") &&
            $0 ~ /Failed to send event, error: Host requires authentication$/ {next}
        ($1=="E" || $1=="F") {print "unexpected error"}'`;
    return execFileSync('/bin/sh',['-c',script,'window',String(byteOffset+1),logFile,String(newBytes),number],
        {encoding:'utf8',maxBuffer:4*1024*1024,env:{LC_ALL:'C',PATH:'/usr/bin:/bin'}})
        .split(/\r?\n/).filter(Boolean);
}
// The binary stream can contain e.g. "FAIL" by chance. Ignore that token
// only inside a canonical, aligned payload of the expected record type.
// The corresponding decoder still checks offsets, identity and totals.
export function hasRuntimeFailure(line,stream){
    if(!/FAULT|FAIL|Exception/.test(line))return false;
    const match=/^(Pose data|Fabric|Hinge frames) ([1-9]\d*) (0|[1-9]\d*) ([A-Za-z0-9+/]{1,512}={0,2})$/.exec(line);
    if(!match||stream!==match[1])return true;
    const [,kind,frame,offset,payload]=match;
    if(kind==='Pose data'&&![1,15,30,45,60].includes(+frame))return true;
    if(kind==='Fabric'&&+frame>110)return true;
    if(kind==='Hinge frames'&&(+frame>100||(+frame>4&&+frame%10!==0)))return true;
    if(!Number.isSafeInteger(+offset)||+offset%384!==0)return true;
    const bytes=Buffer.from(payload,'base64');
    return bytes.length>384||bytes.length%4!==0||bytes.toString('base64')!==payload;
}
export function projectPrints(result,waitFor,read=readWindow){
    const short=waitFor&&result.untilTextSeen&&!result.prints.some(line=>line.includes(waitFor));
    if(!result.printsCapped&&!short)return result.prints;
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
    assert(full.filter(s=>/\bready \| \d+ objects\b/.test(s)).length===1&&full.filter(s=>s.includes(waitFor)).length===1,
        'Ambiguous or incomplete project run');
    return full;
}
