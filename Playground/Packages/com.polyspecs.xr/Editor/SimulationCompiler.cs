using System;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using UnityEngine;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Simulation;

namespace PolySpecs.XR.Editor
{
    internal sealed partial class XriCompiler
    {
        // Keep simulation opt-in. An ordinary hand rig neither registers
        // simulated devices nor acquires a playback subsystem. If selected,
        // run the package's own startup hooks, device layouts and code.
        static void ConfigureSimulation(ScriptCompiler scripts)
        {
            var package=typeof(XRInteractionSimulator).Assembly;
            Type X(string name)=>package.GetType("UnityEngine.XR.Interaction.Toolkit."+name,true);
            Type Sim(string name)=>X("Inputs.Simulation."+name);
            var controller=package.GetType("UnityEngine.XR.Interaction.Toolkit.Inputs.Simulation.XRSimulatedController");
            if(controller==null)return;
            var headset=Sim("XRSimulatedHMD");
            var loader=Sim("SimulatedInputLayoutLoader");
            var host=typeof(XRInteractionSimulator);
            var lifecycle=typeof(SimulatedDeviceLifecycleManager);
            var player=typeof(SimulatedHandPlaybackManager);
            scripts.IncludeImplementation(loader,headset,controller,
                Sim("XRSimulatedControllerState"),Sim("XRSimulatedHMDState"),host,lifecycle,player);
            scripts.DeviceRegistered+=type=>{
                if(controller.IsAssignableFrom(type)||headset.IsAssignableFrom(type))
                    scripts.IncludeProviderStartup(loader);
            };
            bool initialized=false;
            scripts.ComponentRegistered+=(type,_)=>{
                if(!host.IsAssignableFrom(type)&&!lifecycle.IsAssignableFrom(type)&&!player.IsAssignableFrom(type))return;
                if(initialized)return;
                initialized=true;
                scripts.IncludeProviderStartup(loader);
                scripts.IncludeProviderStartup(lifecycle);
                scripts.IncludeProviderStartup(host);
                scripts.IncludePackageData(host);
                scripts.IncludePackageData(Sim("Hands.XRSimulatedHandState"));
                scripts.IncludePackageData(X("Inputs.ScrollUtility"));
                scripts.IncludeImplementation(X("Inputs.ScrollUtility"),X("SortingHelpers"),
                    Sim("Hands.XRSimulatedHandState"),Sim("Hands.XRDeviceSimulatorHandsProvider"),
                    Sim("Hands.XRDeviceSimulatorHandsSubsystem"));
                ConfigurePlayback(scripts);
            };
        }

        static void ConfigurePlayback(ScriptCompiler scripts)
        {
            var system=typeof(XRHandSubsystem);
            Type Hand(string name)=>system.Assembly.GetType("UnityEngine.XR.Hands."+name,true);
            var playback=Hand("Capture.Playback.PlaybackProvider");
            var descriptor=typeof(XRHandSubsystemDescriptor);
            foreach(var key in new[]{"Capture.Playback.XRHandPlayback","Capture.Playback.TimeControl.FrameBasedTimeController",
                "Capture.XRHandCaptureFrame","Capture.Impl.UpdateTypeExtensions"})
            {
                var helper=system.Assembly.GetType("UnityEngine.XR.Hands."+key);
                if(helper!=null)scripts.IncludePackageData(helper);
            }
            scripts.IncludeImplementation(system,descriptor,playback,Hand("ProviderImplementation.XRHandSubsystemProvider"),
                Hand("Capture.XRHandCaptureSequence"),Hand("Capture.Playback.XRHandPlaybackExtensions"),
                Hand("Capture.Playback.XRHandPlayback"),Hand("XRHandDevice"),Hand("XRHandDeviceUtility"),
                Hand("XRHandDeviceState"),Hand("Configuration.XRHandSubsystemConfiguration"),
                Hand("Configuration.XRHandSubsystemConfigurationUpdatedEventArgs"));
            scripts.Observe(descriptor);
            scripts.Observe(playback);
            scripts.IncludeProviderStartup(playback);
        }

        static bool CaptureSimulation(Component source,JObject node,SceneCompiler scene,string path)
        {
            if(!scene.Standalone||source is not (XRInteractionSimulator or SimulatedDeviceLifecycleManager or SimulatedHandPlaybackManager))
                return false;
            Rig(scene);
            scene.CaptureScript((MonoBehaviour)source,typeof(MonoBehaviour),node,path);
            return true;
        }
    }
}
