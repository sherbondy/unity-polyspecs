using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<PhysicsMaterial,int> surfaceMaterials=new Dictionary<PhysicsMaterial,int>();
        bool movable3D;
        JObject ContactMaterial(PhysicsMaterial material)
        {
            if(!surfaceMaterials.TryGetValue(material,out int index))
            {
                index=surfaceMaterials.Count;
                surfaceMaterials.Add(material,index);
                data["materials3D"]??=new JArray();
                ((JArray)data["materials3D"]).Add(new JObject{
                    {"name",material.name},{"staticFriction",material.staticFriction},{"dynamicFriction",material.dynamicFriction},
                    {"bounciness",material.bounciness},{"frictionCombine",(int)material.frictionCombine},{"bounceCombine",(int)material.bounceCombine}
                });
            }
            return new JObject{{"$physicsMaterial",index}};
        }

        void SurfaceSettings(JObject result,Collider shape)
        {
            if(shape.providesContacts)result["provides"]=true;
            if(shape.sharedMaterial)result["material3D"]=ContactMaterial(shape.sharedMaterial);
            if(shape.contactOffset!=Physics.defaultContactOffset)result["offset3D"]=shape.contactOffset;
            if(shape.includeLayers.value!=0)result["include"]=shape.includeLayers.value;
            if(shape.excludeLayers.value!=0)result["exclude"]=shape.excludeLayers.value;
            if(shape.layerOverridePriority!=0)result["priority"]=shape.layerOverridePriority;
        }

        JObject Body3D(Rigidbody b)
        {
            movable3D|=!b.isKinematic;
            var result=new JObject{
                {"mass",b.mass},{"maxAngularVelocity",b.maxAngularVelocity},{"kinematic",b.isKinematic},
                {"detect",b.detectCollisions},{"continuous",b.collisionDetectionMode!=CollisionDetectionMode.Discrete},
                {"gravity",b.useGravity?1:0},{"drag",b.linearDamping},{"angularDrag",b.angularDamping},{"constraints",(int)b.constraints}
            };
            if(b.linearVelocity!=Vector3.zero)result["initialVelocity"]=V(b.linearVelocity);
            if(b.angularVelocity!=Vector3.zero)result["initialAngular"]=V(b.angularVelocity);
            if(b.collisionDetectionMode!=CollisionDetectionMode.Discrete)result["ccd"]=(int)b.collisionDetectionMode;
            if(b.solverIterations!=Physics.defaultSolverIterations)result["iterations"]=b.solverIterations;
            if(b.solverVelocityIterations!=Physics.defaultSolverVelocityIterations)result["velocityIterations"]=b.solverVelocityIterations;
            if(b.sleepThreshold!=Physics.sleepThreshold)result["sleepThreshold"]=b.sleepThreshold;
            if(b.maxDepenetrationVelocity!=Physics.defaultMaxDepenetrationVelocity)result["depenetration"]=b.maxDepenetrationVelocity;
            if(b.maxLinearVelocity<1e7f)result["maxLinearVelocity"]=b.maxLinearVelocity;
            if(b.interpolation!=RigidbodyInterpolation.None)result["interpolation"]=(int)b.interpolation;
            if(b.centerOfMass!=Vector3.zero)result["com"]=V(b.centerOfMass);
            if(!b.automaticCenterOfMass)result["customCom"]=true;
            // The live getter masks locked axes with zero. Preserve the
            // authored moments so a script can unfreeze them at runtime.
            var inertia=b.inertiaTensor;
            if(!b.automaticInertiaTensor&&(b.constraints&RigidbodyConstraints.FreezeRotation)!=0)
            {
                using var source=new UnityEditor.SerializedObject(b);
                var saved=source.FindProperty("m_InertiaTensor");
                if(saved!=null&&saved.propertyType==UnityEditor.SerializedPropertyType.Vector3)
                    inertia=saved.vector3Value;
            }
            if(inertia!=Vector3.zero||!b.automaticInertiaTensor)result["inertia"]=V(inertia);
            if(b.inertiaTensorRotation!=Quaternion.identity)result["inertiaRotation"]=V(b.inertiaTensorRotation);
            if(!b.automaticInertiaTensor)result["customInertia"]=true;
            if(b.includeLayers.value!=0)result["include"]=b.includeLayers.value;
            if(b.excludeLayers.value!=0)result["exclude"]=b.excludeLayers.value;
            return result;
        }

        void SelectSolver3D()
        {
            bool precise=data["sweeps"]!=null||scripts.Creates("Rigidbody")||program.Contains("\"ComputePenetration\"")||program.Contains("\"Rigidbody\"")||
                program.Contains("\"Physics\"")&&(program.Contains("imulationMode")||program.Contains("\"Simulate\""));
            bool joints=joints3D||scripts.CreatesEnding("Joint")||program.Contains("Joint\"")&&
                (program.Contains("\"Joint\"")||program.Contains("\"HingeJoint\"")||program.Contains("\"FixedJoint\"")||
                 program.Contains("\"SpringJoint\"")||program.Contains("\"ConfigurableJoint\"")||program.Contains("\"CharacterJoint\""));
            if(!options.native||options.physics3D==PhysicsBackend3D.Compact)
            {
                if(joints)report.Error("PS316","Build","3D joints require native libraries and Adaptive or PhysX under 3D physics.");
                return;
            }
            if(joints)data["joints3D"]=true;
            if(options.physics3D!=PhysicsBackend3D.PhysX&&!joints&&!movable3D&&!precise)return;
            report.physX=true;
            data["world3D"]=new JObject{
                {"required",joints||options.physics3D==PhysicsBackend3D.PhysX},{"flags",Physics.improvedPatchFriction?16:0},
                {"autoSyncTransforms",Physics.autoSyncTransforms},{"simulationMode",(int)Physics.simulationMode},{"contactOffset",Physics.defaultContactOffset},
                {"sleepThreshold",Physics.sleepThreshold},{"iterations",Physics.defaultSolverIterations},
                {"velocityIterations",Physics.defaultSolverVelocityIterations},{"bounceThreshold",Physics.bounceThreshold},
                {"depenetration",Physics.defaultMaxDepenetrationVelocity},{"maxAngularVelocity",Physics.defaultMaxAngularSpeed}
            };
        }
    }
}
