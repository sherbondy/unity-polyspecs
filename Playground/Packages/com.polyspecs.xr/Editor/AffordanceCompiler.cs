using System;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.State;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.Receiver.Primitives;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.Receiver.Audio;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.Receiver.Rendering;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.Receiver.Transformation;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.Rendering;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.Theme;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using static PolySpecs.Editor.Format;

namespace PolySpecs.XR.Editor
{
    // The XRI 3.7 samples still bind to the deprecated affordance system.
#pragma warning disable CS0618
    internal sealed partial class XriCompiler
    {
        static void Theme<T>(JObject item,BaseAffordanceTheme<T> theme,Func<T,JToken> convert) where T:struct
        {
            if(theme==null)return;
            var states=new JArray();
            for(byte i=0;i<=6;i++)
            {
                var values=theme.GetAffordanceThemeDataForIndex(i);
                if(values==null)break;
                states.Add(new JArray(convert(values.animationStateStartValue),convert(values.animationStateEndValue)));
            }
            item["states"]=states;
            if(theme.animationCurve!=null)item["curve"]=CurveData.Curve(theme.animationCurve);
        }

        static bool CaptureAffordance(Component c,JObject node,SceneCompiler scene,string path)
        {
            if(!(c is XRInteractableAffordanceStateProvider||c is XRInteractorAffordanceStateProvider||
                 c is MaterialPropertyBlockHelper||c is ColorAffordanceReceiver||c is FloatAffordanceReceiver||
                 c is Vector3AffordanceReceiver||c is AudioAffordanceReceiver))return false;
            Xr(scene);
            if(!scene.Standalone)return true;
            scene.data["affordances"]=scene.data["reactive"]=scene.data["curves"]=scene.data["feedback"]=true;
            var list=(JArray)(node["responses"]??(node["responses"]=new JArray()));
            var item=new JObject{{"type",TypeKey(c.GetType())},{"enabled",((Behaviour)c).enabled}};
            JToken Ref(UnityEngine.Object obj)=>scene.Reference(obj,path);
            void Provider(BaseAffordanceStateProvider source,bool hover,bool select,bool activate,int click,int trigger,
                          float seconds,AnimationCurve curve)
            {
                item["transitionDuration"]=source.transitionDuration;
                item["ignoreHoverEvents"]=hover;
                item["ignoreSelectEvents"]=select;
                item["ignoreActivateEvents"]=activate;
                item["selectClickAnimationMode"]=click;
                item["activateClickAnimationMode"]=trigger;
                item["clickAnimationDuration"]=seconds;
                if(curve!=null)item["clickAnimationCurve"]=CurveData.Curve(curve);
            }
            void Receiver(BaseAffordanceStateProvider source,bool replace,UnityEventBase callback)
            {
                item["affordanceStateProvider"]=Ref(source?source:c.GetComponentInParent<BaseAffordanceStateProvider>(true));
                item["replaceIdleStateValueWithInitialValue"]=replace;
                item["signals"]=scene.Callbacks(path,callback,c,"m_ValueUpdated","PS411");
            }
            void MaterialTarget(MaterialPropertyBlockHelper block,string key,bool color)
            {
                if(!block)block=c.GetComponentInParent<MaterialPropertyBlockHelper>(true);
                item["materialPropertyBlockHelper"]=Ref(block);
                if(string.IsNullOrEmpty(key))key=color?"_BaseColor":"_Float";
                item[color?"colorPropertyName":"floatPropertyName"]=key;
                if(key!="_Color"&&key!="_BaseColor"&&key!="_Metallic"&&key!="_Smoothness"&&key!="_Glossiness"&&
                   key!="_RimColor"&&key!="_RimPower"&&key!="_ThumbColor"&&key!="_EdgeColor"&&key!="_EdgeHighlightPower"&&
                   !key.StartsWith("_FingerColor_",StringComparison.Ordinal))
                    scene.Report.Warn("PS433",path,key+" updates the material property block. The portable shader does not draw this custom input.");
            }
            switch(c)
            {
                case XRInteractableAffordanceStateProvider x:
                    item["role"]="target";
                    item["interactableSource"]=Ref(x.interactableSource);
                    if(!(x.interactableSource is IXRInteractable))
                        item["implicitReceiver"]=Ref(c.GetComponentInParent<XRBaseInteractable>(true));
                    item["ignoreHoverPriorityEvents"]=x.ignoreHoverPriorityEvents;
                    item["ignoreFocusEvents"]=x.ignoreFocusEvents;
                    Provider(x,x.ignoreHoverEvents,x.ignoreSelectEvents,x.ignoreActivateEvents,
                        (int)x.selectClickAnimationMode,(int)x.activateClickAnimationMode,x.clickAnimationDuration,x.clickAnimationCurve?.Value);
                    break;
                case XRInteractorAffordanceStateProvider p:
                    item["role"]="pointer";
                    item["interactorSource"]=Ref(p.interactorSource);
                    if(!(p.interactorSource is IXRInteractor))
                        item["implicitReceiver"]=Ref(c.GetComponentInParent<XRBaseInteractor>(true));
                    item["ignoreUGUIHover"]=p.ignoreUGUIHover;
                    item["ignoreUGUISelect"]=p.ignoreUGUISelect;
                    item["ignoreXRInteractionEvents"]=p.ignoreXRInteractionEvents;
                    Provider(p,p.ignoreHoverEvents,p.ignoreSelectEvents,p.ignoreActivateEvents,
                        (int)p.selectClickAnimationMode,(int)p.activateClickAnimationMode,p.clickAnimationDuration,p.clickAnimationCurve?.Value);
                    break;
                case MaterialPropertyBlockHelper h:
                    item["role"]="block";
                    item["rendererTarget"]=Ref(h.rendererTarget?h.rendererTarget:h.GetComponentInParent<Renderer>(true));
                    item["materialIndex"]=h.materialIndex;
                    break;
                case AudioAffordanceReceiver audio:
                {
                    item["role"]="sound";
                    item["affordanceStateProvider"]=Ref(audio.affordanceStateProvider?audio.affordanceStateProvider:
                        c.GetComponentInParent<BaseAffordanceStateProvider>(true));
                    item["audioSource"]=Ref(audio.audioSource?audio.audioSource:c.GetComponent<AudioSource>());
                    var theme=audio.affordanceThemeDatum?.Value;
                    var cues=new JArray();
                    if(theme!=null)for(byte i=0;i<=6;i++){
                        var data=theme.GetAffordanceThemeDataForIndex(i);
                        if(data==null)break;
                        cues.Add(new JArray(data.stateEntered?Ref(data.stateEntered):JValue.CreateNull(),
                            data.stateExited?Ref(data.stateExited):JValue.CreateNull()));
                    }
                    item["states"]=cues;
                    break;
                }
                case ColorAffordanceReceiver tint:
                    item["role"]="color";
                    Receiver(tint.affordanceStateProvider,tint.replaceIdleStateValueWithInitialValue,tint.valueUpdated);
                    var colors=tint.affordanceThemeDatum?.Value;
                    Theme(item,colors,x=>V(x));
                    if(colors!=null)
                    {
                        item["blend"]=(int)colors.colorBlendMode;
                        item["amount"]=colors.blendAmount;
                    }
                    if(tint is ColorMaterialPropertyAffordanceReceiver col)
                        MaterialTarget(col.materialPropertyBlockHelper,col.colorPropertyName,true);
                    break;
                case FloatAffordanceReceiver value:
                    item["role"]="float";
                    Receiver(value.affordanceStateProvider,value.replaceIdleStateValueWithInitialValue,value.valueUpdated);
                    Theme(item,value.affordanceThemeDatum?.Value,x=>x);
                    if(value is UniformTransformScaleAffordanceReceiver scale)
                    {
                        item["role"]="scale";
                        item["transformToScale"]=Ref(scale.transformToScale?scale.transformToScale:scale.transform);
                    }
                    if(value is BlendShapeAffordanceReceiver morph)
                    {
                        item["role"]="shape";
                        item["skinnedMeshRenderer"]=Ref(morph.skinnedMeshRenderer?morph.skinnedMeshRenderer:c.GetComponentInParent<SkinnedMeshRenderer>(true));
                        item["blendShapeIndex"]=morph.blendShapeIndex;
                    }
                    if(value is FloatMaterialPropertyAffordanceReceiver prop)
                        MaterialTarget(prop.materialPropertyBlockHelper,prop.floatPropertyName,false);
                    break;
                case Vector3AffordanceReceiver vector:
                    item["role"]="vector";
                    Receiver(vector.affordanceStateProvider,vector.replaceIdleStateValueWithInitialValue,vector.valueUpdated);
                    Theme(item,vector.affordanceThemeDatum?.Value,x=>new JArray(x.x,x.y,x.z));
                    scene.CaptureScript(vector,typeof(Vector3AffordanceReceiver),node,path,
                        "GetCurrentValueForCapture","OnAffordanceValueUpdated");
                    break;
            }
            if(item["signals"]!=null&&item["states"]==null)
                scene.Report.Warn("PS434",path,"No assigned XRI affordance theme. The receiver starts without state values.");
            list.Add(item);
            return true;
        }
    }
#pragma warning restore CS0618
}
