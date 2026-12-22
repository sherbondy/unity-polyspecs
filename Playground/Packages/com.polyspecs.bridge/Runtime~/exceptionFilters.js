// CLI first pass searches outward while protected frames are still live.
// Only programs containing an exception filter install this dispatcher.
function polyExceptionFilters(R){
    const stack=[],resume={};
    let floor=0;
    function run(body){
        const frame={search:null,incoming:null};
        stack.push(frame);
        try{return body(0,null,frame)}
        finally{stack.pop()}
    }
    function* steps(body){
        const frame={search:null,incoming:null};
        stack.push(frame);
        try{return yield* body(0,null,frame)}
        finally{stack.pop()}
    }
    // An exception filter must run synchronously on the first pass.
    function predicate(body,offset,error){
        return test((p,e,f)=>R.drain(body(p,e,f)),offset,error);
    }
    function test(body,offset,error){
        // Calls inside a predicate can have catches of their own. A managed
        // exception escaping the predicate means false, with the original
        // error preserved. Host traps and the instruction limit must escape.
        const previous=floor;
        floor=stack.length;
        try{return body(offset,error,null)===true}
        catch(e){if(!R.catchable(e))throw e;return false}
        finally{floor=previous}
    }
    function search(frame,error){
        // endfinally throws the private continuation when unwinding. A
        // normal leave uses an integer destination in the same IL slot.
        if(error?.resume===resume)return error;
        if(!R.catchable(error))throw error;
        const incoming=frame.incoming;
        frame.incoming=null;
        if(incoming&&incoming.error===error)return incoming;
        for(let i=stack.length-1;i>=floor;--i){
            const owner=stack[i],handler=owner.search(error);
            if(handler>=0)return {resume,error,owner,handler};
        }
        return {resume,error,owner:null,handler:-1};
    }
    function propagate(plan){
        // Pass the decision along with the original managed error. The
        // runtime, user callbacks and task builders only see that error.
        if(stack.length-1>floor)stack[stack.length-2].incoming=plan;
        throw plan.error;
    }
    return {run,test,search,propagate,steps,predicate};
}
