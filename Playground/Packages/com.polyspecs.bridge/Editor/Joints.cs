using System;
using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        bool dynamic2D, joints2D;
        readonly System.Collections.Generic.Dictionary<PhysicsMaterial2D,int> contactMaterials=new System.Collections.Generic.Dictionary<PhysicsMaterial2D,int>();

        JObject ContactMaterial(PhysicsMaterial2D material)
        {
            if(!contactMaterials.TryGetValue(material,out int id))
            {
                id=contactMaterials.Count;
                contactMaterials.Add(material,id);
                if(data["materials2D"]==null)data["materials2D"]=new JArray();
                ((JArray)data["materials2D"]).Add(new JObject{
                    {"name",material.name},{"friction",material.friction},{"bounciness",material.bounciness},
                    {"frictionCombine",(int)material.frictionCombine},{"bounceCombine",(int)material.bounceCombine}
                });
            }
            return new JObject{{"$physicsMaterial2D",id}};
        }

        readonly List<(Component component,JObject record)> solverOrder2D=new List<(Component,JObject)>();

        // In a saved scene the first body visited in a connected assembly
        // need not be the first child in the Hierarchy. Preserve relative
        // file order, never an instance ID, GUID or a machine-local value.
        void CaptureSolverOrder2D()
        {
            var saved=solverOrder2D.Where(e=>!string.IsNullOrEmpty(e.component.gameObject.scene.path)).ToArray();
            if(saved.Length<2)return;
            var ids=new GlobalObjectId[saved.Length];
            GlobalObjectId.GetGlobalObjectIdsSlow(saved.Select(e=>e.component).ToArray(),ids);
            int rank=0;
            foreach(int i in Enumerable.Range(0,saved.Length).Where(i=>ids[i].targetObjectId!=0)
                .OrderBy(i=>ids[i].targetPrefabId).ThenBy(i=>ids[i].targetObjectId))
                saved[i].record["solverOrder"]=++rank;
        }

        void SelectSolver2D()
        {
            // Inspect after the script and prefab queues have drained. AddComponent
            // can be the only place a body or constraint enters a scene.
            bool joints=joints2D||scripts.CreatesEnding("Joint2D")||program.Contains("Joint2D\"");
            bool effectors=data["effectors2D"]!=null||scripts.CreatesEnding("Effector2D")||scripts.Creates("ConstantForce2D")||program.Contains("Effector2D\"")||program.Contains("\"ConstantForce2D\"");
            if(effectors)data["effectors2D"]=true;
            bool manual=(program.Contains("\"Physics2D\"")||program.Contains("\"PhysicsScene2D\""))&&(program.Contains("imulationMode")||program.Contains("imulationLayers")||program.Contains("\"Simulate\""));
            if(options.physics2D==PhysicsBackend2D.Compact)
            {
                if(joints||manual||effectors)report.Error("PS119","Build","Joint2D, 2D effectors and manual simulation require Adaptive or Box2D under 2D physics.");
                return;
            }
            if(options.physics2D!=PhysicsBackend2D.Box2D&&!joints&&!manual&&!effectors&&!dynamic2D&&!scripts.Creates("Rigidbody2D")&&!program.Contains("\"Rigidbody2D\""))return;
            CaptureSolverOrder2D();
            data["world2D"]=new JObject{
                {"autoSyncTransforms",Physics2D.autoSyncTransforms},{"simulationMode",(int)Physics2D.simulationMode},
                {"simulationLayers",Physics2D.simulationLayers.value},
                {"velocityIterations",Physics2D.velocityIterations},
                {"positionIterations",Physics2D.positionIterations},
                {"callbacksOnDisable",Physics2D.callbacksOnDisable},
                {"useSubStepping",Physics2D.useSubStepping},
                {"useSubStepContacts",Physics2D.useSubStepContacts},
                {"minSubStepFPS",Physics2D.minSubStepFPS},
                {"maxSubStepCount",Physics2D.maxSubStepCount},
                {"bounceThreshold",Physics2D.bounceThreshold},
                {"maxLinearCorrection",Physics2D.maxLinearCorrection},
                {"maxAngularCorrection",Physics2D.maxAngularCorrection},
                {"baumgarteScale",Physics2D.baumgarteScale},
                {"baumgarteTOIScale",Physics2D.baumgarteTOIScale},
                {"timeToSleep",Physics2D.timeToSleep},
                {"linearSleepTolerance",Physics2D.linearSleepTolerance},
                {"angularSleepTolerance",Physics2D.angularSleepTolerance},
                {"maxTranslation",Physics2D.maxTranslationSpeed},
                {"maxRotation",Physics2D.maxRotationSpeed}
            };
        }

        static JObject JointValue(object value)
        {
            JObject item;
            switch(value)
            {
                case JointMotor item0:
                    item=new JObject{{"targetVelocity",item0.targetVelocity},{"force",item0.force},{"freeSpin",item0.freeSpin}};
                    break;
                case JointLimits item1:
                    item=new JObject{{"min",item1.min},{"max",item1.max},{"bounciness",item1.bounciness},{"bounceMinVelocity",item1.bounceMinVelocity},{"contactDistance",item1.contactDistance}};
                    break;
                case JointSpring item2:
                    item=new JObject{{"spring",item2.spring},{"damper",item2.damper},{"targetPosition",item2.targetPosition}};
                    break;
                case SoftJointLimit item3:
                    item=new JObject{{"limit",item3.limit},{"bounciness",item3.bounciness},{"contactDistance",item3.contactDistance}};
                    break;
                case SoftJointLimitSpring item4:
                    item=new JObject{{"spring",item4.spring},{"damper",item4.damper}};
                    break;
                case JointDrive item5:
                    item=new JObject{{"positionSpring",item5.positionSpring},{"positionDamper",item5.positionDamper},{"maximumForce",item5.maximumForce},{"useAcceleration",item5.useAcceleration}};
                    break;
                case JointMotor2D m:item=new JObject{{"motorSpeed",m.motorSpeed},{"maxMotorTorque",m.maxMotorTorque}};break;
                case JointAngleLimits2D a:item=new JObject{{"min",a.min},{"max",a.max}};break;
                case JointTranslationLimits2D l:item=new JObject{{"min",l.min},{"max",l.max}};break;
                case JointSuspension2D s:item=new JObject{{"angle",s.angle},{"frequency",s.frequency},{"dampingRatio",s.dampingRatio}};break;
                default:return null;
            }
            item["$struct"]=true;item["$type"]=value.GetType().Name;
            return item;
        }

        void Dynamics2D(JObject n,Rigidbody2D body,string path)
        {
            var data2D=(JObject)n["body"];
            solverOrder2D.Add((body,data2D));
            dynamic2D|=body.bodyType==RigidbodyType2D.Dynamic;
            if(body.interpolation!=RigidbodyInterpolation2D.None)data2D["interpolation"]=(int)body.interpolation;
            if(body.sharedMaterial)data2D["material2D"]=ContactMaterial(body.sharedMaterial);
            if(body.useAutoMass)data2D["autoMass"]=true;
            if(body.useFullKinematicContacts)data2D["fullKinematic"]=true;
            if(body.sleepMode!=RigidbodySleepMode2D.StartAwake)data2D["sleepMode"]=(int)body.sleepMode;
            if(body.includeLayers.value!=0)data2D["include"]=body.includeLayers.value;
            if(body.excludeLayers.value!=0)data2D["exclude"]=body.excludeLayers.value;
            if(body.inertia>0)data2D["inertia"]=body.inertia;
            if(body.bodyType==RigidbodyType2D.Dynamic||body.centerOfMass!=Vector2.zero)data2D["com"]=V(body.centerOfMass);
            if(body.linearVelocity!=Vector2.zero)data2D["initialVelocity"]=V(body.linearVelocity);
            if(body.angularVelocity!=0)data2D["initialSpin"]=body.angularVelocity;
            var joints=body.GetComponents<Joint2D>();
            if(joints.Length==0)return;
            joints2D=true;
            var output=new JArray();
            foreach(var j in joints)
            {
                var item=new JObject{
                    {"kind",j.GetType().Name},{"enabled",j.enabled},{"enableCollision",j.enableCollision},
                    {"breakAction",(int)j.breakAction}
                };
                if(float.IsFinite(j.breakForce))item["breakForce"]=j.breakForce;
                if(float.IsFinite(j.breakTorque))item["breakTorque"]=j.breakTorque;
                try{item["connectedBody"]=Reference(j.connectedBody,path);}
                catch(NotSupportedException ex){report.Error("PS120",path,ex.Message);item["enabled"]=false;}
                if(j is AnchoredJoint2D a){
                    item["anchor"]=V(a.anchor);item["connectedAnchor"]=V(a.connectedAnchor);
                    item["autoConfigureConnectedAnchor"]=a.autoConfigureConnectedAnchor;
                }
                switch(j)
                {
                    case DistanceJoint2D d:
                        item["distance"]=d.distance;item["maxDistanceOnly"]=d.maxDistanceOnly;
                        item["autoConfigureDistance"]=d.autoConfigureDistance;break;
                    case SpringJoint2D s:
                        item["distance"]=s.distance;item["frequency"]=s.frequency;item["dampingRatio"]=s.dampingRatio;
                        item["autoConfigureDistance"]=s.autoConfigureDistance;break;
                    case HingeJoint2D h:
                        item["useMotor"]=h.useMotor;item["motor"]=JointValue(h.motor);
                        item["useLimits"]=h.useLimits;item["limits"]=JointValue(h.limits);
                        item["useConnectedAnchor"]=h.useConnectedAnchor;break;
                    case SliderJoint2D slider:
                        item["useMotor"]=slider.useMotor;item["motor"]=JointValue(slider.motor);
                        item["useLimits"]=slider.useLimits;item["limits"]=JointValue(slider.limits);
                        item["angle"]=slider.angle;item["autoConfigureAngle"]=slider.autoConfigureAngle;break;
                    case WheelJoint2D w:
                        item["useMotor"]=w.useMotor;item["motor"]=JointValue(w.motor);
                        item["suspension"]=JointValue(w.suspension);break;
                    case FixedJoint2D f:
                        item["frequency"]=f.frequency;item["dampingRatio"]=f.dampingRatio;break;
                    case FrictionJoint2D friction:
                        item["maxForce"]=friction.maxForce;item["maxTorque"]=friction.maxTorque;break;
                    case TargetJoint2D target:
                        item["anchor"]=V(target.anchor);item["target"]=V(target.target);
                        item["autoConfigureTarget"]=target.autoConfigureTarget;
                        item["maxForce"]=target.maxForce;item["frequency"]=target.frequency;item["dampingRatio"]=target.dampingRatio;break;
                    case RelativeJoint2D r:
                        item["maxForce"]=r.maxForce;item["maxTorque"]=r.maxTorque;item["correctionScale"]=r.correctionScale;
                        item["autoConfigureOffset"]=r.autoConfigureOffset;item["linearOffset"]=V(r.linearOffset);
                        item["angularOffset"]=r.angularOffset;break;
                    default:report.Error("PS120",path,"Unsupported 2D joint "+j.GetType().Name);break;
                }
                solverOrder2D.Add((j,item));
                output.Add(item);
            }
            n["joints2D"]=output;
        }
    }
}
