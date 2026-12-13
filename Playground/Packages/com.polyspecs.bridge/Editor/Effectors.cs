using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        void Effectors(JObject n,GameObject go)
        {
            var list=new JArray();
            foreach(var e in go.GetComponents<Effector2D>()){
                var value=new JObject{
                    {"type",e.GetType().Name},{"enabled",e.enabled},
                    {"useColliderMask",e.useColliderMask},{"colliderMask",e.colliderMask}
                };
                switch(e){
                    case AreaEffector2D a0:
                        value["forceAngle"]=a0.forceAngle;
                        value["useGlobalAngle"]=a0.useGlobalAngle;
                        value["forceMagnitude"]=a0.forceMagnitude;
                        value["forceVariation"]=a0.forceVariation;
                        value["linearDamping"]=a0.linearDamping;
                        value["angularDamping"]=a0.angularDamping;
                        value["forceTarget"]=(int)a0.forceTarget;
                        break;
                    case PointEffector2D p1:
                        value["forceMagnitude"]=p1.forceMagnitude;
                        value["forceVariation"]=p1.forceVariation;
                        value["distanceScale"]=p1.distanceScale;
                        value["linearDamping"]=p1.linearDamping;
                        value["angularDamping"]=p1.angularDamping;
                        value["forceSource"]=(int)p1.forceSource;
                        value["forceTarget"]=(int)p1.forceTarget;
                        value["forceMode"]=(int)p1.forceMode;
                        break;
                    case SurfaceEffector2D s2:
                        value["speed"]=s2.speed;
                        value["speedVariation"]=s2.speedVariation;
                        value["forceScale"]=s2.forceScale;
                        value["useContactForce"]=s2.useContactForce;
                        value["useFriction"]=s2.useFriction;
                        value["useBounce"]=s2.useBounce;
                        break;
                    case BuoyancyEffector2D b3:
                        value["surfaceLevel"]=b3.surfaceLevel;
                        value["density"]=b3.density;
                        value["linearDamping"]=b3.linearDamping;
                        value["angularDamping"]=b3.angularDamping;
                        value["flowAngle"]=b3.flowAngle;
                        value["flowMagnitude"]=b3.flowMagnitude;
                        value["flowVariation"]=b3.flowVariation;
                        break;
                    case PlatformEffector2D p4:
                        value["useOneWay"]=p4.useOneWay;
                        value["useOneWayGrouping"]=p4.useOneWayGrouping;
                        value["useSideFriction"]=p4.useSideFriction;
                        value["useSideBounce"]=p4.useSideBounce;
                        value["surfaceArc"]=p4.surfaceArc;
                        value["sideArc"]=p4.sideArc;
                        value["rotationalOffset"]=p4.rotationalOffset;
                        break;
                    default:continue;
                }
                list.Add(value);
            }
            if(go.TryGetComponent<ConstantForce2D>(out var force))
                list.Add(new JObject{{"type","ConstantForce2D"},{"enabled",force.enabled},
                    {"force",V(force.force)},{"relativeForce",V(force.relativeForce)},{"torque",force.torque}});
            if(list.Count==0)return;
            n["effectors2D"]=list;
            data["effectors2D"]=true;
        }
    }
}
