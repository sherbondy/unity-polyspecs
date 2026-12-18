// A full game can outlast the maximum Simulator refresh window. Continue
// the same project-scoped run. Reject gaps, rotations and mixed previews.
import assert from 'node:assert/strict';
import {basename,isAbsolute,resolve} from 'node:path';
import {lstatSync,fstatSync,openSync,readSync,closeSync} from 'node:fs';

const tag=/^I [\d:.]+ \[Simulator (\d+)\] \[Bridge\.js:\d+\] \[PolySpecs\] (.*)$/;
function valid(row){
    assert(row.status==='success','Simulator logs unavailable');
    assert(!row.rotated&&!row.errorsCapped&&!row.printsCapped,'Incomplete Simulator window');
    assert(row.logFile&&Number.isSafeInteger(row.byteOffset)&&row.byteOffset>=0&&
        Number.isSafeInteger(row.newBytes)&&row.newBytes>=0);
    assert(Number.isSafeInteger(row.byteOffset+row.newBytes),'Invalid log offset');
    return row.byteOffset+row.newBytes;
}
export function gameWindow(first,prior=[]){
    const result={...first,prints:[]},before=new Set(prior);
    let end=valid(first),number=null,starts=0,complete=false;
    function read(events){
        for(const event of events){
            const row=event.match(tag);
            if(!row)continue;
            number??=row[1];
            assert.equal(row[1],number,'Simulator instance changed');
            if(/ready \| \d+ objects \|/.test(row[2]))++starts;
            assert(starts<=1,'Simulator restarted the game');
            assert(!/FAULT|FAIL|Exception/.test(row[2]),'Runtime failure in game');
            result.prints.push(event);
        }
        assert.equal(starts,1,'Missing initial game scene');
        assert(result.prints.length<5000,'Unbounded observer log');
    }
    assert(!first.errors.length,'Simulator errors or warnings in game startup');
    read(first.prints);
    return {
        contains(marker){return result.prints.some(p=>p.includes(marker))},
        append(row){
            assert(!complete,'Simulator run already closed');
            const next=valid(row);
            assert(first.logFile===row.logFile,'Simulator log changed');
            assert(next>=end&&row.byteOffset<=end,'Simulator log gap');
            // A tail may contain a host warning from before the refresh.
            // Only exact timestamped rows seen *before* startup can recur.
            assert(!row.errors.some(e=>!before.has(e)),'Simulator errors or warnings during game');
            const head=result.prints.at(-1);
            const index=row.prints.indexOf(head);
            assert(index>=0&&index===row.prints.lastIndexOf(head),'No unique overlapping Simulator line');
            read(row.prints.slice(index+1));
            end=next;
        },
        finish(){
            assert(!complete);complete=true;
            result.newBytes=end-first.byteOffset;
            return result;
        }
    };
}

// A long Simulator run may outlive the process that launched it. Resume
// observation only in a fresh, single-project Studio log. Match all of
// MCP's overlapping lines byte for byte. Reject a restart or a prior win.
// No prior Console text, paths or MCP credentials go into a receipt.
export function runningGame(bytes,project,tail,marker,firstStep){
    const end=valid(tail);
    assert(tail.mode==='tail'&&!tail.truncated&&tail.errors.length===0&&end===bytes.length,
        'Missing or incomplete live Simulator window');
    assert(isAbsolute(project)&&project===resolve(project)&&firstStep&&marker,'Missing game identity');
    const events=bytes.toString('utf8').split(/\r?\n/);
    const reset=/^I [\d:.]+ .*\[Simulator (\d+)\] Lens has been reset$/;
    const print=/^(I [\d:.]+) .*?(\[Simulator \d+\] \[Bridge\.js:\d+\] \[PolySpecs\] .*)$/;
    let opened=false,started=false,instance=null;
    const prints=[];
    for(const line of events){
        if(line.includes('.esproj')){
            assert(!opened&&!started&&line.trimEnd().endsWith(' '+project+'/PolySpecs.esproj'),
                'Studio log does not identify a single project');
            opened=true;
        }
        if(!opened){
            assert(!print.test(line)&&!reset.test(line),'Previous Simulator session');
            continue;
        }
        const launch=reset.exec(line);
        if(launch){
            assert(!prints.length,'Simulator restarted before reattachment');
            instance??=launch[1];
            assert.equal(launch[1],instance,'Multiple Simulators');
            started=true;
        }
        if(!started){
            assert(!print.test(line),'Game started before preview reset');
            continue;
        }
        assert(!/^[WEF] /.test(line),'A warning or error interrupted the game');
        const event=print.exec(line);
        if(event){
            const value=event[1]+' '+event[2];
            assert.equal(tag.exec(value)?.[1],instance,'Simulator changed');
            prints.push(value);
        }
    }
    const live=tail.prints.filter(p=>tag.test(p));
    assert(started&&live.length>=2,'Missing live game history');
    assert(prints.length>=live.length&&live.every((row,i)=>row===prints[prints.length-live.length+i]),
        'MCP differs from Studio log');
    assert(prints.some(p=>p.includes(firstStep))&&!prints.some(p=>p.includes(marker)),
        'Expected an unfinished live game');
    const run=gameWindow({mode:tail.mode,status:tail.status,logFile:tail.logFile,
        byteOffset:0,newBytes:end,prints,errors:[]});
    run.append(tail);
    return run;
}

function observe(project,tail,marker,firstStep){
    const file=tail.logFile,limit=valid(tail);
    assert(isAbsolute(file)&&/^LensStudioLog-[\w-]+\.txt$/.test(basename(file)));
    const info=lstatSync(file);
    assert(info.isFile()&&info.size>=limit&&limit<=32*1024*1024&&info.birthtimeMs>0,'Unsafe log window');
    for(const name of ['Assets/Bridge.js','../PolySpecs.spk','../scene.json','../report.json']){
        const item=lstatSync(resolve(project,name));
        assert(item.isFile()&&item.mtimeMs<info.birthtimeMs,'Project changed during preview');
    }
    const bytes=Buffer.alloc(limit),fd=openSync(file,'r');
    try{
        const opened=fstatSync(fd);
        assert(opened.dev===info.dev&&opened.ino===info.ino&&opened.isFile(),'Simulator log replaced');
        assert.equal(readSync(fd,bytes,0,limit,0),limit,'Simulator log rotated');
    }finally{closeSync(fd)}
    return runningGame(bytes,resolve(project),tail,marker,firstStep);
}

export async function followGame(logs,marker,windowMs,game='Race',runningProject=null){
    assert(game==='Race'||game==='Ascent');
    const budget=game==='Ascent'?200:80;
    const firstStep=game==='Ascent'?'Ascent | Level1 ':'Race | menu to race';
    const tail=()=>logs({mode:'tail',tailBytes:262144});
    const prior=tail();
    const run=runningProject?observe(runningProject,prior,marker,firstStep):
        gameWindow(logs({mode:'refresh',maxWindowMs:windowMs,untilText:firstStep}),prior.errors);
    if(run.contains(marker))return run.finish();
    const until=Date.now()+budget*60*1000;
    let heartbeat='';
    while(Date.now()<until){
        await new Promise(ok=>setTimeout(ok,12000));
        const row=tail();
        run.append(row);
        const last=row.prints.filter(p=>tag.test(p)&&p.includes(game+' | ')).at(-1);
        if(last&&last!==heartbeat){
            heartbeat=last;
            const message=last.match(tag)[2];
            if(/^(?:Race|Ascent) \| (frame|gate|checkpoint|point|staff|combo|retry|switch|Level2|travel|start|elapsed) [a-z0-9 .]+$/.test(message))console.error(message);
        }
        if(run.contains(marker))return run.finish();
    }
    throw Error('No complete '+game+' run after '+budget+' minutes');
}
