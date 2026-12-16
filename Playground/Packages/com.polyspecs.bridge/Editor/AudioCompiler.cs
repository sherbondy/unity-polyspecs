using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using UnityEditor;
using UnityEngine;
using UnityEngine.Networking;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    // Retain only small, immutable encodes across budget retries for one
    // Build call. Never use this cache for mutable or unsaved audio.
    internal sealed class AudioVariants
    {
        internal sealed class Track
        {
            internal byte[] bytes;
            internal Issue[] warnings;
        }
        readonly System.Collections.Generic.Dictionary<string,Track> data=new System.Collections.Generic.Dictionary<string,Track>();
        long remaining=32*1024*1024;
        internal string Identity(AudioClip clip,int hz,int channels,int quality)
        {
            if(!AssetDatabase.TryGetGUIDAndLocalFileIdentifier(clip,out string guid,out long local)||
                string.IsNullOrEmpty(guid)||EditorUtility.IsDirty(clip))return null;
            string path=AssetDatabase.GetAssetPath(clip);
            if(string.IsNullOrEmpty(path))return null;
            return guid+"/"+local+"/"+AssetDatabase.GetAssetDependencyHash(path)+"/"+hz+"/"+channels+"/"+quality;
        }
        internal Track Lookup(string key)=>key!=null&&data.TryGetValue(key,out var track)?track:null;
        internal void Record(string key,byte[] bytes,Issue[] warnings)
        {
            if(key==null||bytes.LongLength>remaining)return;
            remaining-=bytes.LongLength;
            data[key]=new Track{bytes=bytes,warnings=warnings};
        }
    }

    internal sealed partial class AssetCompiler
    {
        internal AudioEncoding encoding;
        internal bool canStream,hasStereo;
        internal long reducibleBytes;
        internal AudioVariants variants;
        internal readonly System.Collections.Generic.HashSet<string> sampleTracks=new System.Collections.Generic.HashSet<string>();

        // Keep script-visible samples lossless. Compressing or changing
        // the rate of one of these clips would change GetData offsets.
        public string FloatTrack(AudioClip clip)
        {
            if(!includeAudio||!clip)return null;
            if(audioCache.TryGetValue(clip,out var cached))return cached;
            if(clip.channels<1||clip.channels>8||clip.frequency<1||clip.frequency>192000||
                clip.samples<1||(long)clip.channels*clip.samples>16777216)
                throw new InvalidDataException("Readable clips support up to 8 channels, 192 kHz and 16,777,216 interleaved samples. Check "+clip.name);
            bool loaded=clip.loadState==AudioDataLoadState.Loaded;
            var data=new byte[clip.channels*clip.samples*4];
            try{
                if(!loaded&&(!clip.LoadAudioData()||clip.loadState!=AudioDataLoadState.Loaded))
                    throw new InvalidDataException("Load the clip before exporting readable samples for "+clip.name+".");
                int chunk=Math.Min(clip.samples,16384);
                var samples=new float[chunk*clip.channels];
                for(int first=0;first<clip.samples;first+=chunk){
                    int frames=Math.Min(chunk,clip.samples-first);
                    int start=Math.Min(first,clip.samples-chunk);
                    if(!clip.GetData(samples,start))
                        throw new InvalidDataException("Cannot read samples for "+clip.name);
                    int offset=(first-start)*clip.channels;
                    for(int i=offset;i<offset+frames*clip.channels;i++)if(!float.IsFinite(samples[i]))
                        throw new InvalidDataException("Invalid PCM in "+clip.name);
                    Buffer.BlockCopy(samples,offset*4,data,first*clip.channels*4,frames*clip.channels*4);
                }
            }
            finally{if(!loaded&&clip.loadState==AudioDataLoadState.Loaded)clip.UnloadAudioData();}
            string key=Format.Hash(data).Substring(0,20);
            sounds[key]=data;
            sampleTracks.Add(key);
            audioCache.Add(clip,key);
            report.assets["audio/"+clip.name+"/"+key]=data.Length;
            return key;
        }

        // Preserve the imported clip's duration even if the source file has a
        // different sample rate. ClipToken retains the imported C# metadata.
        public string Sound(AudioClip clip)
        {
            if(!clip||!includeAudio)return null;
            if(audioCache.TryGetValue(clip,out var key))return key;
            if(clip.frequency<=0||clip.samples<=0||clip.channels<=0)
                throw new InvalidDataException("Audio clip has no samples: "+clip.name);
            bool compact=encoding==AudioEncoding.Compact;
            bool balanced=compact||encoding==AudioEncoding.Balanced;
            int hz=Math.Min(clip.frequency,balanced?24000:48000);
            int target=!compact&&clip.channels==2?2:1;
            int quality=canStream&&encoding!=AudioEncoding.Pcm?(balanced?3:5):-1;
            var identity=variants?.Identity(clip,hz,target,quality);
            var existing=variants?.Lookup(identity);
            int warningStart=report.issues.Count;
            long count=Math.Max(1,(long)clip.samples*hz/clip.frequency);
            if(count>32000000)throw new InvalidDataException("Trim "+clip.name+" to fit the export audio budget.");
            bool normalize=false;
            AudioClip temporary=null;
            byte[] bytes;
            bool unload=false;
            if(existing!=null){
                foreach(var issue in existing.warnings)report.Warn(issue.code,issue.path,issue.message);
                bytes=existing.bytes;
            }else try{
                // Calling GetData on streamed or compressed clips both fails
                // and logs an Editor error. Decode a private, local copy.
                var source=clip;
                // Disabling Preload Audio Data does not prevent access. Prefer
                // the actual imported samples, including the platform mix.
                if(clip.loadType==AudioClipLoadType.DecompressOnLoad&&
                    clip.loadState==AudioDataLoadState.Unloaded&&!clip.loadInBackground)
                    unload=clip.LoadAudioData();
                if(clip.loadType!=AudioClipLoadType.DecompressOnLoad||clip.loadState!=AudioDataLoadState.Loaded){
                    source=temporary=DecodeAudio(clip,out normalize);
                    report.Warn("PS361",clip.name,"Decoded the local source for export. Platform compression and the importer’s downmix can change the waveform.");
                }
                int channels=target==2&&source.channels==2?2:1;
                if(channels==2)normalize=false;
                if(clip.channels>2)report.Warn("PS364",clip.name,"Surround or ambisonic input is mixed to one channel. Check spatial cues separately.");
                bytes=AudioWave(source,hz,(int)count,normalize,channels);
                if(quality>=0&&hz>=8000&&count>=hz/(balanced?8:2)){
                    byte[] encoded=EncodeSound(bytes,quality,clip.name);
                    if(encoded!=null&&encoded.Length<bytes.Length)bytes=encoded;
                }
                if(identity!=null)variants.Record(identity,bytes,report.issues.GetRange(warningStart,report.issues.Count-warningStart).ToArray());
            }
            finally{
                if(temporary)Object.DestroyImmediate(temporary);
                if(unload&&clip.loadState==AudioDataLoadState.Loaded)clip.UnloadAudioData();
            }
            key=Format.Hash(bytes).Substring(0,20);
            if(!sounds.ContainsKey(key)){
                hasStereo|=target==2;
                if(target==2||hz>24000||quality>3&&count>=hz/8)reducibleBytes+=bytes.LongLength;
            }
            sounds[key]=bytes;audioCache[clip]=key;
            report.assets["audio/"+clip.name+"/"+key]=bytes.Length;
            return key;
        }

        internal static bool IsVorbis(byte[] bytes)
        {
            return bytes.Length>=58&&BitConverter.ToUInt32(bytes,0)==0x5367674f&&bytes[4]==0&&bytes[5]==2&&
                   bytes[26]==1&&bytes[27]==30&&bytes[28]==1&&System.Text.Encoding.ASCII.GetString(bytes,29,6)=="vorbis";
        }

        byte[] EncodeSound(byte[] wave,int quality,string name)
        {
            string tool=Path.Combine(Format.PackageRoot,"Native~","prebuilt","host","polysound");
            string work=null;
            try{
                if(Application.platform!=RuntimePlatform.OSXEditor||!File.Exists(tool))
                    throw new NotSupportedException("The encoder requires the Apple silicon Editor package.");
                work=Path.Combine(Path.GetTempPath(),"polysound-"+Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(work);
                File.WriteAllBytes(Path.Combine(work,"source.wav"),wave);
                var start=new ProcessStartInfo(tool,"source.wav result.ogg "+quality){
                    UseShellExecute=false,WorkingDirectory=work,CreateNoWindow=true,RedirectStandardError=true
                };
                using var process=Process.Start(start)??throw new IOException("Cannot launch the encoder.");
                var error=process.StandardError.ReadToEndAsync();
                if(!process.WaitForExit(60000)){
                    process.Kill();process.WaitForExit(3000);
                    throw new IOException("Encoder timeout.");
                }
                if(process.ExitCode!=0)throw new IOException("Vorbis conversion failed. "+error.Result.Trim());
                var bytes=File.ReadAllBytes(Path.Combine(work,"result.ogg"));
                if(!IsVorbis(bytes)||bytes[39]!=wave[22]||BitConverter.ToInt32(bytes,40)!=BitConverter.ToInt32(wave,24))
                    throw new IOException("Encoder returned a different track format.");
                return bytes;
            }
            catch(Exception e) when(e is IOException||e is NotSupportedException||e is UnauthorizedAccessException||
                                    e is System.ComponentModel.Win32Exception){
                report.Warn("PS362",name,"Using PCM for this track. "+e.Message);
                return null;
            }
            finally{if(work!=null&&Directory.Exists(work))Directory.Delete(work,true);}
        }

        static AudioClip DecodeAudio(AudioClip clip,out bool normalize)
        {
            string path=AssetDatabase.GetAssetPath(clip);
            if(string.IsNullOrEmpty(path)||!AssetDatabase.IsMainAsset(clip)||
               !(AssetImporter.GetAtPath(path) is AudioImporter importer))
                throw new InvalidDataException("Export "+clip.name+" from an imported audio file or use Decompress On Load.");
            normalize=false;
            if(importer.forceToMono){
                using var serialized=new SerializedObject(importer);
                normalize=serialized.FindProperty("m_Normalize")?.boolValue??false;
            }
            var format=Path.GetExtension(path).ToLowerInvariant() switch{
                ".wav" or ".wave"=>AudioType.WAV,
                ".aif" or ".aiff" or ".aifc"=>AudioType.AIFF,
                ".mp3" or ".mp2"=>AudioType.MPEG,
                ".ogg" or ".oga"=>AudioType.OGGVORBIS,
                ".it"=>AudioType.IT,".mod"=>AudioType.MOD,
                ".s3m"=>AudioType.S3M,".xm"=>AudioType.XM,
                _=>AudioType.UNKNOWN
            };
            string file=FileUtil.GetPhysicalPath(path);
            if(string.IsNullOrEmpty(file)||!File.Exists(file))
                throw new FileNotFoundException("The audio source is unavailable: "+path);
            var uri=new Uri(Path.GetFullPath(file));
            if(!uri.IsFile||uri.IsUnc||uri.Host.Length>0)
                throw new InvalidDataException("Expected a local file for "+path);
            using var request=UnityWebRequestMultimedia.GetAudioClip(uri.AbsoluteUri,format);
            var decoder=(DownloadHandlerAudioClip)request.downloadHandler;
            decoder.streamAudio=false;decoder.compressed=false;
            var timer=Stopwatch.StartNew();
            request.SendWebRequest();
            while(!request.isDone){
                if(timer.Elapsed.TotalSeconds>30){
                    request.Abort();
                    throw new InvalidDataException("Decoding timed out for "+path+". Use Decompress On Load.");
                }
                Thread.Sleep(2);
            }
            if(request.result!=UnityWebRequest.Result.Success)
                throw new InvalidDataException("Could not decode "+path+" ("+request.error+"). Use Decompress On Load.");
            var source=decoder.audioClip;
            if(!source||source.loadState!=AudioDataLoadState.Loaded||source.samples<=0||source.channels<=0||
               source.frequency<=0||Math.Abs(clip.length-source.length)>Math.Max(.15,.005*clip.length)){
                if(source)Object.DestroyImmediate(source);
                throw new InvalidDataException("Unexpected decoded duration or format for "+path+". Use Decompress On Load.");
            }
            return source;
        }

        // Windowed sinc downsampling. Cache fractional phases instead of
        // evaluating trig functions per frame. The source buffer is bounded
        // independently of clip length, even for multichannel ambiences.
        static float[] AudioWeights(double ratio,int radius)
        {
            const int phases=512;
            var bank=new float[phases*2*radius];
            double cutoff=.95/Math.Max(1,ratio);
            for(int p=0;p<phases;p++){
                double sum=0;
                int offset=p*2*radius;
                for(int t=0;t<2*radius;t++){
                    double x=t-radius+1-(double)p/phases;
                    double z=Math.PI*x*cutoff;
                    double window=.42+.5*Math.Cos(Math.PI*x/radius)+.08*Math.Cos(2*Math.PI*x/radius);
                    double weight=window*(z==0?1:Math.Sin(z)/z);
                    bank[offset+t]=(float)weight;
                    sum+=weight;
                }
                for(int t=0;t<2*radius;t++)bank[offset+t]/=(float)sum;
            }
            return bank;
        }

        internal static byte[] AudioWave(AudioClip source,int hz,int frames,bool normalize,int outputChannels=1)
        {
            int length=source.samples,channels=source.channels;
            if(length<1||channels<1||channels>32||hz<1||hz>48000||frames<1||frames>32000000||
               !(outputChannels==1||outputChannels==2&&channels==2))
                throw new InvalidDataException("Invalid audio dimensions for "+source.name);
            double ratio=(double)length/frames;
            int radius=Math.Clamp((int)Math.Ceiling(8*Math.Min(8,ratio)),8,64),taps=2*radius;
            var bank=length==frames?null:AudioWeights(ratio,radius);
            int block=Math.Min(16384,length);
            var input=new float[block*channels];
            // Measure the peak of the mono downmix in a separate, bounded
            // pass. Avoid an additional full-length float buffer for music.
            float gain=1;
            if(normalize){
                float peak=0;
                for(int first=0;first<length;){
                    if(!source.GetData(input,Math.Min(first,length-block)))
                        throw new InvalidDataException("Cannot measure audio data for "+source.name);
                    for(int i=0;i<input.Length;){
                        float sum=0;
                        for(int k=0;k<channels;k++)sum+=input[i++];
                        peak=Math.Max(peak,Math.Abs(sum/channels));
                    }
                    first+=Math.Min(block,length-first);
                }
                if(peak>0)gain=1/Math.Max(peak,1e-30f);
            }
            int bytesPerFrame=2*outputChannels;
            int dataLength=bytesPerFrame*frames;
            var bytes=new byte[44+dataLength];
            using(var stream=new MemoryStream(bytes))
            using(var writer=new BinaryWriter(stream)){
                writer.Write(0x46464952);writer.Write(36+dataLength);writer.Write(0x45564157);writer.Write(0x20746d66);
                writer.Write(16);writer.Write((short)1);writer.Write((short)outputChannels);writer.Write(hz);writer.Write(hz*bytesPerFrame);
                writer.Write((short)bytesPerFrame);writer.Write((short)16);writer.Write(0x61746164);writer.Write(dataLength);
            }
            var plane=new float[outputChannels][];
            for(int ch=0;ch<outputChannels;ch++)plane[ch]=new float[block+taps];
            // Copy only the overlapping taps between blocks. Clamp endpoints
            // to the first and last sample instead of wrapping to the start.
            int output=0;
            for(int first=0;first<length;){
                int count=Math.Min(block,length-first);
                int offset=Math.Min(first,length-block);
                if(!source.GetData(input,offset))
                    throw new InvalidDataException("PCM data is unavailable for "+source.name+". Use Decompress On Load.");
                for(int i=0,j=(first-offset)*channels;i<count;i++){
                    for(int ch=0;ch<outputChannels;ch++){
                        float sample;
                        if(outputChannels==2)sample=input[j++];
                        else{
                            float sum=0;
                            for(int k=0;k<channels;k++)sum+=input[j++];
                            sample=sum/channels;
                        }
                        if(!float.IsFinite(sample))throw new InvalidDataException("Invalid audio sample in "+source.name);
                        plane[ch][taps+i]=sample;
                    }
                }
                if(first==0)foreach(var p in plane)for(int i=0;i<taps;i++)p[i]=p[taps];
                int end=first+count;
                while(output<frames){
                    long time=(long)output*length;
                    int frame=(int)(time/frames);
                    if(frame+radius>=end&&end<length)break;
                    for(int ch=0;ch<outputChannels;ch++){
                        var samples=plane[ch];
                        float value=0;
                        if(bank==null)value=samples[taps+frame-first];
                        else{
                            int phase=(int)((time%frames)*512/frames);
                            int start=taps+frame-first-radius+1;
                            for(int k=0;k<taps;k++)value+=samples[Math.Min(start+k,taps+count-1)]*bank[phase*taps+k];
                        }
                        int index=44+output*bytesPerFrame+2*ch;
                        int pcm=Mathf.RoundToInt(Mathf.Clamp(value*gain,-1,1)*32767);
                        bytes[index]=unchecked((byte)pcm);
                        bytes[index+1]=unchecked((byte)(pcm>>8));
                    }
                    output++;
                }
                foreach(var p in plane)Array.Copy(p,count,p,0,taps);
                first=end;
            }
            if(output!=frames)throw new InvalidDataException("Incomplete audio in "+source.name);
            return bytes;
        }
    }
}
