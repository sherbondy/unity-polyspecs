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

        readonly JObject arImageLibraries=new JObject();
        readonly System.Collections.Generic.Dictionary<string,ScriptableObject> arImageSources=new();

        void ImageData()
        {
            // Omit provider-specific blobs unless the game reads the store.
            foreach(var pair in arImageSources){
                if(pair.Value.GetType().GetProperty("dataStore")?.GetValue(pair.Value) is not
                    System.Collections.Generic.IReadOnlyDictionary<string,byte[]> data||data.Count==0)continue;
                var encoded=new JArray();
                var keys=new System.Collections.Generic.List<string>(data.Keys);
                keys.Sort(StringComparer.Ordinal);
                foreach(string key in keys)
                    encoded.Add(new JArray(key,data[key]==null?null:Convert.ToBase64String(data[key])));
                arImageLibraries[pair.Key]["data"]=encoded;
            }
        }

        // Unity may omit the source Texture2D from a player build. Keep
        // referenceImage.texture null in that case, but resolve its asset
        // GUID in the Editor to compile the Lens marker itself.
        JToken ImageLibrary(ScriptableObject library,string path)
        {
            var schema=library.GetType();
            scripts.ARType(schema);
            var id=(Guid)schema.GetProperty("guid").GetValue(library);
            var key=id.ToString("D");
            var token=new JObject{{"$imageLibrary",key}};
            if(arImageLibraries[key]!=null)return token;
            var rows=new JArray();
            var result=new JObject{{"guid",key},{"name",library.name},{"images",rows}};
            var mode=schema.GetProperty("movingImageType");
            if(mode!=null)result["movingImageType"]=Convert.ToInt32(mode.GetValue(library));
            arImageLibraries[key]=result;
            arImageSources[key]=library;
            foreach(object image in (System.Collections.IEnumerable)library){
                object Field(string name)=>image.GetType().GetProperty(name)?.GetValue(image);
                var texture=Field("texture") as Texture2D;
                var guid=(Guid)Field("guid");
                var texGuid=(Guid)Field("textureGuid");
                var source=texture?texture:AssetDatabase.LoadAssetAtPath<Texture2D>(
                    AssetDatabase.GUIDToAssetPath(texGuid.ToString("N")));
                var size=(Vector2)Field("size");
                var row=new JObject{{"name",(string)Field("name")},{"guid",guid.ToString("D")},
                    {"textureGuid",texGuid.ToString("D")},{"keep",texture!=null},
                    {"specifySize",(bool)Field("specifySize")},{"size",new JArray(size.x,size.y)},
                    {"movingImageType",Convert.ToInt32(Field("movingImageType")??0)}};
                if(source)row["texture"]=assets.TextureId(source);
                if(!source||!(bool)row["specifySize"]||size.x<=0||size.y<=0)
                    report.Warn("PS506",path+"["+rows.Count+"]","An image marker needs an imported Texture2D and a positive physical size. This entry is readable but cannot be tracked on SPECS.");
                else if(Math.Abs(size.x/size.y*source.height/source.width-1)>.02)
                    report.Warn("PS506",path+"["+rows.Count+"]","The marker dimensions differ from the texture aspect. Check the printed image. SPECS uses the height in centimeters and the texture aspect.");
                rows.Add(row);
            }
            if(rows.Count>10)report.Warn("PS508",path,"Image tracking supports ten markers in a Lens. This library is readable but cannot be activated. Split it before starting tracking.");
            return token;
        }

        bool CaptureAR(Component c,JObject node,string path)
        {
            var type=c.GetType();
            if(type.Namespace!="UnityEngine.XR.ARFoundation"||type.Assembly.GetName().Name!="Unity.XR.ARFoundation")
                return false;
            switch(type.Name){
                case "ARSession":case "ARAnchorManager":case "ARPlaneManager":case "ARRaycastManager":
                case "ARPointCloudManager":case "ARPointCloud":
                case "ARTrackedImageManager":case "ARTrackedImage":
                case "ARPlane":case "ARRaycast":case "ARAnchor":break;
                case "ARCameraManager":break;
                case "ARCameraBackground":case "ARInputManager":
                    report.Warn("PS474",path,type.Name+" uses optical passthrough and device tracking. Enable Camera Frames on ARCameraManager projects that require a world camera stream.");
                    return true;
                default:return false;
            }
            scripts.ARType(type);
            var fields=new SerializedObject(c);
            var item=new JObject{{"type",TypeKey(type)},{"enabled",((Behaviour)c).enabled}};
            int Number(string name,int fallback)=>fields.FindProperty(name)?.intValue??fallback;
            bool Flag(string name,bool fallback)=>fields.FindProperty(name)?.boolValue??fallback;
            if(type.Name=="ARCameraManager"){
                item["autoFocusRequested"]=Flag("m_AutoFocus",true);
                item["imageStabilizationRequested"]=Flag("m_ImageStabilization",false);
                item["requestedFacingDirection"]=Number("m_FacingDirection",1);
                item["requestedLightEstimation"]=Number("m_LightEstimation",0);
                item["requestedBackgroundRenderingMode"]=Number("m_RenderMode",0);
                item["requestedCameraTorchMode"]=Number("m_TorchMode",0);
            }else if(type.Name=="ARSession"){
                item["attemptUpdate"]=Flag("m_AttemptUpdate",true);
                item["matchFrameRateRequested"]=Flag("m_MatchFrameRate",true);
                item["requestedTrackingMode"]=Number("m_TrackingMode",2);
            }else if(type.Name.EndsWith("Manager",StringComparison.Ordinal)){
                string key=type.Name.Substring(2,type.Name.Length-9);
                string prop="m_"+key+"Prefab";
                var prefab=fields.FindProperty(prop)?.objectReferenceValue as GameObject;
                if(prefab)item["prefab"]=Reference(prefab,path+"."+prop);
                if(key=="Plane")item["requestedDetectionMode"]=Number("m_DetectionMode",-1);
                if(key=="TrackedImage"){
                    if(fields.FindProperty("m_SerializedLibrary")?.objectReferenceValue is ScriptableObject library)
                        item["library"]=ImageLibrary(library,path+".referenceLibrary");
                    item["moving"]=Number("m_MaxNumberOfMovingImages",0);
                }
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
        internal bool UsesARCamera {get;private set;}
        internal bool UsesWebCam {get;private set;}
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
                case "m_Id":return owner.Name is "XRAnchor" or "XRTrackedImage"?"trackableId":name;
                case "m_GuidLow":return "low";
                case "m_GuidHigh":return "high";
            }
            return char.ToLowerInvariant(name[2])+name.Substring(3);
        }

        internal bool UsesAR {get;private set;}
        internal bool UsesARAnchors {get;private set;}
        internal bool UsesARPlanes {get;private set;}
        internal bool UsesARPoints {get;private set;}
        internal bool UsesARMeshes {get;private set;}
        internal bool UsesARImages {get;private set;}
        internal bool ReadsImageData {get;private set;}

        // Keep AR Foundation's own manager, queue, events and data structures
        // in the project player image. The XR mesh subsystem is the boundary
        // between those classes and a platform's scene reconstruction API.
        static bool MeshRecord(Type t)=>t.Namespace=="UnityEngine.XR"&&
            ModuleName(t.Assembly)=="UnityEngine.XRModule"&&
            t.Name is ("MeshId" or "MeshTransform" or "MeshInfo" or "MeshGenerationResult" or "HashCodeHelper");

        bool loaderLinked;
        void LinkXRManagement(Type type,MethodBase method)
        {
            if(type.Namespace!="UnityEngine.XR.Management"||ModuleName(type.Assembly)!="Unity.XR.Management")return;
            if(method.IsGenericMethod&&method.Name is ("GetLoadedSubsystem" or "StartSubsystem" or "StopSubsystem" or "DestroySubsystem")){
                var request=method.GetGenericArguments()[0];
                if(request.FullName=="UnityEngine.XR.XRMeshSubsystem")ARType(request);
            }
            if(loaderLinked||method.Name!="get_Instance"||type.Name!="XRGeneralSettings")return;
            loaderLinked=true;
            var loader=Type.GetType("PolySpecs.Management.PolySpecsLoader, PolySpecs.XR.Management",true);
            IncludeImplementation(loader,loader.BaseType,loader.BaseType.BaseType,
                type,type.Assembly.GetType("UnityEngine.XR.Management.XRManagerSettings",true));
            IncludeProviderStartup(loader);
            IncludeProviderStartup(type);
        }

        static bool ARNamespace(Type t)=>t.Namespace=="UnityEngine.XR.ARFoundation"||t.Namespace=="UnityEngine.XR.ARSubsystems";
        static bool ARPackage(Type t)=>ARNamespace(t)&&ModuleName(t.Assembly)=="Unity.XR.ARFoundation";

        // AR Foundation contains native-facing managers alongside ordinary
        // C# behaviours, algorithms and extension methods. Loading one helper
        // must never convert a subsystem provider into game code.
        bool ARManaged(Type t)
        {
            if(t.Namespace=="Unity.XR.CoreUtils.Collections"&&t.Name.StartsWith("ReadOnlyStructSpan",StringComparison.Ordinal)||
                t.DeclaringType?.Namespace=="Unity.XR.CoreUtils.Collections"&&t.DeclaringType.Name.StartsWith("ReadOnlyStructSpan",StringComparison.Ordinal))
                return true;
            if(t.Namespace=="UnityEngine.XR.ARSubsystems"&&t.Name is "XRReferenceImage" or "XRReferenceImageBuilder" or "XRTrackedImageBuilder" or "XRPointCloudData")return true;
            if(ARPackage(t)&&t.Namespace=="UnityEngine.XR.ARFoundation"&&t.Name is
                ("ARPointCloudUpdatedEventArgs" or "ARMeshManager" or "MeshQueue" or "MeshInfoComparer" or "XRMeshSubsystemWrapper" or "IXRMeshSubsystem" or
                 "ARMeshInfosChangedEventArgs" or "ARMeshesChangedEventArgs" or "MeshUpdateInfo"))return true;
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
            if(type==typeof(WebCamTexture)||type==typeof(WebCamDevice)){
                UsesWebCam=UsesAR=UsesARCamera=UsesGuid=UsesInt64=UsesCollections=UsesBuffers=UsesValueContracts=UsesValues=true;
                return true;
            }
            if(type.Namespace=="UnityEngine.XR"&&ModuleName(type.Assembly)=="UnityEngine.XRModule"&&
                type.Name is ("XRMeshSubsystem" or "XRMeshSubsystemDescriptor")){
                UsesAR=UsesARMeshes=UsesMeshCooking=UsesGuid=UsesInt64=UsesCollections=UsesBuffers=UsesValueContracts=UsesMeshes=true;
                return true;
            }
            if(type.Namespace=="Unity.XR.CoreUtils.Collections"&&type.Name.StartsWith("ReadOnlyList",StringComparison.Ordinal)){
                UsesAR=UsesGuid=UsesInt64=UsesCollections=UsesBuffers=UsesValueContracts=true;
                return false;
            }
            if(ARNamespace(type)&&!type.IsEnum&&
                (type.Name is "ARCameraManager" or "ARCameraFrameEventArgs" or "ARLightEstimationData" or
                    "XRCameraSubsystem" or "XRCameraSubsystemDescriptor" or "XRCameraConfiguration" or "XRCameraFrame" or
                    "XRCameraParams" or "XRCameraIntrinsics" or "XRShaderKeywords" or "XRCpuImage"||
                    type.DeclaringType?.Name=="XRCpuImage"&&type.Name is ("Plane" or "ConversionParams" or "AsyncConversion"))){
                UsesAR=UsesARCamera=UsesGuid=UsesInt64=UsesCollections=UsesBuffers=UsesValueContracts=UsesValues=true;
                UsesAwaitables=UsesScheduling=true;
                return true;
            }
            if(ARNamespace(type)&&!type.IsEnum&&type.Name is
                "XRImageTrackingSubsystem" or "XRImageTrackingSubsystemDescriptor" or "XRReferenceImageLibrary" or
                "IReferenceImageLibrary" or "RuntimeReferenceImageLibrary" or "MutableRuntimeReferenceImageLibrary" or
                "XRTrackedImage" or "XRReferenceImage" or "XRReferenceImageBuilder" or "XRTrackedImageBuilder" or
                "ARTrackedImageManager" or "ARTrackedImage" or "ARTrackedImagesChangedEventArgs" or "AddReferenceImageJobState"){
                UsesAR=UsesARImages=UsesGuid=UsesInt64=UsesCollections=UsesBuffers=UsesValueContracts=true;
                UsesARRecords=UsesAwaitables=UsesScheduling=true;
                if(type.Name is "AddReferenceImageJobState" or "MutableRuntimeReferenceImageLibrary")UsesJobs=true;
            }
            if(!ARNamespace(type)||type.IsEnum||scripts.Contains(type.Assembly)||ARManaged(type))return false;
            UsesAR=UsesGuid=UsesInt64=UsesCollections=UsesBuffers=UsesValueContracts=true;
            if(type.Name is "XRPointCloud" or "BoundedPlane" or "XRAnchor" or "XRRaycast" or "XRLoadAnchorResult" or
                "XRSaveAnchorResult" or "TrackingSubsystem`4" or "TrackableChanges`1")
                UsesARRecords=true;
            switch(type.Name){
                case "XRSubsystem`3":case "XRSessionSubsystem":case "XRSessionSubsystemDescriptor":
                    UsesAwaitables=UsesScheduling=true;
                    break;
                case "XRPointCloudSubsystem":case "XRPointCloudSubsystemDescriptor":
                case "ARPointCloud":case "ARPointCloudManager":
                    UsesARPoints=UsesARRecords=true;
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
