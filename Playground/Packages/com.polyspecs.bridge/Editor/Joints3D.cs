using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        bool joints3D;

        void CaptureJoints(JObject n,Rigidbody body,string path)
        {
            var joints=body.GetComponents<Joint>();
            if(joints.Length==0)return;
            joints3D=true;
            var result=new JArray();
            foreach(var j in joints)
            {
                var item=new JObject{
                    {"kind",j.GetType().Name},{"anchor",V(j.anchor)},{"axis",V(j.axis)},
                    {"connectedAnchor",V(j.connectedAnchor)},{"autoConfigureConnectedAnchor",j.autoConfigureConnectedAnchor},
                    {"enableCollision",j.enableCollision},{"enablePreprocessing",j.enablePreprocessing},
                    {"massScale",j.massScale},{"connectedMassScale",j.connectedMassScale}
                };
#if UNITY_6000_7_OR_NEWER
                if(!j.autoConfigureConnectedOrientation){
                    item["autoConfigureConnectedOrientation"]=false;
                    item["connectedOrientation"]=V(j.connectedOrientation);
                }
#endif
                scenePhysics.Add((j,j.gameObject.scene,item));
                if(float.IsFinite(j.breakForce))item["breakForce"]=j.breakForce;
                if(float.IsFinite(j.breakTorque))item["breakTorque"]=j.breakTorque;
                try{item["connectedBody"]=Reference(j.connectedArticulationBody?(UnityEngine.Object)j.connectedArticulationBody:j.connectedBody,path);}
                catch(NotSupportedException ex){report.Error("PS316",path,ex.Message);}
                switch(j)
                {
                    case HingeJoint h:
                        if(h.enablePreprocessing&&!body.isKinematic&&(body.constraints&RigidbodyConstraints.FreezeRotation)!=0)
                            report.Warn("PS317",path,"A hinge and additional rotation locks can overconstrain a body. Compare the swing in Unity and Simulator. Remove redundant locks or test with Enable Preprocessing off.");
                        item["motor"]=JointValue(h.motor);
                        item["limits"]=JointValue(h.limits);
                        item["spring"]=JointValue(h.spring);
                        item["useMotor"]=h.useMotor;
                        item["useLimits"]=h.useLimits;
                        item["extendedLimits"]=h.extendedLimits;
                        item["useSpring"]=h.useSpring;
                        item["useAcceleration"]=h.useAcceleration;
                        break;
                    case FixedJoint _:break;
                    case SpringJoint s:
                        item["spring"]=s.spring;
                        item["damper"]=s.damper;
                        item["minDistance"]=s.minDistance;
                        item["maxDistance"]=s.maxDistance;
                        item["tolerance"]=s.tolerance;
                        break;
                    case CharacterJoint c:
                        item["swingAxis"]=V(c.swingAxis);
                        item["twistLimitSpring"]=JointValue(c.twistLimitSpring);
                        item["swingLimitSpring"]=JointValue(c.swingLimitSpring);
                        item["lowTwistLimit"]=JointValue(c.lowTwistLimit);
                        item["highTwistLimit"]=JointValue(c.highTwistLimit);
                        item["swing1Limit"]=JointValue(c.swing1Limit);
                        item["swing2Limit"]=JointValue(c.swing2Limit);
                        item["enableProjection"]=c.enableProjection;
                        item["projectionDistance"]=c.projectionDistance;
                        item["projectionAngle"]=c.projectionAngle;
                        break;
                    case ConfigurableJoint c:
                        item["secondaryAxis"]=V(c.secondaryAxis);
                        item["xMotion"]=(int)c.xMotion;
                        item["yMotion"]=(int)c.yMotion;
                        item["zMotion"]=(int)c.zMotion;
                        item["angularXMotion"]=(int)c.angularXMotion;
                        item["angularYMotion"]=(int)c.angularYMotion;
                        item["angularZMotion"]=(int)c.angularZMotion;
                        item["linearLimitSpring"]=JointValue(c.linearLimitSpring);
                        item["angularXLimitSpring"]=JointValue(c.angularXLimitSpring);
                        item["angularYZLimitSpring"]=JointValue(c.angularYZLimitSpring);
                        item["linearLimit"]=JointValue(c.linearLimit);
                        item["lowAngularXLimit"]=JointValue(c.lowAngularXLimit);
                        item["highAngularXLimit"]=JointValue(c.highAngularXLimit);
                        item["angularYLimit"]=JointValue(c.angularYLimit);
                        item["angularZLimit"]=JointValue(c.angularZLimit);
                        item["targetPosition"]=V(c.targetPosition);
                        item["targetVelocity"]=V(c.targetVelocity);
                        item["xDrive"]=JointValue(c.xDrive);
                        item["yDrive"]=JointValue(c.yDrive);
                        item["zDrive"]=JointValue(c.zDrive);
                        item["targetRotation"]=V(c.targetRotation);
                        item["targetAngularVelocity"]=V(c.targetAngularVelocity);
                        item["rotationDriveMode"]=(int)c.rotationDriveMode;
                        item["angularXDrive"]=JointValue(c.angularXDrive);
                        item["angularYZDrive"]=JointValue(c.angularYZDrive);
                        item["slerpDrive"]=JointValue(c.slerpDrive);
                        item["projectionMode"]=(int)c.projectionMode;
                        item["projectionDistance"]=c.projectionDistance;
                        item["projectionAngle"]=c.projectionAngle;
                        item["configuredInWorldSpace"]=c.configuredInWorldSpace;
                        item["swapBodies"]=c.swapBodies;
                        break;
                    default:report.Error("PS316",path,"Unsupported joint type "+j.GetType().Name);break;
                }
                result.Add(item);
            }
            n["joints3D"]=result;
        }
    }
}
