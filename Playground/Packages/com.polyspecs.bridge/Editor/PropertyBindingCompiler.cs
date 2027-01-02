using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Animations;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Manager IDs and script handles are specific to the Editor process.
        // Store type names, binding flags and Unity's own path/property hashes.
        // A shared clip can then be rebound to a different root on the Lens.
        readonly List<(AnimationClip source,JObject entry)> propertyClips=new List<(AnimationClip,JObject)>();

        void CapturePropertyBindings(JArray nodes)
        {
            var definitions=new JArray();
            var sets=new JArray();
            var catalog=new Dictionary<(Type,string,int,uint,int,int,string),int>();
            var layouts=new Dictionary<string,int>();
            var routes=new ControllerCapture(this,null,"Animation bindings");
            var scriptsById=new Dictionary<EntityId,string>();
            int Mask(GenericBinding b)=>(b.isDiscrete?1:0)|(b.isObjectReference?2:0)|(b.isSerializeReference?4:0);
            string Script(GenericBinding b)=>scriptsById.TryGetValue(b.scriptEntityId,out var type)?type:null;
            int Define(Type type,string field,GenericBinding b,string route)
            {
                var key=(type,field,b.typeID,b.propertyNameHash,(int)b.customTypeID,Mask(b),Script(b));
                if(catalog.TryGetValue(key,out var old))return old;
                var index=definitions.Count;
                catalog.Add(key,index);
                definitions.Add(new JArray(TypeKey(type),field,b.typeID,b.propertyNameHash,(int)b.customTypeID,Mask(b),
                    route,Script(b)));
                return index;
            }
            // Record the curve table even for curves that have no sampled pose
            // channel. Preserve the player order and the hashes of nested paths.
            foreach(var t in objects){
                if(!t)continue;
                foreach(var behaviour in t.GetComponents<MonoBehaviour>()){
                    if(!behaviour)continue;
                    var asset=MonoScript.FromMonoBehaviour(behaviour);
                    if(asset)scriptsById[asset.GetEntityId()]=TypeKey(behaviour.GetType());
                }
            }
            for(int i=0;i<objects.Count;i++){
                var t=objects[i];
                if(!t||nodes[i] is not JObject node)continue;
                var go=t.gameObject;
                var names=AnimationUtility.GetAnimatableBindings(go,go);
                var authored=new Dictionary<(int,uint,int,int,string),int>();
                foreach(var channel in names){
                    var type=channel.type;
                    if(type==null||type==typeof(Transform)||(!typeof(Component).IsAssignableFrom(type)&&type!=typeof(GameObject))||!string.IsNullOrEmpty(channel.path))continue;
                    var field=channel.propertyName;
                    var owner=type==typeof(GameObject)?(UnityEngine.Object)go:go.GetComponent(type);
                    if(!owner)continue;
                    if(!GenericBindingUtility.CreateGenericBinding(owner,field,go,channel.isPPtrCurve,out var b))continue;
                    var route=routes.PropertyRoute(channel,t);
                    if(route==null&&b.isObjectReference&&scripts.Compiles(type)&&
                       typeof(MonoBehaviour).IsAssignableFrom(type)&&SafeReference(type,field))route="object";
                    if(route==null&&b.isObjectReference&&(type==typeof(SpriteRenderer)||type==typeof(UnityEngine.UI.Image))&&
                       field=="m_Sprite")route="api:sprite";
                    if(route==null)route=NativeMember(type,field);
                    var id=Define(type,field,b,route);
                    authored.TryAdd((b.typeID,b.propertyNameHash,b.customTypeID,Mask(b),Script(b)),id);
                }
                var order=new List<int>();
                foreach(var b in GenericBindingUtility.GetAnimatableBindings(go,go)){
                    if(authored.TryGetValue((b.typeID,b.propertyNameHash,b.customTypeID,Mask(b),Script(b)),out int id)){
                        order.Add(id);
                    }else{
                        // Transform bindings occur in the query, even though
                        // BindProperties skips the Transform type.
                        var type=b.typeID==4?typeof(Transform):typeof(UnityEngine.Object);
                        var anonymous=Define(type,null,b,null);
                        order.Add(anonymous);
                    }
                }
                var members=authored.Values.Distinct().OrderBy(v=>v).ToArray();
                var signature=string.Join(",",order)+"|"+string.Join(",",members);
                if(!layouts.TryGetValue(signature,out var slot)){
                    slot=sets.Count;
                    layouts.Add(signature,slot);
                    sets.Add(new JArray(new JArray(order),new JArray(members)));
                }
                node["propertySet"]=slot;
            }
            // The Editor exposes raw curves even for a converted clip. A
            // player retains those descriptors on legacy clips. Keep the
            // descriptor list independent of the sampled animation tracks.
            void CaptureCurves(AnimationClip source,JObject entry)
            {
                if(!source.legacy)return;
                var bindings=new JArray();
                foreach(var b in GenericBindingUtility.GetCurveBindings(source))
                    bindings.Add(new JArray(b.transformPathHash,b.propertyNameHash,b.typeID,b.customTypeID,Mask(b),Script(b)));
                entry["genericBindings"]=bindings;
            }
            foreach(var (source,entry) in propertyClips)CaptureCurves(source,entry);
            // Code may enumerate a serialized clip without playing it. In
            // that case the compiler intentionally omits the track library.
            foreach(var (source,entry) in clipReferences)
                if(entry["$clip"]==null)CaptureCurves(source,entry);
            data["propertyBindings"]=new JObject{{"entries",definitions},{"sets",sets}};
        }

        static bool SafeReference(Type type,string path)
        {
            foreach(var part in path.Split('.')){
                if(part.Length==0||part[0]=='$'||part=="__proto__")return false;
                var member=type.GetField(part,System.Reflection.BindingFlags.Instance|
                    System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.NonPublic);
                if(member==null||member.IsInitOnly||member.IsLiteral||member.IsNotSerialized||
                   !member.IsPublic&&member.GetCustomAttributes(typeof(SerializeField),true).Length==0)return false;
                type=member.FieldType;
            }
            return typeof(UnityEngine.Object).IsAssignableFrom(type);
        }

        static string NativeMember(Type type,string field)
        {
            string member=null;
            if(field=="m_Enabled"&&typeof(Behaviour).IsAssignableFrom(type))return "enabled";
            if(type==typeof(Camera))member=field switch {
                "field of view"=>"fieldOfView","orthographic size"=>"orthographicSize",
                "orthographic"=>"orthographic","near clip plane"=>"nearClipPlane","far clip plane"=>"farClipPlane",
                "m_Depth"=>"depth","m_FocalLength"=>"focalLength","m_FieldOfView"=>"fieldOfView",_=>null};
            if(type==typeof(AudioSource))member=field switch {
                "m_Pitch"=>"pitch","m_Volume"=>"volume","m_DopplerLevel"=>"dopplerLevel",
                "m_StereoPan"=>"panStereo","m_PanLevel"=>"spatialBlend","m_Mute"=>"mute",
                "MinDistance"=>"minDistance","MaxDistance"=>"maxDistance",_=>null};
            if(type==typeof(CanvasGroup))member=field switch {
                "m_Interactable"=>"interactable","m_BlocksRaycasts"=>"blocksRaycasts",
                "m_IgnoreParentGroups"=>"ignoreParentGroups",_=>null};
            return member==null?null:"api:"+member;
        }
    }
}
