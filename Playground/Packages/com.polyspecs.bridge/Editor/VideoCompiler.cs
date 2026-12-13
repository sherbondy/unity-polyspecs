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
    // Video is a local, silent resource. Do not resolve URLs, copy source
    // containers, embed metadata, or import audio alongside the visual track.
    internal sealed class VideoSource
    {
        readonly string path;
        internal readonly int width,height;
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
        internal VideoSource(string file,VideoClip clip,int limit)
        {
            path=Path.GetFullPath(file);
            float factor=Mathf.Min(1,(float)limit/Mathf.Max(clip.width,clip.height));
            width=Mathf.Max(2,Mathf.RoundToInt(.5f*factor*clip.width)*2);
            height=Mathf.Max(2,Mathf.RoundToInt(.5f*factor*clip.height)*2);
        }
        internal void Write(string target)
        {
            string Quote(string value){
                if(value.IndexOfAny(new[]{'"','\r','\n'})>=0)throw new InvalidDataException("Rename the video file or output directory without embedded quotes or line breaks.");
                return "\""+value+"\"";
            }
            var args="-nostdin -v error -n -protocol_whitelist file -i "+Quote(path)+
                " -map 0:v:0 -an -sn -dn -map_metadata -1 -map_chapters -1 -vf scale="+width+":"+height+
                " -c:v libx264 -pix_fmt yuv420p -crf 21 -movflags +faststart "+Quote(target);
            var start=new ProcessStartInfo(Encoder()??throw new FileNotFoundException("FFmpeg is required for embedded videos."),args)
                {UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true};
            using var task=Process.Start(start)??throw new IOException("Cannot start FFmpeg.");
            var log=task.StandardError.ReadToEndAsync();
            if(!task.WaitForExit(180000)){task.Kill();throw new TimeoutException("Video conversion exceeded three minutes.");}
            if(task.ExitCode!=0||!File.Exists(target)||new FileInfo(target).Length==0)
                throw new InvalidDataException("Video conversion failed for "+Path.GetFileName(path)+": "+log.Result);
        }
    }

    internal sealed partial class SceneCompiler
    {
        void CaptureVideo(VideoPlayer player,JObject node,string path)
        {
            if(!Standalone)return;
            data["video"]=true;
            if(player.source==UnityEngine.Video.VideoSource.Url||!player.clip){
                report.Error("PS163",path,"Assign a local VideoClip before exporting. URL and late-bound sources cannot be packaged.");
                return;
            }
            var clip=player.clip;
            var file=AssetDatabase.GetAssetPath(clip);
            if(!File.Exists(file)||clip.width==0||clip.height==0||clip.frameRate<=0||clip.frameCount==0){
                report.Error("PS163",path,"VideoPlayer requires an imported video with frame and size metadata.");
                return;
            }
            if(!VideoSource.Available){
                report.Error("PS164",path,"Install FFmpeg with libx264 or set POLYSPECS_FFMPEG to the absolute executable path to package silent video.");
                return;
            }
            if(clip.audioTrackCount>0)report.Warn("PS165",path,"VideoPlayer exports only the image stream. Embedded sound is omitted.");
            if(player.renderMode==VideoRenderMode.CameraFarPlane||player.renderMode==VideoRenderMode.CameraNearPlane)
                report.Warn("PS166",path,"Use Material Override or Render Texture to display video. Camera plane compositing needs an authored surface.");
            // Native players share playback state per imported texture. Two
            // independently seekable components need independent resources.
            var id="movie"+assets.videos.Count;
            var source=new VideoSource(file,clip,assets.Limit);
            assets.videos.Add(id,source);
            var renderer=player.targetMaterialRenderer;
            if(!renderer&&player.renderMode==VideoRenderMode.MaterialOverride)renderer=player.GetComponent<Renderer>();
            node["video"]=new JObject{
                {"id",id},{"name",clip.name},{"enabled",player.enabled},{"width",source.width},{"height",source.height},
                {"frameCount",clip.frameCount},{"frameRate",clip.frameRate},{"length",clip.length},
                {"playOnAwake",player.playOnAwake},{"isLooping",player.isLooping},{"playbackSpeed",player.playbackSpeed},
                {"targetTexture",Reference(player.targetTexture,path)},{"renderMode",(int)player.renderMode},
                {"targetMaterialRenderer",Reference(renderer,path)},{"targetMaterialProperty",player.targetMaterialProperty}
            };
        }
    }
}
