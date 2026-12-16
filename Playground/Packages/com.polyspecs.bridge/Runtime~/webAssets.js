// Let the platform image decoder handle PNG and JPEG, then hand the result
// to the same procedural Texture2D path used by SetPixels / Apply.
function polyLensWebImage(bytes,ticket){
    const failed=()=>ticket.finish?.({processing:'Image data could not be decoded'});
    try{
        Base64.decodeTextureAsync(Base64.encode(bytes),asset=>{
            if(!ticket.finish)return;
            try{
                const w=asset.getWidth(),h=asset.getHeight();
                if(w<1||h<1||w>4096||h>4096||w*h>4194304)return failed();
                const image=ProceduralTextureProvider.createFromTexture(asset);
                if(image.getWidth()!==w||image.getHeight()!==h)return failed();
                const rgba=new Uint8Array(w*h*4);
                image.control.getPixels(0,0,w,h,rgba);
                ticket.finish({w,h,rgba});
            }catch{failed()}
        },failed);
    }catch{failed()}
}

// PCM WAV files can preserve all source channels and exact frame offsets.
// The file provider may otherwise convert them to its mono output format.
// Only capture the validated data chunk. Never hand network bytes to the
// native decoder that reads compiler-generated tracks.
function polyWaveAudio(bytes){
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(bytes.length<12||v.getUint32(0)!==0x52494646||v.getUint32(8)!==0x57415645)return null;
    const u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true);
    const stop=8+u32(4);
    const invalid=()=>{throw Error('Invalid Wave data')};
    if(stop>bytes.length)invalid();
    let format=0,channels=0,frequency=0,bits=0,block=0,start=0,length=0;
    for(let p=12;p+8<=stop;){
        const type=v.getUint32(p),size=u32(p+4);
        p+=8;
        if(size>stop-p)invalid();
        if(type===0x666d7420){
            if(format||size<16)invalid();
            format=u16(p);channels=u16(p+2);frequency=u32(p+4);
            block=u16(p+12);bits=u16(p+14);
            if(format===65534){
                if(size<40||u16(p+16)<22||u16(p+18)>bits)invalid();
                if(u32(p+28)!==0x00100000||v.getUint32(p+32)!==0x800000aa||v.getUint32(p+36)!==0x00389b71)
                    return null;
                format=u32(p+24);
            }
        }else if(type===0x64617461&&!start){start=p;length=size}
        p+=size+(size&1);
    }
    if(!format||!start||!length||frequency<1||frequency>192000||channels<1||channels>8)invalid();
    if(format!==1&&format!==3)return null;
    const stride=bits/8;
    if(block!==channels*stride||!block||length%block)invalid();
    const frames=length/block;
    let sample;
    if(format===1){
        if(bits===8)sample=p=>(v.getUint8(p)-128)/128;
        if(bits===16)sample=p=>v.getInt16(p,true)/32768;
        if(bits===24)sample=p=>((v.getInt16(p+1,true)<<8)|v.getUint8(p))/8388608;
        if(bits===32)sample=p=>v.getInt32(p,true)/2147483648;
    }else{
        if(bits===32)sample=p=>v.getFloat32(p,true);
        if(bits===64)sample=p=>v.getFloat64(p,true);
    }
    if(!sample)invalid();
    function copy(pcm,offset,frame,count){
        let p=start+frame*block;
        for(let i=0;i<count*channels;i++,p+=stride){
            const f=sample(p);
            pcm[offset+i]=Number.isFinite(f)&&Math.abs(f)<=3.4028234663852886e38?Math.fround(f):0;
        }
    }
    return {frequency,channels,samples:frames,copy};
}

function polyLensWebAudio(bytes,ticket,audioType,contentType,url,options={}){
    const fail=()=>ticket.finish?.({processing:'Unable to decode downloaded audio'});
    function clip(meta){
        const {frequency,channels,samples}=meta;
        if(!Number.isSafeInteger(samples)||samples<1||!Number.isInteger(channels)||channels<1||channels>8||
            !Number.isInteger(frequency)||frequency<1||frequency>192000)throw Error('Invalid audio format');
        return {$type:'AudioClip',$asset:true,$downloaded:true,name:'',frequency,channels,samples,
            length:Math.fround(Math.floor(samples*1000/frequency)/1000),loadState:2,loadType:0,
            loadInBackground:false,preloadAudioData:true,ambisonic:false,streamOnly:!!options.stream};
    }
    try{
        const wave=polyWaveAudio(bytes);
        if(wave&&(options.output||options.muted)){
            const result=clip(wave);
            result.copyFrames=wave.copy;
            return void ticket.finish?.({clip:result});
        }
        const media=require('LensStudio:RemoteMediaModule');
        const resource=DynamicResource.createWithBuffer(bytes);
        media.loadResourceAsAudioTrackAsset(resource,asset=>{
            if(!ticket.finish)return;
            try{
                const track=asset.control;
                let result;
                if(wave){
                    result=clip(wave);result.copyFrames=wave.copy;
                }else{
                    // For platform-only formats use the provider's real frame
                    // shape and clock. Changing sampleRate after opening the
                    // provider does not restore the source format.
                    const frequency=track.sampleRate;
                    const shape=track.getAudioBuffer(new Float32Array(8),1);
                    track.position=0;
                    const channels=shape.y*shape.z;
                    const samples=Math.round(track.duration*frequency);
                    result=clip({frequency,channels,samples});
                    if(options.read||options.effects){
                        if(samples*channels>16777216)return fail();
                        const pcm=new Float32Array(samples*channels);
                        const size=track.getAudioBuffer(pcm,samples);
                        track.position=0;
                        if(size.y*size.z!==channels||!(size.x>0&&size.x<=samples))return fail();
                        result.samples=size.x;
                        result.length=Math.fround(Math.floor(size.x*1000/frequency)/1000);
                        result.samplesData=pcm.subarray(0,size.x*channels);
                    }
                }
                if(!options.muted)result.asset=asset;
                ticket.finish({clip:result});
            }catch{fail()}
        },fail);
    }catch{fail()}
}
