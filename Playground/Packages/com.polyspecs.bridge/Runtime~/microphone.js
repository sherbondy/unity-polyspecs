// Mono input is opt-in. The provider owns the frame buffer. A clip owns
// its PCM and remains readable after recording stops or the app pauses.
function polyMicrophone(S,memory,config){
    const provider=config==='local'?S.adapter.microphone:null;
    const label='SPECS Microphone';
    let run=null,closed=false,failed=false;
    const available=()=>!!provider&&!closed&&provider.available!==false;
    const matches=name=>available()&&(name==null||name===''||name===label);
    const invalid=message=>{throw S.exception(message,'System.ArgumentException')};
    function stop(clip){
        if(!run||clip&&clip!==run.clip)return;
        const old=run;
        run=null;
        try{old.input.close()}catch{failed=true}
    }
    function start(name,loop,length,frequency){
        if(!matches(name))invalid('Could not acquire the microphone device');
        if(!Number.isInteger(length)||length<=0||length>3600)invalid('Recording duration must be from 1 to 3600 seconds');
        if(!Number.isInteger(frequency)||frequency<=0)invalid('Sample rate must be positive');
        if(S.paused)return null;
        // Allocate first. A bad request must not interrupt a valid recording.
        const clip=memory.call(null,'Create',['Microphone',length*frequency,1,frequency,false]);
        stop();
        let input=null;
        try{input=provider.open(frequency)}catch{}
        if(!input||!Number.isInteger(input.rate)||input.rate<8000||input.rate>192000){
            try{input?.close()}catch{}
            failed=true;
            return null;
        }
        failed=false;
        run={clip,input,loop:!!loop,position:0,carry:0,sum:0,prior:null};
        return clip;
    }
    function write(r,sample){
        const clip=r.clip;
        clip.samplesData[r.position++]=sample;
        if(r.position<clip.samples)return true;
        if(!r.loop){stop();return false}
        r.position=0;
        return true;
    }
    function fill(r,frame){
        if(!frame)return;
        const {samples,count}=frame,rate=r.input.rate,out=r.clip.frequency;
        if(!ArrayBuffer.isView(samples)||Object.prototype.toString.call(samples)!=='[object Float32Array]'||
            !Number.isInteger(count)||count<0||count>samples.length||count>262144)
            throw Error('Invalid microphone frame');
        // Integer phase crosses callback boundaries. Integrate each source
        // interval for downsampling, interpolate adjacent values for upsampling.
        for(let i=0;i<count;i++){
            const t=samples[i],next=Number.isFinite(t)?Math.max(-1,Math.min(1,t)):0;
            if(out===rate){
                if(!write(r,next))return;
            }else if(out<rate){
                const part=Math.min(out,rate-r.carry);
                r.sum+=part*next;r.carry+=part;
                if(r.carry===rate){
                    if(!write(r,r.sum/rate))return;
                    r.carry=out-part;
                    r.sum=r.carry*next;
                }
            }else{
                const last=r.prior??next;
                r.prior=next;
                r.carry+=out;
                while(r.carry>=rate){
                    r.carry-=rate;
                    if(!write(r,next+(last-next)*(r.carry/out)))return;
                }
            }
        }
    }
    function tick(){
        const r=run;
        if(!r)return;
        if(S.paused||!available()||r.clip.$dead||r.input.failed){stop();return}
        try{
            const frame=r.input.read();
            if(r===run)fill(r,frame);
        }catch{failed=true;stop()}
    }
    function call(name,args){
        const [device,b,c]=args;
        switch(name){
            case '.ctor':return {$type:'Microphone'};
            case 'get_devices':return available()?[label]:[];
            case 'GetDeviceCaps':
                // 0,0 denotes a variable-rate device. The native provider
                // may negotiate a different rate, converted into this clip.
                S.write(b,0);S.write(c,0);return;
            case 'Start':return start(...args);
            case 'IsRecording':return +(!!run&&matches(device));
            case 'GetPosition':return run&&matches(device)?run.position:0;
            case 'End':if(device==null||device===''||device===label)stop();return;
        }
        throw Error('Microphone.'+name);
    }
    function close(){closed=true;stop()}
    return {call,tick,stop,close,available:()=>available()&&!failed};
}
