// Keep the two conditional Profiler calls in this measurement assembly
// even when Unity compiles the non-development player.
#define ENABLE_PROFILER
using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.Profiling;
using Unity.Profiling;

namespace PolySpecs.Measurements
{
    // The Editor path only reads project settings. Mutations and profiler
    // tests run inside the exported scene, never in the authoring project.
    public class ProfileProbe:MonoBehaviour
    {
        [NonSerialized] public List<float> results;
        [NonSerialized] public int phase,changes,logs,rendered,focused,quits,asks,checks;
        static readonly ProfilerMarker sample = new ProfilerMarker("Probe.Tick");
        readonly FrameTiming[] frames = new FrameTiming[4];

        void Add(float v)=>results.Add(v);
        void Flag(bool value)=>Add(value?1:0);

        public void Measure()
        {
            results=new List<float>();
            Add(QualitySettings.GetQualityLevel());
            Add((int)QualitySettings.activeColorSpace);
            Add((int)QualitySettings.desiredColorSpace);
            Add(QualitySettings.names.Length);
            var asset=GraphicsSettings.currentRenderPipeline;
            Flag(asset!=null);
            Flag(asset==GraphicsSettings.defaultRenderPipeline);
            Flag(asset==QualitySettings.renderPipeline);
            Flag(GraphicsSettings.useScriptableRenderPipelineBatching);
            for(int i=0;i<QualitySettings.names.Length;i++){
                Add(QualitySettings.names[i].Length);
                var current=QualitySettings.GetRenderPipelineAssetAt(i);
                Flag(current!=null);
                Flag(current==asset);
                if(current is UniversalRenderPipelineAsset urp){
                    Add(urp.renderScale);Add(urp.msaaSampleCount);Add(urp.shadowDistance);
                    Add(urp.cascadeBorder);Add(urp.shadowCascadeCount);
                    Flag(urp.supportsCameraDepthTexture);Flag(urp.supportsCameraOpaqueTexture);
                    Flag(urp.supportsHDR);Flag(urp.useSRPBatcher);Add((int)urp.upscalingFilter);
                }
            }
            Add(QualitySettings.vSyncCount);Add(QualitySettings.pixelLightCount);
            Add((int)QualitySettings.shadows);Add((int)QualitySettings.shadowResolution);
            Add((int)QualitySettings.shadowProjection);Add(QualitySettings.shadowCascades);
            Add(QualitySettings.shadowDistance);Add(QualitySettings.shadowNearPlaneOffset);
            Add(QualitySettings.shadowCascade2Split);Add((int)QualitySettings.skinWeights);
            Add(QualitySettings.globalTextureMipmapLimit);Add((int)QualitySettings.anisotropicFiltering);
            Add(QualitySettings.antiAliasing);Flag(QualitySettings.softParticles);Flag(QualitySettings.softVegetation);
            Flag(QualitySettings.realtimeReflectionProbes);Add(QualitySettings.lodBias);
            Add(QualitySettings.maximumLODLevel);Flag(QualitySettings.enableLODCrossFade);
            Add(QualitySettings.particleRaycastBudget);Flag(QualitySettings.billboardsFaceCameraPosition);
            Flag(QualitySettings.streamingMipmapsActive);Add(QualitySettings.streamingMipmapsMemoryBudget);
            Add(Application.unityVersion.Length);Add(Application.version.Length);
            Add((int)Application.GetStackTraceLogType(LogType.Warning));
            Add((int)Application.GetStackTraceLogType(LogType.Error));
        }

        void Check(bool value)
        {
            if(!value)throw new InvalidOperationException("Host check " + checks);
            checks++;
        }

        void Start()
        {
            Measure();
            Application.focusChanged+=Focus;
            Application.quitting+=Quit;
            Application.wantsToQuit+=Ask;
            Application.onBeforeRender+=Render;
            Application.logMessageReceived+=Log;
            QualitySettings.activeQualityLevelChanged+=Quality;
            Debug.LogWarningFormat("Profile {0} {1:0.00}","check",2.5f);
            Application.logMessageReceived-=Log;
            Debug.LogFormat(this,"Ready {0}",7);
            Check(logs==1);
            var id=QualitySettings.GetQualityLevel();
            QualitySettings.SetQualityLevel(id==0?1:0,true);
            QualitySettings.SetQualityLevel(id,false);
            Check(changes==2);
            QualitySettings.activeQualityLevelChanged-=Quality;
            QualitySettings.DecreaseLevel();
            QualitySettings.IncreaseLevel();
            QualitySettings.SetQualityLevel(id);
            Check(changes==2);
            var urp=GraphicsSettings.currentRenderPipeline as UniversalRenderPipelineAsset;
            Check(urp!=null);
            urp.renderScale=.625f;
            Check(Mathf.Abs(UniversalRenderPipeline.asset.renderScale-.625f)<.0001f);
            QualitySettings.lodBias=1.25f;
            Check(QualitySettings.lodBias==1.25f);
            Check(Application.platform==RuntimePlatform.EmbeddedLinuxArm64);
            Check(Application.identifier=="dev.polyspecs.tests.profile");
            Check(!Application.isBatchMode && Application.isPlaying);
            Check(!SystemInfo.supportsComputeShaders && SystemInfo.maxTextureSize>=256);
            Check(SystemInfo.SupportsTextureFormat(TextureFormat.RGBA32));
            Check(SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.ARGB32));
            Check(!SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.RFloat));
            Check(Debug.isDebugBuild && Profiler.supported && Profiler.enabled);
            Check(FrameTimingManager.IsFeatureEnabled());
            Check(FrameTimingManager.GetGpuTimerFrequency()==0);
            var path=Path.Combine(Application.temporaryCachePath,"profile.txt");
            File.WriteAllText(path,"sample");
            Check(File.Exists(path) && File.ReadAllText(path)=="sample");
            File.Delete(path);
            Check(!File.Exists(path));
            Cursor.lockState=CursorLockMode.Locked;
            Check(Cursor.lockState==CursorLockMode.Locked);
            Cursor.lockState=CursorLockMode.None;
            Time.captureFramerate=25;
            Check(Mathf.Abs(Time.captureDeltaTime-.04f)<.00001f);
            Application.Quit(3);
            Check(asks==1 && quits==0);
        }

        void Quality(int before,int after){ if(before!=after)changes++; }
        bool Ask(){return ++asks>1;}
        void Quit(){quits++;}
        void OnApplicationQuit(){quits++;}
        void Focus(bool on){focused+=on?10:1;}
        void Render(){rendered++;}
        void Log(string text,string trace,LogType t)
        {
            if(t==LogType.Warning && text=="Profile check 2.50")logs++;
            Debug.Log("Inside handler");
        }

        void Update()
        {
            using(sample.Auto()){
                Profiler.BeginSample("Probe.Capture");
                FrameTimingManager.CaptureFrameTimings();
                Profiler.EndSample();
            }
            if(phase!=0||rendered<5)return;
            Check(Time.captureFramerate==25 && Mathf.Abs(Time.unscaledDeltaTime-.04f)<.00001f);
            Time.captureFramerate=0;
            Check(Time.timeAsDouble>=0 && Time.fixedUnscaledTimeAsDouble>=0 && Time.renderedFrameCount>0);
            Check(Time.smoothDeltaTime>0 && Time.realtimeSinceStartupAsDouble>=0);
            Check(FrameTimingManager.GetLatestTimings(4,frames)==4);
            Check(frames[0].frameStartTimestamp>=frames[1].frameStartTimestamp);
            Check(frames[0].cpuTimeFrameComplete>=frames[0].frameStartTimestamp);
            Check(frames[0].gpuFrameTime==0 && frames[0].cpuFrameTime>=0);
            Application.onBeforeRender-=Render;
            phase=1;
        }
    }
}
