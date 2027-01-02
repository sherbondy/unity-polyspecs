// One pinned survey name can reach several overloads through either
// a native binding or a compiled method. Count it once across both.
export function replayState(row){
    if(row===undefined)return 'outside';
    if(row[2]||row[4])return 'hit';
    if(row[1]||row[3])return 'idle';
    return row[0]?'absent':'unmatched';
}

export function replayTotals(rows){
    const counts={hit:0,idle:0,absent:0,unmatched:0,outside:0};
    for(const row of rows)counts[replayState(row)]++;
    return counts;
}
