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
        readonly Dictionary<AudioMixerGroup,int> groupIds=new Dictionary<AudioMixerGroup,int>();
        readonly Dictionary<UnityEngine.AudioClip,int> audioClipIds=new Dictionary<UnityEngine.AudioClip,int>();
        bool effectsWarning;

        JObject EnableVoices()
        {
            if(data["voices"]==null)
                data["voices"]=new JObject{{"sampleRate",UnityEngine.AudioSettings.outputSampleRate},
                    {"clips",new JArray()},{"groups",new JArray()}};
            return (JObject)data["voices"];
        }

        void CheckSoundEffects(string path)
        {
            if(options.native){EnableVoices()["effects"]=true;return;}
            if(effectsWarning)return;
            effectsWarning=true;
            report.Warn("PS196",path,"Enable the native backend to hear pitch and stereo pan changes on exported clips. Without it these affect script state only.");
        }

        // Clip identity and its source clock survive downmixing, byte
        // deduplication and an explicit silent export.
        JToken ClipToken(UnityEngine.AudioClip clip)
        {
            if(!clip)return JValue.CreateNull();
            if(!audioClipIds.TryGetValue(clip,out int id)){
                var clips=(JArray)EnableVoices()["clips"];
                id=clips.Count;
                audioClipIds.Add(clip,id);
                clips.Add(new JObject{
                    {"name",clip.name},{"track",JValue.CreateNull()},{"length",clip.length},
                    {"frequency",clip.frequency},{"channels",clip.channels},{"samples",clip.samples},
                    {"loadType",(int)clip.loadType},{"loadInBackground",clip.loadInBackground},
                    {"preloadAudioData",clip.preloadAudioData},{"ambisonic",clip.ambisonic}
                });
            }
            return new JObject{{"$sound",id}};
        }

        // Clip references can appear before the first compiled script reads
        // their samples. Select an encoding only after all scripts have linked.
        void FinalizeClips()
        {
            if(data["voices"]==null)return;
            var config=EnableVoices();
            bool read=Standalone&&scripts.ReadsAudioData;
            bool downloaded=Standalone&&scripts.SendsRequests&&scripts.UsesWebAudio;
            if(Standalone&&scripts.UsesGenerators)config["generators"]=true;
            if(Standalone){
                var current=UnityEngine.AudioSettings.GetConfiguration();
                UnityEngine.AudioSettings.GetDSPBufferSize(out int frames,out int buffers);
                config["frames"]=frames;
                config["buffers"]=buffers;
                config["mode"]=(int)current.speakerMode;
                config["realVoices"]=current.numRealVoices;
                config["virtualVoices"]=current.numVirtualVoices;
            }
            if(read)config["sampleAccess"]=true;
            if(Standalone&&scripts.AnalyzesAudio){
                config["analysis"]=true;
                config["sampleRate"]=48000;
                if(options.includeAudio&&!options.native)
                    report.Error("PS368","AudioSource","Enable the native backend to sample stereo output.");
                else
                    report.Warn("PS369","AudioSource","Output and spectrum taps measure 48 kHz queues before Lens spatial processing. Compare effects and latency on SPECS.");
            }
            if(Standalone&&scripts.PlaysOneShots&&options.native&&options.includeAudio&&audioClipIds.Count>0){
                config["effects"]=true;
                // Only prime an unambiguous, unassigned effects source. A game
                // with many speakers gets no speculative audio allocations.
                int count=0;
                foreach(JObject node in (JArray)data["nodes"])
                    if(node["speakers"] is JArray speakers)count+=speakers.Count;
                if(count==1)config["primeEffect"]=true;
            }
            if(Standalone&&(read||scripts.CreatesAudioClips||scripts.UsesGenerators||downloaded&&options.native)){
                config["sampleData"]=true;
                if(options.includeAudio){
                    if(!options.native)
                        report.Error("PS365","AudioClip","Enable the native backend to play writable and generated clips.");
                    else config["output"]=true;
                }else if(read&&audioClipIds.Count>0)
                    report.Warn("PS366","AudioClip","Audio data is excluded. GetData cannot read samples from imported clips.");
            }
            var clips=(JArray)config["clips"];
            foreach(var pair in audioClipIds){
                var clip=pair.Key;
                var token=clips[pair.Value];
                bool raw=read&&clip.loadType==UnityEngine.AudioClipLoadType.DecompressOnLoad;
                if(raw&&options.includeAudio)token["raw"]=true;
                try{
                    string key=raw?assets.FloatTrack(clip):assets.Sound(clip);
                    if(key!=null)token["track"]=key;
                }
                catch(Exception e) when(e is System.IO.InvalidDataException||e is System.IO.IOException||e is NotSupportedException){
                    report.Error("PS367",clip.name,e.Message);
                }
            }
        }

        void CaptureSounds(UnityEngine.GameObject go,JObject n,string path)
        {
            EnableVoices();
            var entries=new JArray();
            foreach(var source in go.GetComponents<UnityEngine.AudioSource>()){
                var config=new JObject{
                    {"enabled",source.enabled},{"clip",ClipToken(source.clip)},{"volume",source.volume},
                    {"pitch",source.pitch},{"panStereo",source.panStereo},{"priority",source.priority},
                    {"loop",source.loop},{"playOnAwake",source.playOnAwake},
                    {"ignoreListenerPause",source.ignoreListenerPause},{"ignoreListenerVolume",source.ignoreListenerVolume},
                    {"mute",source.mute},{"spatialBlend",source.spatialBlend},
                    {"minDistance",source.minDistance},{"maxDistance",source.maxDistance}
                };
#if UNITY_6000_7_OR_NEWER
                if(Standalone&&source.generator is UnityEngine.ScriptableObject generator&&generator){
                    scripts.GeneratorSupport();
                    scripts.Observe(generator.GetType());
                    config["generator"]=ScriptableReference(generator,path+".generator");
                }
#endif
                if(source.outputAudioMixerGroup)config["outputAudioMixerGroup"]=MixerGroup(source.outputAudioMixerGroup,path);
                if(options.includeAudio&&(Math.Abs(source.pitch-1)>.0001f||Math.Abs(source.panStereo)>.0001f))CheckSoundEffects(path);
                entries.Add(config);
            }
            n["speakers"]=entries;
        }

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
            var groups=(JArray)EnableVoices()["groups"];
            void Route(AudioMixerGroup group,JArray parents,string prefix)
            {
                if(!group||groupIds.ContainsKey(group))return;
                using var snapshot=new SerializedObject(group);
                var volume=snapshot.FindProperty("m_Volume");
                var route=new JArray(parents);
                foreach(var pair in names)
                    if(pair.id!=null&&volume!=null&&SerializedProperty.DataEquals(pair.id,volume))route.Add(pair.name);
                string groupPath=prefix+group.name;
                groupIds.Add(group,groups.Count);
                groups.Add(new JObject{{"mixer",index},{"name",group.name},{"path",groupPath},{"route",route}});
                var children=snapshot.FindProperty("m_Children");
                if(children!=null)for(int i=0;i<children.arraySize;i++)
                    Route(children.GetArrayElementAtIndex(i).objectReferenceValue as AudioMixerGroup,route,groupPath+"/");
            }
            Route(obj.FindProperty("m_MasterGroup")?.objectReferenceValue as AudioMixerGroup,new JArray(),"");
            report.Warn("PS152",path,"Exposed mixer volume controls drive source gain. DSP effects, snapshots and continuous spatial blends are not reproduced.");
            return new JObject{{"$mixer",index}};
        }
        JToken MixerGroup(AudioMixerGroup group,string path)
        {
            if(!group||!group.audioMixer)return JValue.CreateNull();
            Mixer(group.audioMixer,path);
            if(!groupIds.TryGetValue(group,out var id))
                throw new NotSupportedException("Could not resolve mixer group "+group.name+".");
            return new JObject{{"$group",id}};
        }
    }
}
