using System;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Feedback;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Haptics;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using static PolySpecs.Editor.Format;

namespace PolySpecs.XR.Editor
{
    internal sealed partial class XriCompiler
    {
        static bool CaptureHaptics(Component component,JObject node,SceneCompiler scene,string path)
        {
            if(scene.Standalone&&component is SimpleAudioFeedback audio){
                scene.CaptureScript(audio,typeof(MonoBehaviour),node,path);
                return true;
            }
            if(!(component is SimpleHapticFeedback)&&!(component is HapticImpulsePlayer))return false;
            var xr=Xr(scene);
            if(xr["haptics"]==null&&scene.Standalone)
                scene.Report.Warn("PS437",path,"Haptics need a connected rumble gamepad or an extension.haptic handler. Hand tracking alone has no actuator.");
            xr["haptics"]=true;
            if(component is HapticImpulsePlayer player){
                var output=player.hapticOutput;
                var action=output?.inputSourceMode==XRInputHapticImpulseProvider.InputSourceMode.InputAction?
                    output.inputAction:output?.inputActionReference?.action;
                int side=0;
                if(action!=null)foreach(var binding in action.bindings){
                    var control=binding.effectivePath??"";
                    if(control.IndexOf("{LeftHand}",StringComparison.OrdinalIgnoreCase)>=0)side=1;
                    if(control.IndexOf("{RightHand}",StringComparison.OrdinalIgnoreCase)>=0)side=2;
                    if(side!=0)break;
                }
                node["hapticPlayer"]=new JObject{{"type",TypeKey(component.GetType())},{"enabled",player.enabled},
                    {"multiplier",player.amplitudeMultiplier},{"side",side}};
                return true;
            }
            if(scene.Standalone){
                scene.CaptureScript((MonoBehaviour)component,typeof(MonoBehaviour),node,path);
                return true;
            }
            var feedback=(SimpleHapticFeedback)component;
            var source=feedback.GetInteractorSource() as Component;
            if(!source)source=component.GetComponentInParent<XRBaseInteractor>(true);
            var data=new JObject{{"type",TypeKey(component.GetType())},{"enabled",feedback.enabled},
                {"interactor",source?scene.Id(source.transform):0},
                {"player",feedback.hapticImpulsePlayer?scene.Id(feedback.hapticImpulsePlayer.transform):0},
                {"allowHoverHapticsWhileSelecting",feedback.allowHoverHapticsWhileSelecting}};
            void Add(string key,bool play,HapticImpulseData value)
            {
                data["play"+key]=play;
                if(value!=null)data[char.ToLowerInvariant(key[0])+key.Substring(1)+"Data"]=new JArray(value.amplitude,value.duration,value.frequency);
            }
            Add("HoverEntered",feedback.playHoverEntered,feedback.hoverEnteredData);
            Add("HoverExited",feedback.playHoverExited,feedback.hoverExitedData);
            Add("HoverCanceled",feedback.playHoverCanceled,feedback.hoverCanceledData);
            Add("SelectEntered",feedback.playSelectEntered,feedback.selectEnteredData);
            Add("SelectExited",feedback.playSelectExited,feedback.selectExitedData);
            Add("SelectCanceled",feedback.playSelectCanceled,feedback.selectCanceledData);
            if(node["hapticFeedback"]==null)node["hapticFeedback"]=new JArray();
            ((JArray)node["hapticFeedback"]).Add(data);
            return true;
        }
    }
}
