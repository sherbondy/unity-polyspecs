using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine.Audio;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<AudioMixer,int> mixerIds=new Dictionary<AudioMixer,int>();
        readonly Dictionary<AudioMixerGroup,JArray> mixerRoutes=new Dictionary<AudioMixerGroup,JArray>();

        // The native mixer is not serializable as a ScriptableObject. Capture
        // its control values and the volume parameters traversed by each source.
        JToken Mixer(AudioMixer mixer,string path)
        {
            if(mixerIds.TryGetValue(mixer,out var index))return new JObject{{"$mixer",index}};
            var catalog=(JArray)(data["mixers"]??(data["mixers"]=new JArray()));
            index=catalog.Count;
            mixerIds.Add(mixer,index);
            var defaults=new JObject();
            catalog.Add(new JObject{{"name",mixer.name},{"values",defaults}});
            using var obj=new SerializedObject(mixer);
            var list=obj.FindProperty("m_ExposedParameters");
            var names=new List<(string name,SerializedProperty id)>();
            if(list!=null)for(int i=0;i<list.arraySize;i++){
                var item=list.GetArrayElementAtIndex(i);
                var name=item.FindPropertyRelative("name")?.stringValue;
                if(string.IsNullOrEmpty(name))continue;
                defaults[name]=mixer.GetFloat(name,out float value)&&float.IsFinite(value)?value:0;
                names.Add((name,item.FindPropertyRelative("guid")));
            }
            void Route(AudioMixerGroup group,JArray parents)
            {
                if(!group||mixerRoutes.ContainsKey(group))return;
                using var snapshot=new SerializedObject(group);
                var volume=snapshot.FindProperty("m_Volume");
                var route=new JArray(parents);
                foreach(var pair in names)
                    if(pair.id!=null&&volume!=null&&SerializedProperty.DataEquals(pair.id,volume))route.Add(pair.name);
                mixerRoutes.Add(group,route);
                var children=snapshot.FindProperty("m_Children");
                if(children!=null)for(int i=0;i<children.arraySize;i++)
                    Route(children.GetArrayElementAtIndex(i).objectReferenceValue as AudioMixerGroup,route);
            }
            Route(obj.FindProperty("m_MasterGroup")?.objectReferenceValue as AudioMixerGroup,new JArray());
            report.Warn("PS152",path,"Exposed mixer volume controls drive source gain. DSP effects, snapshots and continuous spatial blends are not reproduced.");
            return new JObject{{"$mixer",index}};
        }
        void SoundRoute(UnityEngine.AudioSource source,JObject sound,string path)
        {
            sound["mute"]=source.mute;
            sound["spatialBlend"]=source.spatialBlend;
            sound["minDistance"]=source.minDistance;
            sound["maxDistance"]=source.maxDistance;
            var group=source.outputAudioMixerGroup;
            if(!group||!group.audioMixer)return;
            sound["mixer"]=Mixer(group.audioMixer,path);
            if(mixerRoutes.TryGetValue(group,out var route))sound["route"]=route;
        }
    }
}
