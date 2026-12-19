using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Video;

namespace PolySpecs.Editor
{
    // The source path is local to the exporter. Each clip is encoded once,
    // even when a prefab, level and several players all reference it.
    internal sealed class VideoSource
    {
        readonly string path;
        internal readonly int width,height;
        internal readonly bool embeddedAudio;
        static string Encoder()
        {
            var configured=Environment.GetEnvironmentVariable("POLYSPECS_FFMPEG");
            if(!string.IsNullOrEmpty(configured))return Path.IsPathRooted(configured)&&File.Exists(configured)?configured:null;
            var program=Application.platform==RuntimePlatform.WindowsEditor?"ffmpeg.exe":"ffmpeg";
            var directories=(Environment.GetEnvironmentVariable("PATH")??"").Split(Path.PathSeparator)
                .Concat(new[]{"/opt/homebrew/bin","/usr/local/bin","/usr/bin"});
            return directories.Where(d=>Path.IsPathRooted(d)).Select(d=>Path.Combine(d,program)).FirstOrDefault(File.Exists);
        }
        internal static bool Available=>Encoder()!=null;
        internal VideoSource(string file,VideoClip clip,int limit,bool embeddedAudio)
        {
            this.embeddedAudio=embeddedAudio;
            path=Path.GetFullPath(file);
            float factor=Mathf.Min(1,(float)limit/Mathf.Max(clip.width,clip.height));
            width=Mathf.Max(2,Mathf.RoundToInt(.5f*factor*clip.width)*2);
            height=Mathf.Max(2,Mathf.RoundToInt(.5f*factor*clip.height)*2);
        }
        internal byte[] Encode(int audio=-1)
        {
            string Quote(string value){
                if(value.IndexOfAny(new[]{'"','\r','\n'})>=0)throw new InvalidDataException("Rename the video file or output directory without embedded quotes or line breaks.");
                return "\""+value+"\"";
            }
            string target=Path.Combine(Path.GetTempPath(),"polyspecs-film-"+Guid.NewGuid().ToString("N")+(audio<0?".mp4":".ogg"));
            string map=audio<0?" -map 0:v:0"+(embeddedAudio?" -map 0:a:0 -ac 2 -c:a aac -b:a 96k":" -an")+
                " -vf scale="+width+":"+height+" -c:v libx264 -pix_fmt yuv420p -crf 21 -movflags +faststart":
                " -vn -map 0:a:"+audio+" -ac 2 -ar 48000 -c:a libvorbis -q:a 3";
            string args="-nostdin -v error -n -protocol_whitelist file -i "+Quote(path)+
                " -sn -dn -map_metadata -1 -map_chapters -1 -fs 25000001"+map+" "+Quote(target);
            var start=new ProcessStartInfo(Encoder()??throw new FileNotFoundException("FFmpeg is required for embedded videos."),args)
                {UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true};
            try{
                using var task=Process.Start(start)??throw new IOException("Cannot start FFmpeg.");
                var log=task.StandardError.ReadToEndAsync();
                if(!task.WaitForExit(180000)){
                    task.Kill();task.WaitForExit();
                    throw new TimeoutException("Video conversion exceeded three minutes.");
                }
                if(task.ExitCode!=0||!File.Exists(target)||new FileInfo(target).Length==0)
                    throw new InvalidDataException("Video conversion failed for "+Path.GetFileName(path)+": "+log.Result);
                if(new FileInfo(target).Length>=25000000)
                    throw new InvalidDataException("Video track is over 25 MB. Shorten it or reduce its resolution.");
                return File.ReadAllBytes(target);
            }finally{if(File.Exists(target))File.Delete(target);}
        }
    }

    internal sealed partial class SceneCompiler
    {
        readonly System.Collections.Generic.Dictionary<VideoClip,string> movieKeys=new();
        readonly System.Collections.Generic.List<(string path, Uri uri)> movieUrls=new();

        JToken MovieToken(VideoClip clip,string path)
        {
            if(!clip)return JValue.CreateNull();
            data["video"]=true;
            if(movieKeys.TryGetValue(clip,out var known))return new JObject{{"$movie",known}};
            string file=AssetDatabase.GetAssetPath(clip);
            string local=file;
            if(file.StartsWith("Packages/",StringComparison.Ordinal)){
                var package=UnityEditor.PackageManager.PackageInfo.FindForAssetPath(file);
                if(package!=null&&file.StartsWith(package.assetPath+"/",StringComparison.Ordinal))
                    local=Path.Combine(package.resolvedPath,file.Substring(package.assetPath.Length+1));
            }
            if(!File.Exists(local)||clip.width==0||clip.height==0||clip.frameRate<=0||clip.frameCount==0){
                report.Error("PS163",path,"VideoClip requires an imported file with frame and size metadata.");
                return JValue.CreateNull();
            }
            if(!VideoSource.Available){
                report.Error("PS164",path,"Install FFmpeg with libx264 and libvorbis or set POLYSPECS_FFMPEG to its absolute path.");
                return JValue.CreateNull();
            }
            bool sound=options.includeAudio&&clip.audioTrackCount>0;
            if(sound&&!options.native&&clip.audioTrackCount>1){
                report.Error("PS165",path,"Enable the native audio backend for independent playback of multiple video tracks.");
                return JValue.CreateNull();
            }
            string key="movie"+assets.videos.Count;
            var source=new VideoSource(local,clip,assets.Limit,sound&&!options.native);
            var audio=new JArray();
            for(ushort i=0;i<clip.audioTrackCount;i++){
                var meta=new JObject{{"channels",clip.GetAudioChannelCount(i)},{"rate",clip.GetAudioSampleRate(i)},
                    {"language",clip.GetAudioLanguage(i)}};
                if(sound&&options.native){
                    EnableVoices()["effects"]=true;
                    string track=key+"audio"+i;
                    var bytes=source.Encode(i);
                    if(!AssetCompiler.IsVorbis(bytes))throw new InvalidDataException("Invalid Vorbis audio for "+clip.name);
                    assets.sounds.Add(track,bytes);
                    report.assets["audio/"+clip.name+"/"+track]=bytes.Length;
                    meta["track"]=track;
                }
                audio.Add(meta);
            }
            var movies=(JObject)(data["movies"]??=new JObject());
            movies[key]=new JObject{
                {"name",clip.name},{"originalPath",file},{"width",source.width},{"height",source.height},
                {"frameCount",clip.frameCount},{"frameRate",clip.frameRate},{"length",clip.length},
                {"pixelAspectRatioNumerator",clip.pixelAspectRatioNumerator},
                {"pixelAspectRatioDenominator",clip.pixelAspectRatioDenominator},{"sRGB",clip.sRGB},
                {"audio",audio},{"embeddedAudio",source.embeddedAudio}
            };
            assets.videos.Add(key,source);
            movieKeys.Add(clip,key);
            return new JObject{{"$movie",key}};
        }

        void CaptureVideo(VideoPlayer player,JObject node,string path)
        {
            if(!Standalone)return;
            data["video"]=true;
            if(player.targetTexture)data["hasDisplay"]=true;
            string url=player.source==UnityEngine.Video.VideoSource.Url?player.url:"";
            if(!string.IsNullOrEmpty(url)){
                if(!Uri.TryCreate(url,UriKind.Absolute,out var uri)||
                    (uri.Scheme!=Uri.UriSchemeHttps&&uri.Scheme!=Uri.UriSchemeHttp)||!string.IsNullOrEmpty(uri.UserInfo)){
                    report.Error("PS163",path,"Use a web URL without embedded credentials. Assign game storage URLs at runtime.");
                    return;
                }
                movieUrls.Add((path,uri));
            }
            if((player.renderMode==VideoRenderMode.CameraFarPlane||player.renderMode==VideoRenderMode.CameraNearPlane)&&
                !options.gameView&&data["display"]==null&&!(player.targetCamera&&player.targetCamera.targetTexture))
                report.Warn("PS166",path,"Use Game View or a camera with a render target for camera-plane video. Use Material Override for a screen in the room.");
            var renderer=player.targetMaterialRenderer;
            if(!renderer&&player.renderMode==VideoRenderMode.MaterialOverride)renderer=player.GetComponent<Renderer>();
            var settings=new JArray();
            for(ushort i=0;i<player.controlledAudioTrackCount;i++)
                settings.Add(new JObject{{"enabled",player.IsAudioTrackEnabled(i)},{"mute",player.GetDirectAudioMute(i)},
                    {"volume",player.GetDirectAudioVolume(i)},{"source",Reference(player.GetTargetAudioSource(i),path)}});
            var players=(JArray)(node["videoPlayers"]??=new JArray());
            players.Add(new JObject{
                {"enabled",player.enabled},{"source",(int)player.source},{"clip",MovieToken(player.clip,path)},{"url",url},
                {"playOnAwake",player.playOnAwake},{"isLooping",player.isLooping},{"playbackSpeed",player.playbackSpeed},
                {"waitForFirstFrame",player.waitForFirstFrame},{"skipOnDrop",player.skipOnDrop},
                {"timeUpdateMode",(int)player.timeUpdateMode},{"timeReference",(int)player.timeReference},
                {"sendFrameReadyEvents",player.sendFrameReadyEvents},{"aspectRatio",(int)player.aspectRatio},
                {"audioOutputMode",(int)player.audioOutputMode},{"settings",settings},
                {"targetCamera",Reference(player.targetCamera,path)},{"targetCameraAlpha",player.targetCameraAlpha},
                {"targetTexture",Reference(player.targetTexture,path)},{"renderMode",(int)player.renderMode},
                {"targetCamera3DLayout",(int)player.targetCamera3DLayout},
                {"targetMaterialRenderer",Reference(renderer,path)},{"targetMaterialProperty",player.targetMaterialProperty}
            });
        }
    }
}
