// Linked only for an explicitly enabled microphone input. Do not start
// recording on asset load or resume. Unity Microphone.Start owns capture.
function polyLensMicrophone(track){
    const control=track?.control;
    if(!control||typeof control.getAudioFrame!=='function'||typeof control.start!=='function'||typeof control.stop!=='function')return null;
    function open(frequency){
        let started=false,closed=false,samples=null;
        function close(){
            if(closed)return;
            closed=true;samples=null;
            if(started)control.stop();
        }
        function read(){
            if(closed)return null;
            const size=control.maxFrameSize;
            if(!Number.isInteger(size)||size<=0||size>262144)throw Error('Invalid microphone buffer size');
            if(samples?.length!==size)samples=new Float32Array(size);
            const shape=control.getAudioFrame(samples);
            return {samples,count:shape.x};
        }
        try{
            try{control.sampleRate=frequency}catch{control.sampleRate=48000}
            control.start();started=true;
            return {close,rate:control.sampleRate,read};
        }catch(e){close();return null}
    }
    return {open};
}
