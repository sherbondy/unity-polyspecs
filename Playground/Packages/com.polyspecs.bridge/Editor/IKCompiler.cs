using System;
using System.Collections;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        const string IKNamespace="UnityEngine.U2D.IK";
        bool CaptureIK(Behaviour behaviour,JObject node,string path)
        {
            var type=behaviour.GetType();
            if(type.Namespace!=IKNamespace)return false;
            if(!Standalone)return true;
            // The Lens already culls the resulting visual. Unity's internal
            // culling manager and the Editor's solver gizmos have no logic.
            if(type.Name=="CullingManager")return true;
            object Read(object target,string key)=>target?.GetType().GetProperty(key)?.GetValue(target);
            var data2=new JObject{{"type",TypeKey(type)},{"enabled",behaviour.enabled},{"weight",Convert.ToSingle(Read(behaviour,"weight"))}};
            if(type.Name=="IKManager2D"){
                data["ik"]=true;
                data2["alwaysUpdate"]=Read(behaviour,"alwaysUpdate") is true;
                var solvers=new JArray();
                foreach(Behaviour solver in (IEnumerable)Read(behaviour,"solvers"))
                    if(solver)solvers.Add(Reference(solver,path+".solvers"));
                data2["solvers"]=solvers;
                node["ikManager"]=data2;
                return true;
            }
            if(type.Name!="LimbSolver2D"&&type.Name!="CCDSolver2D"&&type.Name!="FabrikSolver2D"){
                report.Warn("PS151",path,"Unsupported 2D IK component "+type.Name+". Check the authored pose.");
                return true;
            }
            var chain=type.GetMethod("GetChain")?.Invoke(behaviour,new object[]{0});
            var bones=Read(chain,"transforms") as Transform[];
            if(bones==null||bones.Length<2||bones.Length>64||bones.Any(t=>!t||Id(t)==0)||
               type.Name=="LimbSolver2D"&&bones.Length!=3){
                report.Warn("PS151",path,"Missing, excluded or invalid 2D IK chain. Check the source solver and bone references.");
                return true;
            }
            var rest=chain.GetType().GetField("m_DefaultLocalRotations",BindingFlags.NonPublic|BindingFlags.Instance)?.GetValue(chain) as Quaternion[];
            if(rest==null||rest.Length!=bones.Length)rest=bones.Select(t=>t.localRotation).ToArray();
            data["ik"]=true;
            data2["constrainRotation"]=Read(behaviour,"constrainRotation") is true;
            data2["solveFromDefaultPose"]=Read(behaviour,"solveFromDefaultPose") is true;
            data2["bones"]=new JArray(bones.Select(Id));
            data2["target"]=Id(Read(chain,"target") as Transform);
            data2["rest"]=new JArray(rest.Select(q=>V(q)));
            if(type.Name=="LimbSolver2D")data2["flip"]=Read(behaviour,"flip") is true;
            else{
                data2["iterations"]=Convert.ToInt32(Read(behaviour,"iterations"));
                data2["tolerance"]=Convert.ToSingle(Read(behaviour,"tolerance"));
                if(type.Name=="CCDSolver2D")data2["velocity"]=Convert.ToSingle(Read(behaviour,"velocity"));
            }
            if(node["ikSolver"]!=null)throw new NotSupportedException("Use a separate GameObject for each 2D IK solver.");
            node["ikSolver"]=data2;
            return true;
        }
    }
}
