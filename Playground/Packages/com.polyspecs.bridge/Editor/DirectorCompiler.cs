using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.Playables;
using static PolySpecs.Editor.Format;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // The Timeline package is optional. Read its public asset API in
        // the Editor and keep only track data and reachable callbacks.
        const string TimelinePrefix="UnityEngine.Timeline.";
        // A Timeline clip can appear on more than one track. Preserve all
        // requested variants, including both values when the settings differ.
        readonly Dictionary<AnimationClip,SortedSet<int>> timelineFeet=new Dictionary<AnimationClip,SortedSet<int>>();
        bool TimelineFeet(AnimationClip clip,bool enabled)
        {
            if(clip&&clip.humanMotion){
                if(!timelineFeet.TryGetValue(clip,out var flags))
                    timelineFeet.Add(clip,flags=new SortedSet<int>());
                flags.Add(enabled?1:0);
            }
            return enabled;
        }

        static Type TimelineBase(Type type,string name)
        {
            for(var t=type;t!=null;t=t.BaseType)
                if(t.FullName==TimelinePrefix+name)return t;
            return null;
        }
        static object TimelineValue(object sender,string member,object fallback=null)
        {
            if(sender==null)return fallback;
            var type=sender.GetType();
            return type.GetProperty(member)?.GetValue(sender)??type.GetField(member)?.GetValue(sender)??fallback;
        }
        static IEnumerable<object> TimelineItems(object owner,string method)
        {
            if(owner?.GetType().GetMethod(method,Type.EmptyTypes)?.Invoke(owner,null) is IEnumerable source)
                foreach(var item in source)if(item!=null)yield return item;
        }
        static double TimeValue(object value,string name,double fallback=0)
        {
            var number=Convert.ToDouble(TimelineValue(value,name,fallback));
            return double.IsFinite(number)?number:fallback;
        }
        static string TimelineName(object value,string name,string fallback="None")=>
            TimelineValue(value,name)?.ToString()??fallback;

        readonly Dictionary<string,PropertyName> exposedIds=new Dictionary<string,PropertyName>();
        readonly List<(PlayableDirector director,JArray values,string path)> directorValues=
            new List<(PlayableDirector,JArray,string)>();
        string PropertyId(PropertyName name)
        {
            if(PropertyName.IsNullOrEmpty(name))return "";
            var label=name.ToString();
            int last=label.LastIndexOf(':');
            if(last>=0&&int.TryParse(label.Substring(last+1),out _))label=label.Substring(0,last);
            exposedIds[label]=name;
            return label;
        }
        JObject CaptureExposed(object value,string path)
        {
            scripts.RequireDirector();
            return new JObject{{"$type","ExposedReference`1"},{"$struct",true},
                {"exposedName",PropertyId((PropertyName)TimelineValue(value,"exposedName"))},
                {"defaultValue",Reference(TimelineValue(value,"defaultValue") as Object,path)}};
        }
        void CompleteDirectors()
        {
            foreach(var (director,values,path) in directorValues){
                foreach(var pair in exposedIds.ToArray()){
                    var target=director.GetReferenceValue(pair.Value,out bool valid);
                    if(valid)values.Add(new JObject{{"id",pair.Key},{"value",Reference(target,path)}});
                }
            }
        }
        void CaptureDirector(JObject node,PlayableDirector director,string path)
        {
            scripts.RequireDirector();
            var links=new JArray();
            var refs=new JArray();
            var asset=director.playableAsset;
            if(director.timeUpdateMode==DirectorUpdateMode.DSPClock)
                report.Warn("PS175",path,"DSP clock timing falls back to the unscaled frame clock.");
            if(asset)foreach(var output in asset.outputs){
                if(!output.sourceObject)continue;
                var binding=director.GetGenericBinding(output.sourceObject);
                links.Add(new JObject{{"key",Reference(output.sourceObject,path)},{"target",Reference(binding,path)}});
            }
            var raw=new JObject{{"enabled",director.enabled},{"playOnAwake",director.playOnAwake},
                {"mode",(int)director.timeUpdateMode},{"wrap",(int)director.extrapolationMode},
                {"initial",director.initialTime},{"asset",Reference(asset,path)},{"links",links},{"references",refs}};
            directorValues.Add((director,refs,path));
            node["director"]=raw;
        }

        static bool IsSignalReceiver(Component obj)=>TimelineBase(obj.GetType(),"SignalReceiver")!=null;
        void CaptureSignals(JObject node,Component receiver,string path)
        {
            scripts.RequireDirector();
            var signals=new JArray();
            var type=receiver.GetType();
            int count=(int)type.GetMethod("Count",Type.EmptyTypes).Invoke(receiver,null);
            for(int i=0;i<count;i++){
                var key=type.GetMethod("GetSignalAssetAtIndex").Invoke(receiver,new object[]{i}) as Object;
                var reaction=type.GetMethod("GetReactionAtIndex").Invoke(receiver,new object[]{i}) as UnityEventBase;
                var entry=new JObject{{"asset",Reference(key,path)}};
                if(reaction!=null)entry["reaction"]=new JObject{{"$event",Callbacks(path,reaction,receiver,$"m_Events.m_Events.Array.data[{i}]")}};
                signals.Add(entry);
            }
            node["signals"]=new JObject{{"enabled",((Behaviour)receiver).enabled},{"reactions",signals}};
        }
        bool CapturePlayableAsset(ScriptableObject asset,JObject fields,string path)
        {
            var type=asset.GetType();
            if(type.FullName==TimelinePrefix+"SignalAsset"){scripts.RequireDirector();return true;}
            if(type.FullName==TimelinePrefix+"SignalEmitter"){
                scripts.RequireDirector();
                fields["time"]=TimeValue(asset,"time");
                fields["asset"]=Reference(TimelineValue(asset,"asset") as Object,path);
                fields["parent"]=Reference(TimelineValue(asset,"parent") as Object,path);
                fields["emitOnce"]=TimelineValue(asset,"emitOnce") is true;
                fields["retroactive"]=TimelineValue(asset,"retroactive") is true;
                return true;
            }
            // The optional Timeline package defines IMarker. A marker can
            // implement it directly or inherit its clock and parent from
            // Marker. Only notifications have a dispatch phase.
            var markerInterface=type.GetInterface(TimelinePrefix+"IMarker");
            if(markerInterface!=null){
                scripts.RequireDirector();
                scripts.Register(type);
                var boundary=TimelineBase(type,"Marker")??typeof(ScriptableObject);
                fields.Merge(CaptureFields(asset,boundary,path));
                var init=type.GetMethod("OnInitialize",new[]{markerInterface.GetProperty("parent").PropertyType});
                if(init!=null&&init.DeclaringType!=boundary)fields["$initialize"]=scripts.RegisterCallback(init);
                fields["$marker"]=true;
                fields["$notification"]=asset is INotification;
                fields["time"]=Convert.ToDouble(markerInterface.GetProperty("time").GetValue(asset));
                fields["parent"]=Reference(markerInterface.GetProperty("parent").GetValue(asset) as Object,path);
                return true;
            }
            if(!(asset is PlayableAsset playable))return false;
            scripts.RequireDirector();
            var label=type.FullName;
            if(label==TimelinePrefix+"TimelineAsset"){
                fields["$timeline"]=true;
                if(TimelineName(asset,"durationMode")=="FixedLength")fields["fixedDuration"]=true;
                fields["duration"]=playable.duration;
                fields["tracks"]=new JArray(TimelineItems(asset,"GetOutputTracks").OfType<Object>().Select(t=>Reference(t,path)));
                fields["roots"]=new JArray(TimelineItems(asset,"GetRootTracks").OfType<Object>().Select(t=>Reference(t,path)));
                var markers=TimelineValue(asset,"markerTrack") as Object;
                if(markers)fields["markerTrack"]=Reference(markers,path);
            }
            else if(TimelineBase(type,"TrackAsset") is Type track){
                CaptureTrack(playable,track,fields,path);
                return true;
            }
            else if(label==TimelinePrefix+"AnimationPlayableAsset"){
                scripts.RequireDirector(true);
                var source=TimelineValue(asset,"clip") as AnimationClip;
                fields["applyFootIK"]=TimelineFeet(source,TimelineValue(asset,"applyFootIK",true) is true);
                fields["clip"]=Reference(source,path);
                return true;
            }
            else if(label==TimelinePrefix+"AudioPlayableAsset"){
                scripts.RequireAudioPlayables();
                fields["$audio"]=true;
                fields["clip"]=ClipToken(TimelineValue(asset,"clip") as AudioClip);
                fields["loop"]=TimelineValue(asset,"loop") is true;
                fields["duration"]=TimeValue(asset,"duration");
                AudioProperties(asset,fields,false);
            }
            else if(label==TimelinePrefix+"ControlPlayableAsset"){
                fields["$control"]=true;
                fields["sourceGameObject"]=CaptureExposed(TimelineValue(asset,"sourceGameObject"),path);
                fields["prefabGameObject"]=Reference(TimelineValue(asset,"prefabGameObject") as GameObject,path);
                foreach(string key in new[]{"updateDirector","updateParticle","updateITimeControl","searchHierarchy","active"})
                    fields[key]=TimelineValue(asset,key) is true;
                fields["particleRandomSeed"]=Convert.ToUInt32(TimelineValue(asset,"particleRandomSeed",0));
                fields["postPlayback"]=Convert.ToInt32(TimelineValue(asset,"postPlayback",2));
                fields["directorOnClipEnd"]=Convert.ToInt32(TimelineValue(asset,"directorOnClipEnd",0));
                fields["duration"]=TimeValue(asset,"duration");
                fields["clipCaps"]=Convert.ToInt32(TimelineValue(asset,"clipCaps",0));
                return true;
            }
            else if(label==TimelinePrefix+"ActivationPlayableAsset"){
                fields["$activation"]=true;
                return true;
            }
            else if(label.StartsWith(TimelinePrefix,StringComparison.Ordinal)){
                report.Warn("PS175",path,"Unsupported Timeline asset "+type.Name+". This asset keeps its duration only.");
                fields["duration"]=TimeValue(asset,"duration");
                return true;
            }
            else {
                var create=type.GetMethod("CreatePlayable",new[]{typeof(PlayableGraph),typeof(GameObject)});
                if(create==null||create.IsAbstract)throw new NotSupportedException("No playable factory for "+label);
                fields["$create"]=scripts.RegisterCallback(create);
                fields.Merge(CaptureFields(asset,typeof(PlayableAsset),path));
                fields["duration"]=TimeValue(asset,"duration");
            }
            var outputs=new JArray();
            foreach(var output in playable.outputs){
                var key=output.sourceObject;
                outputs.Add(new JObject{{"$type","Playables.PlayableBinding"},{"$struct",true},{"streamName",output.streamName},
                    {"sourceObject",Reference(key,path)},{"outputTargetType",output.outputTargetType!=null?TypeKey(output.outputTargetType):null}});
            }
            fields["outputs"]=outputs;
            return true;
        }

        void CaptureTrack(PlayableAsset track,Type boundary,JObject fields,string path)
        {
            var type=track.GetType();
            var kind=type.FullName;
            string label=path+" / "+track.name;
            var clips=new JArray();
            var markers=new JArray();
            var mode="unsupported";
            if(kind==TimelinePrefix+"AnimationTrack"){
                scripts.RequireDirector(true);
                mode="motion";
                var mask=TimelineValue(track,"avatarMask") as AvatarMask;
                fields["applyAvatarMask"]=TimelineValue(track,"applyAvatarMask") is true;
                if(mask)fields["avatarMask"]=AvatarReference(mask);
                CaptureOffsets(fields,track);
                fields["offsetMode"]=TimelineName(track,"trackOffset");
                if(TimelineValue(track,"infiniteClip") is AnimationClip infinite&&infinite){
                    fields["infinite"]=PlayableClipReference(infinite);
                    // This property is internal to the Timeline package.
                    // The serialized flag also covers older track versions.
                    using var serialized=new UnityEditor.SerializedObject(track);
                    bool enabled=serialized.FindProperty("m_InfiniteClipApplyFootIK")?.boolValue??true;
                    fields["infiniteFootIK"]=TimelineFeet(infinite,enabled);
                    // An infinite clip can share its track with animated
                    // subtracks. Its offset belongs to this clip alone.
                    var placement=new JObject();
                    CaptureOffsets(placement,track,"infiniteClipOffset");
                    if(placement.HasValues)fields["infiniteOffset"]=placement;
                }

            }
            else if(kind==TimelinePrefix+"AudioTrack"){
                scripts.RequireAudioPlayables();
                mode="audio";
                AudioProperties(track,fields,true);
                AudioCurves(track,fields,label,true);
            }
            else if(kind==TimelinePrefix+"ActivationTrack"){
                mode="activation";fields["post"]=Convert.ToInt32(TimelineValue(track,"postPlaybackState",3));
            }
            else if(kind==TimelinePrefix+"SignalTrack"||kind==TimelinePrefix+"MarkerTrack")mode="signals";
            else if(kind==TimelinePrefix+"ControlTrack")mode="control";
            else if(kind==TimelinePrefix+"GroupTrack")mode="group";
            else if(!kind.StartsWith(TimelinePrefix,StringComparison.Ordinal)){
                var mixer=type.GetMethod("CreateTrackMixer",new[]{typeof(PlayableGraph),typeof(GameObject),typeof(int)});
                if(mixer!=null&&mixer.DeclaringType!=boundary)fields["$mixFactory"]=scripts.RegisterCallback(mixer);
                fields.Merge(CaptureFields(track,boundary,label));
                mode="script";
            }
            if(mode=="unsupported")report.Warn("PS175",label,"Unsupported Timeline track "+type.Name+". Its clips will not run.");
            CaptureParameters(track,fields,label,mode);
            fields["kind"]=mode;
            fields["$track"]=true;
            fields["muted"]=TimelineValue(track,"muted",false) is true;
            fields["mutedInHierarchy"]=TimelineValue(track,"mutedInHierarchy",false) is true;
            fields["children"]=new JArray(TimelineItems(track,"GetChildTracks").OfType<Object>().Select(child=>Reference(child,label)));
            if(TimelineValue(track,"parent") is Object parent&&parent)fields["parent"]=Reference(parent,label);
            fields["start"]=TimeValue(track,"start");fields["end"]=TimeValue(track,"end");
            fields["duration"]=TimeValue(track,"duration");
            if(mode=="script"||mode=="motion"||mode=="activation"||mode=="control"||mode=="audio"){
                foreach(var item in TimelineItems(track,"GetClips").OrderBy(c=>TimeValue(c,"start"))){
                    if(clips.Count>=2048)throw new NotSupportedException("A track supports at most 2,048 clips.");
                    var clip=TimelineValue(item,"asset") as Object;
                    if(!clip){report.Warn("PS175",label,"A Timeline clip is missing its asset.");continue;}
                    double duration=TimeValue(item,"duration");
                    var data=new JObject{{"$type","Timeline.TimelineClip"},{"asset",Reference(clip,label)},{"duration",duration},
                        {"start",TimeValue(item,"start")},{"end",TimeValue(item,"end")},{"name",TimelineName(item,"displayName","")},
                        {"timeScale",TimeValue(item,"timeScale",1)},{"clipIn",TimeValue(item,"clipIn")},
                        {"pre",TimelineName(item,"preExtrapolationMode")},{"post",TimelineName(item,"postExtrapolationMode")}};
                    CaptureParameters(item,data,label,mode);
                    if(mode=="audio")AudioCurves(item,data,label,false);
                    if(mode=="motion"){
                        CaptureOffsets(data,clip);
                        if(TimelineValue(clip,"removeStartOffset") is true)data["removeStart"]=true;
                        data["loop"]=TimelineName(clip,"loop","UseSourceAsset");
                    }
                    foreach(var side in new[]{"In","Out"}){
                        var span=TimeValue(item,"mix"+side+"Duration");
                        if(span<=0)continue;
                        data["mix"+side+"Duration"]=span;
                        if(TimelineValue(item,"mix"+side+"Curve") is AnimationCurve curve){
                            this.data["curves"]=true;
                            data["mix"+side]=CurveData.Curve(curve);
                        }
                    }
                    CaptureTiming(item,data);
                    clips.Add(data);
                }
            }
            foreach(var marker in TimelineItems(track,"GetMarkers")){
                if(marker is Object value)markers.Add(Reference(value,label));
                else report.Warn("PS175",label,"Timeline markers must be ScriptableObject assets.");
            }
            fields["clips"]=clips;fields["markers"]=markers;
        }

        void CaptureTiming(object clip,JObject record)
        {
            // Fields with default values are reconstructed from the compact
            // model. Store an unbounded interval as a flag, never Infinity.
            record["caps"]=Convert.ToInt32(TimelineValue(clip,"clipCaps",16));
            var length=TimeValue(clip,"clipAssetDuration",double.MaxValue);
            if(length!=double.MaxValue)record["assetDuration"]=length;
            if(TimelineValue(clip,"recordable") is true)record["recordable"]=true;
            foreach(string side in new[]{"In","Out"}){
                double ease=TimeValue(clip,"ease"+side+"Duration");
                double blend=TimeValue(clip,"blend"+side+"Duration",-1);
                int mode=Convert.ToInt32(TimelineValue(clip,"blend"+side+"CurveMode",0));
                if(ease!=0)record["ease"+side]=ease;
                if(blend!=-1)record["blend"+side]=blend;
                if(mode!=0)record["curveMode"+side]=mode;
                // Even a zero length fade can be read or edited by a script.
                if(record["mix"+side]==null&&TimelineValue(clip,"mix"+side+"Curve") is AnimationCurve curve&&curve.length!=0){
                    data["curves"]=true;
                    record["mix"+side]=CurveData.Curve(curve);
                }
            }
        }

        void CaptureParameters(object owner,JObject data,string path,string mode)
        {
            if(!(TimelineValue(owner,"curves") is AnimationClip clip)||!clip)return;
            data["hasCurves"]=!clip.empty;
            scripts.RequireAnimatedProperties();
            data["curves"]=PlayableClipReference(clip);
            if(!clip.empty&&mode!="script"&&mode!="audio")
                report.Warn("PS175",path,"Parameter curves require a script playable or an audio track.");
        }

        // Timeline's AudioTrack inspector stores the mixer and clip
        // parameters in two serializable records. Read the public serialized
        // representation without requiring the Timeline package at compile time.
        static void AudioProperties(Object asset,JObject data,bool track)
        {
            using var source=new UnityEditor.SerializedObject(asset);
            var values=source.FindProperty(track?"m_TrackProperties":"m_ClipProperties");
            data["volume"]=values?.FindPropertyRelative("volume")?.floatValue??1;
            if(track){
                data["pan"]=values?.FindPropertyRelative("stereoPan")?.floatValue??0;
                data["blend"]=values?.FindPropertyRelative("spatialBlend")?.floatValue??0;
            }
            else data["buffer"]=source.FindProperty("m_bufferingTime")?.floatValue??.1f;
        }

        void AudioCurves(object owner,JObject data,string path,bool track)
        {
            if(!(TimelineValue(owner,"curves") is AnimationClip curves)||!curves)return;
            foreach(var binding in UnityEditor.AnimationUtility.GetCurveBindings(curves)){
                string key=binding.propertyName.Split('.').Last();
                if(key!="volume"&&(!track||key!="stereoPan"&&key!="spatialBlend")){
                    report.Warn("PS175",path,"Unsupported audio curve "+binding.propertyName);
                    continue;
                }
                var curve=UnityEditor.AnimationUtility.GetEditorCurve(curves,binding);
                if(curve!=null&&curve.length!=0)data[key+"Curve"]=CurveData.Curve(curve);
            }
        }

        static void CaptureOffsets(JObject data,object value,string prefix="")
        {
            var position=TimelineValue(value,prefix.Length==0?"position":prefix+"Position");
            var rotation=TimelineValue(value,prefix.Length==0?"rotation":prefix+"Rotation");
            if(position is Vector3 p&&p!=Vector3.zero)data["position"]=V(p);
            if(rotation is Quaternion q&&q!=Quaternion.identity)data["rotation"]=new JArray(q.x,q.y,q.z,q.w);
        }
    }
}
