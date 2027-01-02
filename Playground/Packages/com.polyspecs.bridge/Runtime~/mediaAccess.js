// SnapOS owns permission prompts. These operations only inspect access
// to opted-in providers. An authorization request never starts a capture.
function polyMediaAccess(S){
    const waiting=new Set();
    function has(mask){
        if(S.paused||!mask||mask&~3)return 0;
        if((mask&1)&&!S.ar?.camera?.accessible())return 0;
        if((mask&2)&&!S.sounds?.microphone?.available())return 0;
        return 1;
    }
    function request(mask){
        const op={$type:'AsyncOperation',isDone:0,progress:0,priority:0,allowSceneActivation:1};
        waiting.add({op,mask,frame:S.time.frameCount});
        return op;
    }
    function tick(){
        for(const entry of waiting){
            if(entry.frame===S.time.frameCount)continue;
            waiting.delete(entry);
            const {mask,op}=entry;
            if(mask&1)S.ar?.camera?.retry();
            has(mask);
            op.progress=op.isDone=1;
            try{if(op.completed)S.broadcast(op.completed,[op])}
            catch(e){S.reportCallback(e,'Application.RequestUserAuthorization')}
        }
    }
    return {has,request,tick};
}
