// Meter the stereo blocks actually sent to the output queues. A tap is
// attached on the first read. Sources share a clock with one-shot voices,
// and the listener sums each source once, before Lens spatial processing.
function polyAudioAnalysis(S){
    const taps=new Map(),master={};
    let real,imag,weights,lastWindow;
    function meter(target){
        const key=target||master;
        let tap=taps.get(key);
        if(!tap){
            tap={history:new Float32Array(32768),mix:new Float32Array(32768),cursor:0,used:0};
            taps.set(key,tap);
        }
        tap.frame=S.time.frameCount;
        return tap;
    }
    function add(target,stream,frames,gain){
        if(!frames||!taps.size)return;
        const a=taps.get(target)?.mix,b=taps.get(master)?.mix;
        if(!a&&!b)return;
        const pcm=stream.samples;
        for(let i=0,n=frames*2;i<n;i++){
            const v=pcm[i]*gain;
            if(a)a[i]+=v;
            if(b)b[i]+=v;
        }
        if(a){const t=taps.get(target);t.used=Math.max(t.used,frames*2)}
        if(b){const t=taps.get(master);t.used=Math.max(t.used,frames*2)}
    }
    function flush(){
        for(const [key,t] of taps){
            if(key.$dead||S.time.frameCount-t.frame>300){
                taps.delete(key);
                continue;
            }
            if(!t.used){
                if(t.audible&&(key===master?!S.sounds?.playing():!key.sound?.playing||S.sounds.pause(key.sound))){
                    t.audible=false;t.history.fill(0);
                }
                continue;
            }
            const front=Math.min(t.used,32768-t.cursor);
            t.history.set(t.mix.subarray(0,front),t.cursor);
            if(t.used>front)t.history.set(t.mix.subarray(front,t.used));
            t.cursor=(t.cursor+t.used)&32767;
            t.mix.fill(0,0,t.used);
            t.used=0;t.audible=true;
        }
    }

    function window(n,kind){
        if(weights?.length===n&&kind===lastWindow)return;
        if(real?.length!==n){
            real=new Float64Array(n);imag=new Float64Array(n);
            weights=new Float32Array(n);
        }
        lastWindow=kind;
        for(let i=0;i<n;i++){
            const t=i/n,c=Math.cos(2*Math.PI*t),c2=2*c*c-1,c3=c*(2*c2-1);
            let w=1;
            if(kind===1)w=1-Math.abs(2*t-1);
            if(kind===2)w=.54-.46*c;
            if(kind===3)w=.5-.5*c;
            if(kind===4)w=.42-.5*c+.08*c2;
            if(kind===5)w=.35875-.48829*c+.14128*c2-.01168*c3;
            weights[i]=w;
        }
    }
    function spectrum(t,channel,kind,values){
        // A real signal needs 2N consecutive frames for N bins below
        // Nyquist. Bit-reverse the samples as they leave the ring.
        const n=2*values.length,start=t.cursor-2*n+channel;
        window(n,kind);
        imag.fill(0);
        for(let i=0,j=0;i<n;i++){
            real[j]=t.history[(start+2*i)&32767]*weights[i];
            let bit=n>>1;
            while(bit&&(j&bit)){j^=bit;bit>>=1}
            j^=bit;
        }
        for(let size=2;size<=n;size*=2){
            const half=size>>1,c=Math.cos(2*Math.PI/size),s=-Math.sin(2*Math.PI/size);
            let x=1,y=0;
            for(let k=0;k<half;k++){
                for(let i=k;i<n;i+=size){
                    const j=i+half,a=x*real[j]-y*imag[j],b=x*imag[j]+y*real[j];
                    real[j]=real[i]-a;imag[j]=imag[i]-b;
                    real[i]+=a;imag[i]+=b;
                }
                const u=x*c-y*s;
                y=x*s+y*c;x=u;
            }
        }
        for(let i=0;i<values.length;i++)
            values[i]=Math.fround(Math.sqrt(real[i]*real[i]+imag[i]*imag[i])/n);
    }
    function read(target,freq,args){
        const [samples,channel,kind]=args,allocate=typeof samples==='number';
        if(samples==null)throw S.exception('Missing output buffer','System.ArgumentNullException');
        const n=allocate?samples:samples.length;
        if(!Number.isInteger(n)||n<(freq?64:1)||n>(freq?8192:16384)||(n&(n-1)))
            throw S.exception('Invalid audio analysis buffer length','System.ArgumentException');
        if(channel!==0&&channel!==1)throw S.exception('Use channel 0 or 1','System.ArgumentOutOfRangeException');
        if(freq&&!(Number.isInteger(kind)&&kind>=0&&kind<=5))
            throw S.exception('Invalid FFT window','System.ArgumentOutOfRangeException');
        const values=allocate?S.array(n,0):samples;
        const t=meter(target);
        if(freq)spectrum(t,channel,kind,values);
        else for(let i=0;i<n;i++)values[i]=t.history[(t.cursor+channel+2*(i-n))&32767];
        if(allocate){
            if(S.boxes)S.boxes.tag(values,'System.Single[]');
            return values;
        }
    }
    return {read,add,flush};
}
