using System;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Keep Cinemachine and URP optional for projects using the built-in
        // renderer. Only read the public component contracts when present.
        static object PropertyOrField(object source,string name)
        {
            if(source==null)return null;
            const BindingFlags flags=BindingFlags.Instance|BindingFlags.Public;
            var type=source.GetType();
            return type.GetField(name,flags)?.GetValue(source)??type.GetProperty(name,flags)?.GetValue(source);
        }
        static T ReadMember<T>(object source,string name,T fallback)
        {
            var value=PropertyOrField(source,name);
            return value is T found?found:fallback;
        }
        bool CaptureCameraRig(Behaviour component,JObject node,string path)
        {
            var type=component.GetType();
            if(type.Namespace!="Unity.Cinemachine"||Standalone&&scripts.Compiles(type))return false;
            if(!Standalone)return true;
            var rig=(JObject)node["cameraRig"];
            if(rig==null)node["cameraRig"]=rig=new JObject();
            var raw=new JObject{{"type",TypeKey(type)},{"enabled",component.enabled}};
            data["cinema"]=true;
            object Field(string key)=>PropertyOrField(component,key);
            Vector3 Vec(string key)=>ReadMember(component,key,Vector3.zero);
            JToken Link(string key)=>Reference(Field(key) as UnityEngine.Object,path+"."+key);
            switch(type.Name){
                case "CinemachineBrain":
                    var blend=Field("DefaultBlend");
                    raw["duration"]=ReadMember(blend,"Time",0f);
                    raw["blend"]=PropertyOrField(blend,"Style")?.ToString()??"Cut";
                    raw["channels"]=Convert.ToInt32(Field("ChannelMask")??-1);
                    rig["brain"]=raw;
                    break;
                case "CinemachineCamera":
                    raw["Follow"]=Link("Follow");
                    raw["LookAt"]=Link("LookAt");
                    raw["priority"]=ReadMember(Field("Priority"),"Value",0);
                    raw["channel"]=Convert.ToInt32(Field("OutputChannel")??1);
                    var lens=Field("Lens");
                    raw["Lens"]=new JObject{{"$struct",true},{"OrthographicSize",ReadMember(lens,"OrthographicSize",5f)},
                        {"NearClipPlane",ReadMember(lens,"NearClipPlane",.3f)},{"FarClipPlane",ReadMember(lens,"FarClipPlane",1000f)},
                        {"FieldOfView",ReadMember(lens,"FieldOfView",60f)},{"Dutch",ReadMember(lens,"Dutch",0f)}};
                    rig["virtual"]=raw;
                    report.Warn("PS158",path,"Cinemachine uses the portable camera solver. Inspect damping, look-ahead, blends, confiner edges and custom extensions.");
                    break;
                case "CinemachinePositionComposer":
                    raw["CameraDistance"]=ReadMember(component,"CameraDistance",10f);
                    raw["DeadZoneDepth"]=ReadMember(component,"DeadZoneDepth",0f);
                    raw["TargetOffset"]=V(Vec("TargetOffset"));
                    raw["Damping"]=V(Vec("Damping"));
                    raw["Composition"]=JObject.Parse(JsonUtility.ToJson(Field("Composition")));
                    rig["composer"]=raw;
                    break;
                case "CinemachineFollow":
                    raw["FollowOffset"]=V(Vec("FollowOffset"));
                    raw["Damping"]=V(ReadMember(Field("TrackerSettings"),"PositionDamping",Vector3.zero));
                    raw["world"]=PropertyOrField(Field("TrackerSettings"),"BindingMode")?.ToString()=="WorldSpace";
                    rig["body"]=raw;
                    break;
                case "CinemachineRotationComposer":
                case "CinemachineHardLookAt":
                    raw["TargetOffset"]=V(Vec("TargetOffset"));
                    rig["aim"]=raw;
                    break;
                case "CinemachineConfiner2D":
                    raw["BoundingShape2D"]=Link("BoundingShape2D");
                    raw["Damping"]=ReadMember(component,"Damping",0f);
                    raw["SlowingDistance"]=ReadMember(component,"SlowingDistance",0f);
                    rig["confiner"]=raw;
                    break;
                default:
                    report.Warn("PS159",path,type.Name+" is outside the portable Cinemachine camera solver.");
                    break;
            }
            return true;
        }
    }
}
