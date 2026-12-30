// Match public declarations exactly. An emitted body is evidence for a
// managed route only when a replay actually entered that body. A binding
// slot on the same declaration cannot stand in for that entry.
export const maxReportBytes=32*1024*1024;
const routes=new Map([['binding','Binding'],['managed','C#'],['blocked','Blocked'],['seen','Seen'],['unavailable','Unavailable']]);
export function compareBuild(report,inventory){
    const refs=report?.apiReferences;
    if(!refs||typeof refs!=='object'||Array.isArray(refs)||typeof report.unity!=='string'||
        !/^6000\.7\.\d+[abfp]\d+(?:c\d+)?$/.test(report.unity))
        throw Error('Choose a Unity 6.7 PolySpecs report with an apiReferences table.');
    const items=new Map();
    let outside=0,fields=0,matched=0,pending=0,unresolved=0;
    for(const [key,value] of Object.entries(refs)){
        if(!key.includes('::')||!(value==='field'||routes.has(value)))
            throw Error('Unexpected declaration in the build report.');
        if(value==='field'){fields++;continue}
        items.set(key,value);
    }
    const rows=new Map();
    for(const entry of inventory){
        const id=entry.owner+'::'+entry.method;
        if(!items.has(id))continue;
        const kind=items.get(id),path=routes.get(kind);
        const compiled=kind==='binding'||kind==='managed';
        const ran=compiled&&entry.paths.some(([,bit,route])=>route===path&&bit>=0);
        const status=ran?'match':compiled?'test':'inspect';
        rows.set(entry,{path,status});
        if(ran)matched++;
        else if(compiled)pending++;
        else unresolved++;
        items.delete(id);
    }
    outside=items.size;
    return {rows,matched,pending,unresolved,outside,fields};
}
