using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEditor;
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
            if(shape.hasModifiableContacts)result["modify"]=true;
            if(shape.sharedMaterial)result["material3D"]=ContactMaterial(shape.sharedMaterial);
            if(shape.contactOffset!=Physics.defaultContactOffset)result["offset3D"]=shape.contactOffset;
            if(shape.includeLayers.value!=0)result["include"]=shape.includeLayers.value;
            if(shape.excludeLayers.value!=0)result["exclude"]=shape.excludeLayers.value;
            if(shape.layerOverridePriority!=0)result["priority"]=shape.layerOverridePriority;
        }

        internal JObject Body3D(Rigidbody b)
        {
            movable3D|=!b.isKinematic;
            var result=new JObject{
                {"mass",b.mass},{"kinematic",b.isKinematic},
                {"detect",b.detectCollisions},{"continuous",b.collisionDetectionMode!=CollisionDetectionMode.Discrete},
                {"gravity",b.useGravity?1:0},{"drag",b.linearDamping},{"angularDrag",b.angularDamping},{"constraints",(int)b.constraints}
            };
            if(b.linearVelocity!=Vector3.zero)result["initialVelocity"]=V(b.linearVelocity);
            if(b.angularVelocity!=Vector3.zero)result["initialAngular"]=V(b.angularVelocity);
            if(b.collisionDetectionMode!=CollisionDetectionMode.Discrete)result["ccd"]=(int)b.collisionDetectionMode;
            // Assets and inactive bodies have no PhysX actor. Unity returns
            // zero for all of its runtime limits until activation. Omitting
            // those overrides lets a new actor use the project defaults.
            bool simulated=b.gameObject.activeInHierarchy&&!EditorUtility.IsPersistent(b)&&b.solverIterations>0;
            if(simulated)
            {
                result["maxAngularVelocity"]=b.maxAngularVelocity;
                if(b.solverIterations!=Physics.defaultSolverIterations)result["iterations"]=b.solverIterations;
                if(b.solverVelocityIterations!=Physics.defaultSolverVelocityIterations)result["velocityIterations"]=b.solverVelocityIterations;
                if(b.sleepThreshold!=Physics.sleepThreshold)result["sleepThreshold"]=b.sleepThreshold;
                if(b.maxDepenetrationVelocity!=Physics.defaultMaxDepenetrationVelocity)result["depenetration"]=b.maxDepenetrationVelocity;
                if(b.maxLinearVelocity<1e7f)result["maxLinearVelocity"]=b.maxLinearVelocity;
            }
            else result["massDirty"]=true;
            if(b.interpolation!=RigidbodyInterpolation.None)result["interpolation"]=(int)b.interpolation;
            if(b.centerOfMass!=Vector3.zero)result["com"]=V(b.centerOfMass);
            if(!b.automaticCenterOfMass)result["customCom"]=true;
            // The live getter masks locked axes with zero. Preserve the
            // authored moments so a script can unfreeze them at runtime.
            var inertia=b.inertiaTensor;
            var massRotation=b.inertiaTensorRotation;
            using(var source=new UnityEditor.SerializedObject(b))
            {
                var saved=source.FindProperty("m_InertiaTensor");
                if(saved!=null&&saved.propertyType==UnityEditor.SerializedPropertyType.Vector3)
                {
                    if(!b.automaticInertiaTensor&&(!simulated||(b.constraints&RigidbodyConstraints.FreezeRotation)!=0))
                        inertia=saved.vector3Value;
                    if(!saved.vector3Value.Equals(b.automaticInertiaTensor?Vector3.one:inertia))
                        result["savedInertia"]=V(saved.vector3Value);
                }
                // These inspector values can differ from the live mass
                // frame until a script turns automatic calculation off.
                var center=source.FindProperty("m_CenterOfMass");
                if(center!=null&&center.propertyType==UnityEditor.SerializedPropertyType.Vector3&&
                   !center.vector3Value.Equals(b.automaticCenterOfMass?Vector3.zero:b.centerOfMass))
                    result["savedCenter"]=V(center.vector3Value);
                if(!simulated&&!b.automaticCenterOfMass&&center?.propertyType==SerializedPropertyType.Vector3)
                    result["com"]=V(center.vector3Value);
                var rotation=source.FindProperty("m_InertiaRotation");
                if(!simulated&&!b.automaticInertiaTensor&&rotation?.propertyType==SerializedPropertyType.Quaternion)
                    massRotation=rotation.quaternionValue;
                if(rotation!=null&&rotation.propertyType==UnityEditor.SerializedPropertyType.Quaternion&&
                   !rotation.quaternionValue.Equals(b.automaticInertiaTensor?Quaternion.identity:b.inertiaTensorRotation))
                    result["savedInertiaRotation"]=V(rotation.quaternionValue);
            }
            if(inertia!=Vector3.zero||!b.automaticInertiaTensor)result["inertia"]=V(inertia);
            if(massRotation!=Quaternion.identity)result["inertiaRotation"]=V(massRotation);
            if(!b.automaticInertiaTensor)result["customInertia"]=true;
            if(b.includeLayers.value!=0)result["include"]=b.includeLayers.value;
            if(b.excludeLayers.value!=0)result["exclude"]=b.excludeLayers.value;
            return result;
        }

        // Unity exposes these through the Physics project settings UI.
        // Read the serialized properties without opening or saving the asset.
        void ConfigureSolver(JObject world)
        {
            int flags=Physics.improvedPatchFriction?16:0;
            world["invokeCollisionCallbacks"]=Physics.invokeCollisionCallbacks;
            world["generateOnTriggerStayEvents"]=Physics.generateOnTriggerStayEvents;
            world["reuseCollisionCallbacks"]=Physics.reuseCollisionCallbacks;
            world["integrationId"]=Physics.GetCurrentIntegrationInfo().id;
            var settings=AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/DynamicsManager.asset");
            if(settings.Length>0&&settings[0]){
                using var so=new SerializedObject(settings[0]);
                bool Enabled(string key)=>so.FindProperty(key)?.boolValue??false;
                int Number(string key)=>so.FindProperty(key)?.intValue??0;
                if(Enabled("m_EnableEnhancedDeterminism"))flags|=1;
                if(Enabled("m_EnableAdaptiveForce"))flags|=2;
                if(Number("m_SolverType")==1)flags|=8;
                flags|=(Number("m_ContactPairsMode")&3)<<5;
                world["friction"]=Mathf.Clamp(Number("m_FrictionType"),0,2);
                int mode=Number("m_BroadphaseType");
                if(mode==0)flags|=128;
                if(mode==1){
                    var region=so.FindProperty("m_WorldBounds")?.boundsValue??new Bounds(Vector3.zero,Vector3.one*500);
                    if(region.size.x<=0||region.size.y<=0||region.size.z<=0)
                        report.Error("PS349","Physics","Multibox pruning requires positive Physics world bounds.");
                    flags|=256;
                    world["region"]=new JArray(V(region.min),V(region.max),Mathf.Clamp(Number("m_WorldSubdivisions"),1,16));
                }
            }
            world["flags"]=flags;
        }

        static JObject ReducedDrive(ArticulationDrive d)=>new JObject{
            {"lowerLimit",d.lowerLimit},{"upperLimit",d.upperLimit},{"stiffness",d.stiffness},{"damping",d.damping},
            {"forceLimit",float.IsPositiveInfinity(d.forceLimit)?float.MaxValue:d.forceLimit},
            {"target",d.target},{"targetVelocity",d.targetVelocity},{"driveType",(int)d.driveType}
        };

        // ArticulationBody is a Behaviour, but the solver owns the entire
        // connected hierarchy. Serialize the joint frames in link space.
        void CaptureLink(JObject node,ArticulationBody b,string path)
        {
            if(b.TryGetComponent<Rigidbody>(out _)||b.TryGetComponent<Rigidbody2D>(out _)||
               b.TryGetComponent<CharacterController>(out _)){
                report.Error("PS375",path,"Keep one physics body on each link.");
                return;
            }
            var root=b;
            for(var t=b.transform.parent;t;t=t.parent)
                if(t.TryGetComponent<ArticulationBody>(out var parent))root=parent;
            if(root==b&&root.GetComponentsInChildren<ArticulationBody>(true).Length>64)
                report.Error("PS375",path,"PhysX supports up to 64 links in one articulation, including its root.");
            data["articulations"]=true;
            movable3D=true;
            var link=new JObject{
                {"enabled",b.enabled},{"jointType",(int)b.jointType},{"matchAnchors",b.matchAnchors},
                {"anchorPosition",V(b.anchorPosition)},{"anchorRotation",V(b.anchorRotation)},
                {"parentAnchorPosition",V(b.parentAnchorPosition)},{"parentAnchorRotation",V(b.parentAnchorRotation)},
                {"linearLockX",(int)b.linearLockX},{"linearLockY",(int)b.linearLockY},{"linearLockZ",(int)b.linearLockZ},
                {"twistLock",(int)b.twistLock},{"swingYLock",(int)b.swingYLock},{"swingZLock",(int)b.swingZLock},
                {"xDrive",ReducedDrive(b.xDrive)},{"yDrive",ReducedDrive(b.yDrive)},{"zDrive",ReducedDrive(b.zDrive)},
                {"immovable",b.immovable},{"mass",b.mass},{"gravity",b.useGravity},{"drag",b.linearDamping},
                {"angularDrag",b.angularDamping},{"jointFriction",b.jointFriction},{"ccd",(int)b.collisionDetectionMode},
                {"include",b.includeLayers.value},{"exclude",b.excludeLayers.value},
                {"customCom",!b.automaticCenterOfMass},{"customInertia",!b.automaticInertiaTensor}
            };
            if(!b.automaticCenterOfMass)link["com"]=V(b.centerOfMass);
            if(!b.automaticInertiaTensor){
                link["inertia"]=V(b.inertiaTensor);
                link["inertiaRotation"]=V(b.inertiaTensorRotation);
            }
            if(b.isActiveAndEnabled&&!EditorUtility.IsPersistent(b)&&b.solverIterations>0){
                link["sleepThreshold"]=b.sleepThreshold;
                link["iterations"]=b.solverIterations;
                link["velocityIterations"]=b.solverVelocityIterations;
                link["maxAngularVelocity"]=b.maxAngularVelocity;
                link["maxLinearVelocity"]=b.maxLinearVelocity;
                link["maxJointVelocity"]=b.maxJointVelocity;
                link["depenetration"]=b.maxDepenetrationVelocity;
            }
            node["articulation"]=link;
        }

        void SelectSolver3D()
        {
            bool articulations=data["articulations"]!=null||scripts.Creates("ArticulationBody")||
                program.Contains("\"ArticulationBody\"");
            if(articulations||program.Contains("ArticulationDrive")||program.Contains("ArticulationJacobian")||
               program.Contains("ArticulationReducedSpace"))data["articulationValues"]=true;
            if(articulations&&program.Contains("GetJointForcesForAcceleration"))
                report.Warn("PS380","ArticulationBody.GetJointForcesForAcceleration",
                    "The Lens computes inverse dynamics. Unity 6000.7.1f1 returned the input acceleration in the comparison rigs. Verify any controller that uses this result.");
            bool wheels=data["wheels"]!=null||scripts.Creates("WheelCollider")||program.Contains("\"WheelCollider\"");
            bool spatialScene=scripts.UsesSpatialScene||program.Contains("\"PhysicsScene\"")||program.Contains("\"PhysicsSceneExtensions\"");
            // A project can move static colliders and read them before
            // and after SyncTransforms without containing any Rigidbody.
            bool reads=program.Contains("\"Physics\"");
            if(reads)data["sync3D"]=LegacySceneSettings.AutoSync3D;
            bool characters=data["characters"]!=null||scripts.UsesCharacters;
            bool precise=characters||spatialScene||scripts.Creates("ConstantForce")||program.Contains("\"ConstantForce\"")||scripts.BundleUsesClass(54)||reads&&program.Contains("SyncTransforms")||data["sweeps"]!=null||scripts.Creates("Rigidbody")||program.Contains("\"ComputePenetration\"")||program.Contains("\"Rigidbody\"")||
                program.Contains("\"Physics\"")&&(program.Contains("imulationMode")||program.Contains("\"Simulate\"")||program.Contains("\"RebuildBroadphaseRegions\"")||program.Contains("\"GetCurrentIntegrationInfo\""));
            bool joints=joints3D||scripts.CreatesEnding("Joint")||program.Contains("Joint\"")&&
                (program.Contains("\"Joint\"")||program.Contains("\"HingeJoint\"")||program.Contains("\"FixedJoint\"")||
                 program.Contains("\"SpringJoint\"")||program.Contains("\"ConfigurableJoint\"")||program.Contains("\"CharacterJoint\""));
            if(!options.native||options.physics3D==PhysicsBackend3D.Compact)
            {
                if(articulations)report.Error("PS375","ArticulationBody","Enable native libraries and select Adaptive or PhysX under 3D physics.");
                if(wheels)report.Error("PS371","WheelCollider","Enable native libraries and select Adaptive or PhysX under 3D physics.");
                if(spatialScene)report.Error("PS349","Physics","PhysicsScene requires native libraries and Adaptive or PhysX under 3D physics.");
                if(joints)report.Error("PS316","Build","3D joints require native libraries and Adaptive or PhysX under 3D physics.");
                return;
            }
            if(articulations)data["articulations"]=true;
            if(wheels)data["wheels"]=true;
            if(joints)data["joints3D"]=true;
            if(options.physics3D!=PhysicsBackend3D.PhysX&&!articulations&&!wheels&&!joints&&!movable3D&&!precise)return;
            report.physX=true;
            data["world3D"]=new JObject{
                {"characterMotion",characters},
                {"required",articulations||spatialScene||joints||wheels||options.physics3D==PhysicsBackend3D.PhysX},
                {"autoSyncTransforms",LegacySceneSettings.AutoSync3D},{"simulationMode",(int)Physics.simulationMode},{"contactOffset",Physics.defaultContactOffset},
                {"sleepThreshold",Physics.sleepThreshold},{"iterations",Physics.defaultSolverIterations},
                {"velocityIterations",Physics.defaultSolverVelocityIterations},{"bounceThreshold",Physics.bounceThreshold},
                {"depenetration",Physics.defaultMaxDepenetrationVelocity},{"maxAngularVelocity",Physics.defaultMaxAngularSpeed}
            };
            ConfigureSolver((JObject)data["world3D"]);
        }
    }
}
