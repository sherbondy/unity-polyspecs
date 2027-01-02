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
            if(Standalone){
                config["environment"]=true;
                if(scripts.UsesMicrophone){
                    config["microphone"]=options.microphoneInput?"local":"off";
                    config["sampleData"]=true;
                    if(options.microphoneInput)
                        report.Warn("PS530","Microphone","This build can record microphone audio. Review the Lens permissions and how the game uses recordings.");
                    else report.Warn("PS529","Microphone","Microphone Input is off. No devices are available. Enable it only if the Lens needs audio input.");
                }
                AudioFilters(config);
                if(scripts.ReadsSound)config["audioCallbacks"]=true;
                data["curves"]=true;
                if(scripts.UsesAudioPlugins)
                    report.Warn("PS372","AudioSource","The Lens host has no Unity spatializer or ambisonic plug-in. Parameter calls return false.");
            }
            bool read=Standalone&&scripts.ReadsAudioData;
            bool downloaded=Standalone&&scripts.SendsRequests&&scripts.UsesWebAudio;
            if(Standalone&&scripts.UsesAudioPlayables){
                config["playables"]=true;
                CheckSoundEffects("Audio playable graph");
            }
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
            if(Standalone&&(read||scripts.CreatesAudioClips||scripts.UsesGenerators||scripts.ReadsSound||downloaded&&options.native)){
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
            if(Standalone&&scripts.CreatesAudioClips&&options.includeAudio&&options.native)
                scripts.PrepareAudio(config,assets,report);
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
                    {"minDistance",source.minDistance},{"maxDistance",source.maxDistance},
                    {"rolloffMode",(int)source.rolloffMode},{"dopplerLevel",source.dopplerLevel},
                    {"spread",source.spread},
                    {"bypassEffects",source.bypassEffects},{"bypassListenerEffects",source.bypassListenerEffects},
                    {"bypassReverbZones",source.bypassReverbZones},{"reverbZoneMix",source.reverbZoneMix},
                    {"spatialize",source.spatialize},{"spatializePostEffects",source.spatializePostEffects}
                };
                foreach(UnityEngine.AudioSourceCurveType kind in Enum.GetValues(typeof(UnityEngine.AudioSourceCurveType))){
                    var curve=source.GetCustomCurve(kind);
                    if(curve==null||curve.length==0)continue;
                    if(curve.length==1&&kind!=UnityEngine.AudioSourceCurveType.CustomRolloff&&curve[0].time==0&&
                        curve[0].inTangent==0&&curve[0].outTangent==0)continue;
                    var curves=(JObject)(config["distanceCurves"]??(config["distanceCurves"]=new JObject()));
                    curves[((int)kind).ToString()]=CurveData.Curve(curve);
                }
                if(source.spatialBlend!=0&&source.dopplerLevel!=0&&options.includeAudio)CheckSoundEffects(path);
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

        readonly Dictionary<AudioMixerSnapshot,(int mixer,int slot)> snapshotIds=new Dictionary<AudioMixerSnapshot,(int,int)>();

        // Unity keys every property in a mixer by a GUID. Resolve those GUIDs
        // to small indices at export. Names are optional and non-exposed
        // parameters still take part in the gain and pitch of every voice.
        static string AudioId(SerializedProperty value)
        {
            if(value==null||value.type!="GUID")throw new NotSupportedException("Unknown AudioMixer parameter layout.");
            using var cursor=value.Copy();
            var words=new uint[4];
            for(int i=0;i<words.Length;i++){
                if(!cursor.Next(i==0)||cursor.depth!=value.depth+1||cursor.propertyType!=SerializedPropertyType.Integer)
                    throw new NotSupportedException("Unknown AudioMixer GUID layout.");
                words[i]=unchecked((uint)cursor.longValue);
            }
            return string.Join(".",words);
        }

        JToken Mixer(AudioMixer mixer,string path)
        {
            if(mixerIds.TryGetValue(mixer,out var index))return new JObject{{"$mixer",index}};
            var catalog=(JArray)(data["mixers"]??(data["mixers"]=new JArray()));
            index=catalog.Count;
            mixerIds.Add(mixer,index);
            var defaults=new JObject();
            var names=new JObject();
            var initial=new JArray();
            var presets=new JArray();
            var row=new JObject{{"name",mixer.name},{"values",defaults},{"parameters",names},{"controls",initial},
                {"snapshots",presets},{"updateMode",(int)mixer.updateMode}};
            catalog.Add(row);
            var keys=new Dictionary<string,int>();
            int Register(SerializedProperty value,float fallback)
            {
                string id=AudioId(value);
                if(keys.TryGetValue(id,out int k))return k;
                k=initial.Count;
                keys.Add(id,k);
                initial.Add(fallback);
                return k;
            }
            using var obj=new SerializedObject(mixer);
            var groups=(JArray)EnableVoices()["groups"];
            bool dsp=false;
            void Route(AudioMixerGroup group,int parent,string prefix)
            {
                if(!group||groupIds.ContainsKey(group))throw new NotSupportedException("Invalid AudioMixer group tree.");
                using var item=new SerializedObject(group);
                int volume=Register(item.FindProperty("m_Volume"),0);
                int pitch=Register(item.FindProperty("m_Pitch"),1);
                string groupPath=prefix+group.name;
                int id=groups.Count;
                groupIds.Add(group,id);
                groups.Add(new JObject{{"mixer",index},{"name",group.name},{"path",groupPath},{"parent",parent},
                    {"volume",volume},{"pitch",pitch},{"mute",item.FindProperty("m_Mute")?.boolValue??false},
                    {"solo",item.FindProperty("m_Solo")?.boolValue??false}});
                var effects=item.FindProperty("m_Effects");
                if(effects!=null&&effects.arraySize>1)dsp=true;
                var children=item.FindProperty("m_Children");
                if(children!=null)for(int i=0;i<children.arraySize;i++)
                    Route(children.GetArrayElementAtIndex(i).objectReferenceValue as AudioMixerGroup,id,groupPath+"/");
            }
            Route(obj.FindProperty("m_MasterGroup")?.objectReferenceValue as AudioMixerGroup,-1,"");
            var list=obj.FindProperty("m_ExposedParameters");
            if(list!=null)for(int i=0;i<list.arraySize;i++){
                var item=list.GetArrayElementAtIndex(i);
                var name=item.FindPropertyRelative("name")?.stringValue;
                if(string.IsNullOrEmpty(name))continue;
                float current=mixer.GetFloat(name,out float value)&&float.IsFinite(value)?value:0;
                defaults[name]=current;
                names[name]=Register(item.FindPropertyRelative("guid"),current);
            }
            var start=obj.FindProperty("m_StartSnapshot")?.objectReferenceValue;
            var snapshots=obj.FindProperty("m_Snapshots");
            if(snapshots==null||snapshots.arraySize==0)throw new NotSupportedException("AudioMixer snapshot list is empty.");
            for(int i=0;i<snapshots.arraySize;i++){
                var snapshot=snapshots.GetArrayElementAtIndex(i).objectReferenceValue as AudioMixerSnapshot;
                if(!snapshot)throw new NotSupportedException("AudioMixer has a missing snapshot.");
                snapshotIds.Add(snapshot,(index,i));
                if(snapshot==start)row["start"]=i;
                var changes=new JArray();
                var easing=new JArray();
                using var state=new SerializedObject(snapshot);
                void Read(string field,JArray target,bool modes)
                {
                    var pairs=state.FindProperty(field);
                    if(pairs==null||!pairs.isArray)throw new NotSupportedException("Unknown AudioMixer field "+field+".");
                    for(int j=0;j<pairs.arraySize;j++){
                        var pair=pairs.GetArrayElementAtIndex(j);
                        if(!keys.TryGetValue(AudioId(pair.FindPropertyRelative("first")),out var key))continue;
                        var item=pair.FindPropertyRelative("second");
                        target.Add(key);
                        if(modes)target.Add(item.intValue);
                        else if(float.IsFinite(item.floatValue))target.Add(item.floatValue);
                        else throw new NotSupportedException("Non-finite AudioMixer parameter.");
                    }
                }
                Read("m_FloatValues",changes,false);
                Read("m_TransitionOverrides",easing,true);
                presets.Add(new JObject{{"name",snapshot.name},{"changes",changes},{"easing",easing}});
            }
            if(row["start"]==null)throw new NotSupportedException("AudioMixer has no starting snapshot.");
            if(mixer.outputAudioMixerGroup)row["output"]=MixerGroup(mixer.outputAudioMixerGroup,path);
            if(options.includeAudio)CheckSoundEffects(path);
            if(dsp)report.Warn("PS152",path,"AudioMixer routes, volumes, pitch and snapshots are exported. Additional mixer DSP effects are bypassed.");
            return new JObject{{"$mixer",index}};
        }

        JToken SnapshotReference(AudioMixerSnapshot snapshot,string path)
        {
            Mixer(snapshot.audioMixer,path);
            if(!snapshotIds.TryGetValue(snapshot,out var item))
                throw new NotSupportedException("Could not resolve mixer snapshot "+snapshot.name+".");
            return new JObject{{"$snapshot",new JArray(item.mixer,item.slot)}};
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
