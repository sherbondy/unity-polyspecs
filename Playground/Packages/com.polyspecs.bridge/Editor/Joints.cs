using System;
using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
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

        readonly List<(Component component,JObject record)> collisionOrder2D=new List<(Component,JObject)>();

        // Index complete records separately from stripped prefab aliases.
        // A component can have an ID in the Editor before the scene is saved.
        internal static Dictionary<(ulong container,ulong source),ulong> SceneComponentIds(
            System.IO.TextReader stream,bool registrations=false,Dictionary<ulong,int> records=null)
        {
            var result=new Dictionary<(ulong,ulong),ulong>();
            static bool Number(string text,int start,out ulong value)
            {
                value=0;
                if(start<=0||start>=text.Length)return false;
                int end=start;
                bool negative=text[end]=='-';
                if(negative)end++;
                int digits=end;
                while(end<text.Length&&text[end]>='0'&&text[end]<='9')end++;
                if(end==digits||end<text.Length&&text[end]!=','&&text[end]!='}'&&text[end]!=' ')return false;
                if(!ulong.TryParse(text.AsSpan(digits,end-digits),System.Globalization.NumberStyles.None,
                    System.Globalization.CultureInfo.InvariantCulture,out value)||value==0)return false;
                if(negative)value=unchecked(0UL-value);
                return true;
            }
            // Current prefabs use stripped records. Older scenes can store
            // the whole component with the original parent and instance IDs.
            // Only top-level fields can establish identity. Reject ambiguous
            // IDs instead of letting the last header replace an earlier one.
            if(stream.Peek()!='%')return result;
            string line;
            ulong local=0,source=0;
            bool legacy=false;
            const string oldPrefab="  m_PrefabInternal: {fileID: ";
            const string oldOrigin="  m_PrefabParentObject: {fileID: ";
            const string prefab="  m_PrefabInstance: {fileID: ";
            const string origin="  m_CorrespondingSourceObject: {fileID: ";
            while((line=stream.ReadLine())!=null){
                if(line.StartsWith("--- ",StringComparison.Ordinal)){
                    source=local=0;
                    if(!line.StartsWith("--- !u!",StringComparison.Ordinal))continue;
                    if(!Number(line,7,out var classId)||classId>int.MaxValue||
                        registrations&&!PlayerOrder.SavedClass((int)classId))continue;
                    legacy=!line.EndsWith(" stripped",StringComparison.Ordinal);
                    if(!Number(line,line.IndexOf('&')+1,out var header))continue;
                    if(records!=null&&legacy)records[header]=records.ContainsKey(header)?0:(int)classId;
                    if(!legacy||registrations)local=header;
                    // Unity can allocate a scene ID as soon as a component is
                    // attached. Index the records actually present on disk so an
                    // unsaved component cannot take a saved component's slot.
                    if(registrations&&legacy&&local!=0){
                        var key=(0UL,local);
                        result[key]=result.ContainsKey(key)?0:local;
                    }
                }else if(local!=0){
                    string parent=legacy?oldOrigin:origin;
                    string instance=legacy?oldPrefab:prefab;
                    if(line.StartsWith(parent,StringComparison.Ordinal))Number(line,parent.Length,out source);
                    else if(line.StartsWith(instance,StringComparison.Ordinal)){
                        if(source!=0&&Number(line,instance.Length,out var container)){
                            var key=(container,source);
                            result[key]=result.ContainsKey(key)?0:local;
                        }
                        local=0;
                    }
                }
            }
            return result;
        }

        // Entity IDs are recyclable and may be allocated in a different
        // order on each load. Use scene-local serialization order instead.
        void CaptureSolverOrder2D(HashSet<Scene> ranked)
        {
            var saved=solverOrder2D.Select(e=>(e.component,e.record,key:"solverOrder"))
                .Concat(collisionOrder2D.Select(e=>(e.component,e.record,key:"proxyOrder")))
                .Where(e=>!string.IsNullOrEmpty(e.component.gameObject.scene.path)&&!ranked.Contains(e.component.gameObject.scene));
            foreach(var group in saved.GroupBy(e=>e.component.gameObject.scene)){
                var rows=group.ToArray();
                if(rows.Length<2)continue;
                var ids=new GlobalObjectId[rows.Length];
                GlobalObjectId.GetGlobalObjectIdsSlow(rows.Select(e=>e.component).ToArray(),ids);
                Dictionary<(ulong,ulong),ulong> local=null;
                if(ids.Any(id=>id.targetPrefabId!=0)){
                    var path=FileUtil.GetPhysicalPath(group.Key.path);
                    if(System.IO.File.Exists(path)){
                        try{
                            using var reader=System.IO.File.OpenText(path);
                            local=SceneComponentIds(reader);
                        }catch(Exception e)when(e is System.IO.IOException||e is UnauthorizedAccessException){
                            report.Warn("PS459",group.Key.path,"Cannot read prefab contact order. Using the scene object IDs.");
                        }
                    }
                }
                (ulong,ulong) Rank(int i){
                    var id=ids[i];
                    var key=(id.targetPrefabId,id.targetObjectId);
                    if(local!=null&&local.TryGetValue(key,out var serial)&&serial!=0)return (0UL,serial);
                    return key;
                }
                foreach(var slots in Enumerable.Range(0,rows.Length).Where(i=>ids[i].targetObjectId!=0).GroupBy(i=>rows[i].key)){
                    int rank=0;
                    foreach(int i in slots.OrderBy(Rank))rows[i].record[slots.Key]=++rank;
                }
            }
        }

        // The serialized player has two relevant orders. Bodies and joints
        // use component path IDs. Shapes on separate body roots enter the
        // broad phase in root Transform order, with children in sibling order.
        // Do not mix a subset of the player ranks with unrelated scene ranks.
        internal static bool RegistrationSequence2D(
            IEnumerable<(Component component,JObject record)> constraints,
            IEnumerable<(Collider2D collider,JObject shape)> shapes,PlayerOrder player,BuildReport report,
            SavedOrder source=null,HashSet<Scene> ranked=null)
        {
            if(player==null&&source==null)return false;
            var all=constraints.Select(e=>(e.component,e.record,key:"solverOrder"))
                .Concat(shapes.Select(e=>(component:(Component)e.collider,record:e.shape,key:"proxyOrder")));
            int next=0;
            foreach(var scene in all.GroupBy(r=>r.component.gameObject.scene)){
                var roots=new Dictionary<Transform,long>();
                var rows=scene.ToArray();
                var ids=player?.Resolve(scene.Key,roots);
                bool prepared=ids!=null;
                if(ids==null&&source!=null)
                    ids=source.Planar(rows.Select(r=>r.component).ToArray(),roots,report);
                if(ids==null)continue;
                int found=rows.Count(r=>ids.ContainsKey(r.component)&&roots.ContainsKey(r.component.transform.root));
                if(found!=rows.Length){
                    report.Warn("PS350",scene.Key.path,"Matched "+found+" of "+rows.Length+
                        " 2D physics components. This scene keeps the Editor's solver and collider order.");
                    continue;
                }
                if(prepared)report.playerRankedPhysics+=found;
                else report.sceneRankedPhysics+=found;
                ranked?.Add(scene.Key);
                foreach(var group in rows.GroupBy(r=>r.key)){
                    int rank=0;
                    foreach(var row in group.OrderBy(r=>ids[r.component])){
                        // Compound contacts and multi-cell polygons use the
                        // player's fixture order. Leave single shapes unranked.
                        if(row.key=="solverOrder"||row.record[row.key]!=null||
                            row.record["pieces"] is JArray cells&&cells.Count>1||
                            row.component is Collider2D c&&c.attachedRigidbody&&c.attachedRigidbody.attachedColliderCount>1)
                            row.record[row.key]=++rank;
                    }
                }
                // Unity registers compound fixtures by the first serialized
                // collider on each GameObject. GetAttachedColliders enumerates
                // that object's component list in Inspector order. This differs
                // from broad-phase order and the order in a live Editor scene.
                var compounds=rows.Where(r=>r.component is Collider2D shape && shape.attachedRigidbody)
                    .GroupBy(r=>((Collider2D)r.component).attachedRigidbody);
                foreach(var body in compounds){
                    if(body.Key.attachedColliderCount<2)continue;
                    var parts=body.Where(r=>r.record["attachment"]!=null).ToArray();
                    if(parts.Length!=body.Key.attachedColliderCount)continue;
                    var members=parts.ToDictionary(r=>r.component,r=>r.record);
                    int rank=0;
                    foreach(var owner in parts.GroupBy(r=>r.component.gameObject)
                        .OrderBy(g=>g.Min(r=>ids[r.component])))
                        foreach(var piece in owner.Key.GetComponents<Collider2D>())
                            if(members.TryGetValue(piece,out var record))record["attachment"]=rank++;
                }
                var attached=rows.Where(r=>r.component is Collider2D c&&c.attachedRigidbody)
                    .GroupBy(r=>r.component.transform.root).OrderBy(g=>roots[g.Key]).ToArray();
                if(attached.Length<2)continue;
                foreach(var group in attached){
                    ++next;
                    foreach(var row in group)row.record["loadOrder"]=next;
                }
            }
            return next!=0;
        }

        void SelectSolver2D()
        {
            // The Lens steps Box2D serially. Preserve the project's requested
            // worker settings and value semantics even without worker threads.
            if(scripts.UsesJobOptions2D){
                var options2D=Physics2D.jobOptions;
                var values=new JObject();
                const System.Reflection.BindingFlags members=System.Reflection.BindingFlags.Instance|
                    System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.NonPublic;
                foreach(var field in typeof(PhysicsJobOptions2D).GetFields(members))
                    values[field.Name]=JToken.FromObject(field.GetValue(options2D));
                data["jobOptions2D"]=values;
            }
            // Inspect after the script and prefab queues have drained. AddComponent
            // can be the only place a body or constraint enters a scene.
            bool joints=joints2D||scripts.CreatesEnding("Joint2D")||program.Contains("Joint2D\"");
            bool effectors=data["effectors2D"]!=null||scripts.CreatesEnding("Effector2D")||scripts.Creates("ConstantForce2D")||program.Contains("Effector2D\"")||program.Contains("\"ConstantForce2D\"");
            if(effectors)data["effectors2D"]=true;
            bool contactSettings=program.Contains("\"Physics2D\"")&&
                (program.Contains("contactThreshold")||program.Contains("reuseCollisionCallbacks"));
            bool manual=(program.Contains("\"Physics2D\"")||program.Contains("\"PhysicsScene2D\""))&&(program.Contains("imulationMode")||program.Contains("imulationLayers")||program.Contains("\"Simulate\""));
            if(options.physics2D==PhysicsBackend2D.Compact)
            {
                if(joints||manual||effectors||contactSettings)report.Error("PS119","Build","Joint2D, 2D effectors, collision settings and manual simulation require Adaptive, Box2D or Accelerated under 2D physics.");
                return;
            }
            bool accelerate=options.physics2D==PhysicsBackend2D.Accelerated;
            if(accelerate&&!options.native){
                report.Error("PS462","Build","Accelerated 2D physics needs native modules. Enable native modules or use Box2D.");
                return;
            }
            if(!accelerate&&options.physics2D!=PhysicsBackend2D.Box2D&&!joints&&!manual&&!effectors&&!contactSettings&&!dynamic2D&&!scripts.BundleUsesClass(50)&&!scripts.Creates("Rigidbody2D")&&!program.Contains("\"Rigidbody2D\""))return;
            data["world2D"]=new JObject{
                {"autoSyncTransforms",LegacySceneSettings.AutoSync2D},{"simulationMode",(int)Physics2D.simulationMode},
                {"simulationLayers",Physics2D.simulationLayers.value},
                {"velocityIterations",Physics2D.velocityIterations},
                {"positionIterations",Physics2D.positionIterations},
                {"callbacksOnDisable",Physics2D.callbacksOnDisable},
                {"reuseCollisionCallbacks",Physics2D.reuseCollisionCallbacks},
                {"contactThreshold",Physics2D.contactThreshold},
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
            if(accelerate)data["world2D"]["nativeStep"]=true;
            SavedOrder source=null;
#if UNITY_6000_7_OR_NEWER
            source=savedOrder;
#endif
            var ranked=new HashSet<Scene>();
            if(RegistrationSequence2D(
                solverOrder2D.Where(e=>!string.IsNullOrEmpty(e.component.gameObject.scene.path)),
                meshSources2D.Where(e=>!string.IsNullOrEmpty(e.collider.gameObject.scene.path)).Select(e=>(e.collider,e.shape)),
                options.preparedAssets?.Order,report,source,ranked))
                data["world2D"]["playerOrder"]=true;
            CaptureSolverOrder2D(ranked);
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
                case WheelFrictionCurve tire:
                    item=new JObject{{"extremumSlip",tire.extremumSlip},{"extremumValue",tire.extremumValue},
                        {"asymptoteSlip",tire.asymptoteSlip},{"asymptoteValue",tire.asymptoteValue},{"stiffness",tire.stiffness}};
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
