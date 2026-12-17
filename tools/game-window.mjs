// A full game can outlast the maximum Simulator refresh window. Continue
// the same project-scoped run. Reject gaps, rotations and mixed previews.
import assert from 'node:assert/strict';

const tag=/^I [\d:.]+ \[Simulator (\d+)\] \[Bridge\.js:\d+\] \[PolySpecs\] (.*)$/;
function valid(row){
    assert.equal(row.status,'success');
    assert(!row.rotated&&!row.errorsCapped&&!row.printsCapped,'Incomplete Simulator window');
    assert(row.logFile&&Number.isSafeInteger(row.byteOffset)&&row.byteOffset>=0&&
        Number.isSafeInteger(row.newBytes)&&row.newBytes>=0);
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
            assert.equal(first.logFile,row.logFile);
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

export async function followGame(logs,marker,windowMs){
    const tail=()=>logs({mode:'tail',tailBytes:262144});
    const prior=tail();
    const first=logs({mode:'refresh',maxWindowMs:windowMs,untilText:'Race | menu to race'});
    const run=gameWindow(first,prior.errors);
    const until=Date.now()+80*60*1000;
    let heartbeat='';
    while(Date.now()<until){
        await new Promise(ok=>setTimeout(ok,12000));
        const row=tail();
        run.append(row);
        const last=row.prints.filter(p=>tag.test(p)&&p.includes('Race | ')).at(-1);
        if(last&&last!==heartbeat){
            heartbeat=last;
            const message=last.match(tag)[2];
            if(/^Race \| (frame|gate|start|elapsed) [a-z0-9 .]+$/.test(message))console.error(message);
        }
        if(run.contains(marker))return run.finish();
    }
    throw Error('No complete race after 80 minutes');
}
