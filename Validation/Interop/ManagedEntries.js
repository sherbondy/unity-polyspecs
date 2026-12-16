// Validation only. Observe the original compiled methods through their
// normal dispatch table, including overloads. No return or input is changed.
const createManagedScene=polyScene;
let enteredManaged;
polyScene=function(doc,program,adapter,native){
    const calls=enteredManaged={compiled:0,entered:0,names:Object.create(null)};
    const observed=program.map((body,id)=>{
        const symbol=doc.symbols[id];
        if(!symbol.startsWith('TMPro.'))return body;
        if(typeof body!=='function')throw Error('Uncompiled method '+symbol);
        calls.compiled++;
        let seen=false;
        return function(runtime,args){
            if(!seen){seen=true;calls.entered++}
            calls.names[symbol]=(calls.names[symbol]||0)+1;
            return body(runtime,args);
        };
    });
    return createManagedScene(doc,observed,adapter,native);
};
function reportEntries(...names){
    const {compiled,entered,names:counts}=enteredManaged;
    const calls={};
    for(const name of names){
        const count=counts['TMPro.'+name];
        if(!count)throw Error('Method never entered '+name);
        calls[name]=count;
    }
    print('[PolySpecs] Compiled controls '+JSON.stringify({compiled,entered,calls}));
}
