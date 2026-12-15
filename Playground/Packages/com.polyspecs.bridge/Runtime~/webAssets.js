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

// Buffered game audio uses Snap's decoder. The Clip timeline is expressed
// in source samples when a WAV format header is available.
function polyLensWebAudio(bytes,ticket,audioType,contentType,url){
    const fail=()=>ticket.finish?.({processing:'Unable to decode downloaded audio'});
    try{
        const media=require('LensStudio:RemoteMediaModule');
        const resource=DynamicResource.createWithBuffer(bytes);
        media.loadResourceAsAudioTrackAsset(resource,asset=>{
            if(!ticket.finish)return;
            try{
                const track=asset.control,length=track.duration;
                let frequency=track.sampleRate,channels=0;
                const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
                if(bytes.length>=36&&view.getUint32(0)===0x52494646&&view.getUint32(8)===0x57415645){
                    for(let pos=12;pos+16<=bytes.length;){
                        const size=view.getUint32(pos+4,true);
                        if(view.getUint32(pos)===0x666d7420&&size>=16){
                            channels=view.getUint16(pos+10,true);frequency=view.getUint32(pos+12,true);break;
                        }
                        pos+=8+size+(size&1);
                    }
                }
                if(!channels){
                    const shape=track.getAudioFrame(new Float32Array(track.maxFrameSize*4));
                    channels=shape.y*shape.z;track.position=0;
                }
                if(!(frequency>0&&channels>0&&length>0))return fail();
                ticket.finish({clip:{$type:'AudioClip',$asset:true,$downloaded:true,asset,name:url.split('?')[0].split('/').pop(),
                    frequency,channels,length,samples:Math.round(length*frequency),loadState:2,loadInBackground:0,preloadAudioData:0,ambisonic:0}});
            }catch{fail()}
        },fail);
    }catch{fail()}
}
