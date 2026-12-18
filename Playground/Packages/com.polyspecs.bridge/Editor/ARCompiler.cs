using System;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Events;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // Keep AR Foundation an optional project dependency. The serialized
    // settings are read from the package installed in the source project.
    internal sealed partial class SceneCompiler
    {
        // XR Core Utilities and the Input System can be installed without
        // XRI. Respect the authored camera and driver mode in either setup.
        bool CaptureTrackingSpace(Component c,JObject node,string path)
        {
            var type=c.GetType();
            bool origin=type.FullName=="Unity.XR.CoreUtils.XROrigin"&&type.Assembly.GetName().Name=="Unity.XR.CoreUtils";
            if(!origin&&type.FullName!="UnityEngine.SpatialTracking.TrackedPoseDriver"&&
                type.FullName!="UnityEngine.InputSystem.XR.TrackedPoseDriver")return false;
            if(!origin&&Id(c.transform)!=(int?)data["camera"])return false;
            if(data["xr"]==null)data["xr"]=new JObject{{"hands",true}};
            var xr=(JObject)data["xr"];
            using var serial=new SerializedObject(c);
            int Number(string name)=>serial.FindProperty(name)?.intValue??0;
            bool enabled=((Behaviour)c).enabled;
            if(!origin){
                if(enabled)xr["trackedCamera"]=Number("m_TrackingType");
                return true;
            }
            if(xr["space"]!=null)report.Warn("PS415",path,"Use one XR Origin per standalone scene.");
            var eye=serial.FindProperty("m_Camera")?.objectReferenceValue as Camera;
            var floor=serial.FindProperty("m_CameraFloorOffsetObject")?.objectReferenceValue as GameObject;
            var basis=serial.FindProperty("m_OriginBaseGameObject")?.objectReferenceValue as GameObject;
            var id=Id(basis?basis.transform:c.transform);
            var mode=Number("m_RequestedTrackingOriginMode");
            if(mode>1)report.Warn("PS477",path,"SPECS uses a device-relative tracking origin. Place content on a detected plane to measure its height.");
            xr["space"]=id;
            xr["trackingSpace"]=floor?Id(floor.transform):id;
            xr["head"]=eye?Id(eye.transform):0;
            data["locomotion"]=true;
            var space=new JObject{{"height",serial.FindProperty("m_CameraYOffset")?.floatValue??0},{"mode",mode}};
            if(!enabled)space["enabled"]=false;
            node["xrSpace"]=space;
            return true;
        }

        bool CaptureAR(Component c,JObject node,string path)
        {
            var type=c.GetType();
            if(type.Namespace!="UnityEngine.XR.ARFoundation"||type.Assembly.GetName().Name!="Unity.XR.ARFoundation")
                return false;
            switch(type.Name){
                case "ARSession":case "ARAnchorManager":case "ARPlaneManager":case "ARRaycastManager":
                case "ARPlane":case "ARRaycast":case "ARAnchor":break;
                case "ARCameraBackground":case "ARCameraManager":case "ARInputManager":
                    report.Warn("PS474",path,type.Name+" uses the SPECS display and device tracking. Camera images, native camera configuration and AR camera events are unavailable.");
                    return true;
                default:return false;
            }
            scripts.ARType(type);
            var fields=new SerializedObject(c);
            var item=new JObject{{"type",TypeKey(type)},{"enabled",((Behaviour)c).enabled}};
            int Number(string name,int fallback)=>fields.FindProperty(name)?.intValue??fallback;
            bool Flag(string name,bool fallback)=>fields.FindProperty(name)?.boolValue??fallback;
            if(type.Name=="ARSession"){
                item["attemptUpdate"]=Flag("m_AttemptUpdate",true);
                item["matchFrameRateRequested"]=Flag("m_MatchFrameRate",true);
                item["requestedTrackingMode"]=Number("m_TrackingMode",2);
            }else if(type.Name.EndsWith("Manager",StringComparison.Ordinal)){
                string key=type.Name.Substring(2,type.Name.Length-9);
                string prop="m_"+key+"Prefab";
                var prefab=fields.FindProperty(prop)?.objectReferenceValue as GameObject;
                if(prefab)item["prefab"]=Reference(prefab,path+"."+prop);
                if(key=="Plane")item["requestedDetectionMode"]=Number("m_DetectionMode",-1);
                if(type.GetProperty("trackablesChanged",BindingFlags.Instance|BindingFlags.Public)?.GetValue(c) is UnityEventBase evt&&evt.GetPersistentEventCount()>0){
                    const string property="<trackablesChanged>k__BackingField";
                    item["changed"]=new JObject{{"$event",Callbacks(path,evt,c,property)},{"$type",TypeKey(evt.GetType())}};
                }
            }else{
                item["destroyOnRemoval"]=Flag("m_DestroyOnRemoval",true);
                if(type.Name=="ARPlane")item["vertexChangedThreshold"]=fields.FindProperty("m_VertexChangedThreshold")?.floatValue??.01f;
            }
            if(!(node["ar"] is JArray))node["ar"]=new JArray();
            ((JArray)node["ar"]).Add(item);
            return true;
        }
    }

    internal sealed partial class ScriptCompiler
    {
        internal bool UsesARRecords {get;private set;}
        internal JObject ARLayouts {get;private set;}

        // Reflected offsets keep raw TrackableChanges and NativeArray views
        // aligned with the copy of AR Foundation installed in this project.
        void ARLayout(Type t)
        {
            EnableAddresses();
            ARLayouts??=new JObject();
            var element=t.GetGenericArguments()[0];
            var key=t.Assembly.GetType("UnityEngine.XR.ARSubsystems.TrackableId",true);
            ARLayouts[TypeKey(element)]=JToken.Parse(StorageLayout(element));
            ARLayouts[TypeKey(key)]=JToken.Parse(StorageLayout(key));
        }

        static string ARField(Type owner,string name)
        {
            if(owner.Namespace!="UnityEngine.XR.ARSubsystems"||!name.StartsWith("m_",StringComparison.Ordinal)||name.Length<=2)
                return name;
            switch(name){
                case "m_Id":return owner.Name=="XRAnchor"?"trackableId":name;
                case "m_GuidLow":return "low";
                case "m_GuidHigh":return "high";
            }
            return char.ToLowerInvariant(name[2])+name.Substring(3);
        }

        internal bool UsesAR {get;private set;}
        internal bool UsesARAnchors {get;private set;}
        internal bool UsesARPlanes {get;private set;}

        static bool ARNamespace(Type t)=>t.Namespace=="UnityEngine.XR.ARFoundation"||t.Namespace=="UnityEngine.XR.ARSubsystems";
        static bool ARPackage(Type t)=>ARNamespace(t)&&ModuleName(t.Assembly)=="Unity.XR.ARFoundation";

        // AR Foundation contains native-facing managers alongside ordinary
        // C# behaviours, algorithms and extension methods. Loading one helper
        // must never convert a subsystem provider into game code.
        bool ARManaged(Type t)
        {
            if(!ARPackage(t)||t.IsEnum||t.IsArray||
                t.IsByRef||t.IsPointer||t.IsInterface||typeof(Delegate).IsAssignableFrom(t)||
                bindings.ContainsKey(TypeKey(t)))return false;
            if(t.Namespace=="UnityEngine.XR.ARSubsystems")
                return t.IsSealed&&t.IsAbstract&&t.Name.EndsWith("Extensions",StringComparison.Ordinal);
            return t.IsSealed&&t.IsAbstract||t.BaseType==typeof(MonoBehaviour)||
                t.DeclaringType!=null&&ARManaged(t.DeclaringType);
        }
        internal bool ARType(Type type)
        {
            if(type.Namespace=="Unity.XR.CoreUtils.Collections"&&type.Name.StartsWith("ReadOnlyList",StringComparison.Ordinal)){
                UsesAR=UsesGuid=UsesInt64=UsesCollections=UsesBuffers=UsesValueContracts=true;
                return false;
            }
            if(!ARNamespace(type)||type.IsEnum||scripts.Contains(type.Assembly)||ARManaged(type))return false;
            UsesAR=UsesGuid=UsesInt64=UsesCollections=UsesBuffers=UsesValueContracts=true;
            if(type.Name is "BoundedPlane" or "XRAnchor" or "XRRaycast" or "XRLoadAnchorResult" or
                "XRSaveAnchorResult" or "TrackingSubsystem`4" or "TrackableChanges`1")
                UsesARRecords=true;
            switch(type.Name){
                case "XRSubsystem`3":case "XRSessionSubsystem":case "XRSessionSubsystemDescriptor":
                    UsesAwaitables=UsesScheduling=true;
                    break;
                case "XRAnchorSubsystem":case "XRAnchorSubsystemDescriptor":
                case "ARAnchor":case "ARAnchorManager":
                    UsesARAnchors=UsesAwaitables=UsesScheduling=true;
                    break;
                case "ARPlane":case "ARPlaneManager":case "ARRaycast":case "ARRaycastManager":
                case "XRPlaneSubsystemDescriptor":case "XRRaycastSubsystemDescriptor":case "XRRaycastSubsystem":
                case "XRPlaneSubsystem":case "XRRaycastHit":case "ARRaycastHit":case "ARPlaneBoundaryChangedEventArgs":
                case "ARRaycastUpdatedEventArgs":case "TrackableTypeExtensions":case "PlaneClassificationExtensions":
                    UsesARPlanes=true;
                    break;
            }
            return true;
        }
    }
}
