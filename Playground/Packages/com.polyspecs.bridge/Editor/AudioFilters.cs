using System;
using System.Collections.Generic;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor.SceneManagement;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        static readonly HashSet<string> AudioFilters=new HashSet<string>(StringComparer.Ordinal){
            "AudioChorusFilter",
            "AudioDistortionFilter",
            "AudioEchoFilter",
            "AudioHighPassFilter",
            "AudioLowPassFilter",
            "AudioReverbFilter",
            "AudioReverbZone"
        };
        internal bool FiltersSound {get;private set;}
        internal bool ReadsSound {get;private set;}
        void UseFilter(){
            UsesVoices=UsesCurves=FiltersSound=true;
        }
    }

    internal sealed partial class SceneCompiler
    {
        static readonly Dictionary<Type,string[]> FilterFields=new Dictionary<Type,string[]>{
            {typeof(AudioChorusFilter),"delay depth dryMix rate wetMix1 wetMix2 wetMix3".Split(' ')},
            {typeof(AudioDistortionFilter),"distortionLevel".Split(' ')},
            {typeof(AudioEchoFilter),"decayRatio delay dryMix wetMix".Split(' ')},
            {typeof(AudioHighPassFilter),"cutoffFrequency highpassResonanceQ".Split(' ')},
            {typeof(AudioLowPassFilter),"customCutoffCurve cutoffFrequency lowpassResonanceQ".Split(' ')},
            {typeof(AudioReverbFilter),"decayHFRatio decayTime density diffusion dryLevel hfReference lfReference reflectionsDelay reflectionsLevel reverbDelay reverbLevel reverbPreset room roomHF roomLF".Split(' ')},
            {typeof(AudioReverbZone),"decayHFRatio decayTime density diffusion maxDistance minDistance reflections reflectionsDelay reverb reverbDelay reverbPreset room roomHF roomLF HFReference LFReference".Split(' ')}
        };
        static JObject FilterState(Component component){
            var type=component.GetType();
            var row=new JObject();
            foreach(var name in FilterFields[type]){
                var property=type.GetProperty(name,BindingFlags.Public|BindingFlags.Instance);
                var value=property.GetValue(component);
                if(property.PropertyType==typeof(AnimationCurve)){
                    var curve=value as AnimationCurve;
                    if(curve!=null&&curve.length>1)row[name]=CurveData.Curve(curve);
                }else if(property.PropertyType.IsEnum)row[name]=Convert.ToInt32(value);
                else row[name]=JToken.FromObject(value);
            }
            return row;
        }

        bool CaptureFilter(Component item,JObject n){
            if(!FilterFields.ContainsKey(item.GetType()))return false;
            var filters=(JArray)(n["filters"]??(n["filters"]=new JArray()));
            filters.Add(new JObject{{"kind",item.GetType().Name},{"enabled",((Behaviour)item).enabled},{"values",FilterState(item)}});
            EnableVoices()["filters"]=true;
            return true;
        }
        // Capture platform defaults and Unity's preset parameters with the
        // project's Editor. Keep the user's active scene and audio chain intact.
        void AudioFilters(JObject config){
            if(!scripts.FiltersSound&&config["filters"]==null)return;
            var table=new JObject();
            var room=EditorSceneManager.NewPreviewScene();
            try{
                foreach(var type in FilterFields.Keys){
                    var go=new GameObject("PolySpecs filter settings"){hideFlags=HideFlags.HideAndDontSave};
                    try{
                        SceneManager.MoveGameObjectToScene(go,room);
                        go.SetActive(false);
                        if(type!=typeof(AudioReverbZone))go.AddComponent<AudioSource>().playOnAwake=false;
                        var component=go.AddComponent(type);
                        if(!component)throw new NotSupportedException("Cannot capture defaults for "+type.Name);
                        var row=new JObject{{"values",FilterState(component)}};
                        if(component is AudioReverbFilter||component is AudioReverbZone){
                            var presets=new JObject();
                            var key=type.GetProperty("reverbPreset");
                            foreach(AudioReverbPreset preset in Enum.GetValues(typeof(AudioReverbPreset))){
                                if(preset==AudioReverbPreset.User)continue;
                                key.SetValue(component,preset);
                                presets[((int)preset).ToString()]=FilterState(component);
                            }
                            row["presets"]=presets;
                            row["custom"]=(int)AudioReverbPreset.User;
                        }
                        table[type.Name]=row;
                    }finally{UnityEngine.Object.DestroyImmediate(go);}
                }
            }finally{EditorSceneManager.ClosePreviewScene(room);}
            config["filters"]=table;
            if(!options.includeAudio)return;
            if(!options.native){
                report.Error("PS373","Audio filters","Enable the native backend to process audio filters and OnAudioFilterRead.");
                return;
            }
            config["effects"]=true;
            config["sampleRate"]=48000;
            report.Warn("PS374","Audio filters","The Lens processes 48 kHz stereo queues per voice. Filter response, reverb tails and the mix at a shared listener can differ from Unity. Audio callbacks run when filling a queue on the Lens update thread.");
        }
    }
}
