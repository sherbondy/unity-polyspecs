// Reassemble the exact little-endian trace emitted at the end of a
// Simulator run. Reject truncation, overlap, reordered and noncanonical
// blocks before interpreting any values.
import assert from 'node:assert/strict';

export function readTrace(lines,title,length){
    const prefix=title+' data ';
    assert(Number.isSafeInteger(length)&&length>0&&length<=16*1024*1024);
    const stream=Buffer.allocUnsafe(length);
    let offset=0;
    for(const line of lines){
        if(!line.startsWith(prefix))continue;
        const [,start,text]=/^(\d+) ([a-zA-Z0-9+/=]{1,512})$/.exec(line.slice(prefix.length))||[];
        assert.equal(start,String(offset),'Discontinuous '+title+' capture');
        const block=Buffer.from(text,'base64');
        assert.equal(block.toString('base64'),text);
        assert(offset<length&&block.length===Math.min(384,length-offset));
        block.copy(stream,offset);
        offset+=block.length;
    }
    assert.equal(offset,length,'Incomplete '+title+' capture');
    return stream;
}
