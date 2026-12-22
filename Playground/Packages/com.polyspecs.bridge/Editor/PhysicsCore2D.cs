using System;
using System.Collections.Generic;
using System.Reflection;
using System.Linq;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal readonly SortedDictionary<string,Type> Core2DRecords=new SortedDictionary<string,Type>(StringComparer.Ordinal);
        internal readonly JObject Core2DHooks=new JObject();
        // The native simulator calls back into managed event handlers. Link
        // Unity's own dispatchers, including their checks for destroyed objects,
        // only when a listener or target is reachable from this game.
        // PhysicsMath's deterministic trigonometry can differ from libm by
        // several ulps. At a point contact even the sign of cos(pi/2)
        // matters. Constant-fold single precision rotation inputs in the
        // exporting Unity editor. A dynamic angle never snaps to a key.
        internal readonly SortedSet<float> RotationLiterals=new SortedSet<float>();
        void RecordRotations(List<Instruction> il)
        {
            if(!il.Any(i=>i.height>=0&&i.operand is MethodBase target&&
                target.DeclaringType?.Namespace=="Unity.U2D.Physics"&&
                (target.DeclaringType.Name=="PhysicsRotate"||target.DeclaringType.Name=="PhysicsMath")))return;
            foreach(var i in il){
                if(i.height<0||!i.code.StartsWith("ldc.",StringComparison.Ordinal))continue;
                float a;
                if(i.operand is float f)a=f;
                else if(i.operand is double d)a=(float)d;
                else if(i.operand is int n)a=n;
                else if(i.operand is sbyte b)a=b;
                else if(i.code=="ldc.i4.m1")a=-1;
                else if(i.operand==null&&i.code.StartsWith("ldc.i4.",StringComparison.Ordinal))a=i.code[i.code.Length-1]-'0';
                else continue;
                if(Math.Abs(a)<=360f)RotationLiterals.Add(a);
            }
        }
        void Core2DCallbacks(Type type,string name)
        {
            void Link(string owner,string entry,int arity=-1)
            {
                if(Core2DHooks[entry]!=null)return;
                var t=type.Assembly.GetType("Unity.U2D.Physics."+owner,true);
                var method=t.GetMethods(BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Static)
                    .Single(m=>m.Name==entry&&(arity<0||m.GetParameters().Length==arity));
                Core2DHooks[entry]=Id(method);
                UsesCore2D=UsesInt64=true;
            }
            if(type.Name=="PhysicsEvents"&&name is ("add_PreSimulate" or "add_PostSimulate"))
                Link("PhysicsEvents","Invoke"+name.Substring(4));
            if(type.Name=="PhysicsEvents"&&name is ("add_WorldTransformPlaneChange" or "add_WorldDefinitionChange" or "add_WorldDrawResults"))
                Link("PhysicsEvents","Invoke"+name.Substring(4)+"Event");
            if(type.Name!="Scripting2D")return;
            if(IncludeGizmos)UsesHost=UsesDrawing=UsesValues=true;
            if(name=="PhysicsCore2D_RegisterTransformWatcher"){
                UsesFiles=UsesResourceIndex=true;
                Link("PhysicsTransformWatcher","TransformChangedCallback");
                Link("PhysicsTransformWatcher","TransformParentHierarchyChangedCallback");
            }
            if(name=="PhysicsGlobal_GetObject")UsesFiles=UsesResourceIndex=true;
            if(name=="PhysicsGlobal_GetPhysicsCoreSettings"&&Core2DHooks["LayerNames"]==null){
                var map=type.Assembly.GetType("Unity.U2D.Physics.PhysicsLayers+LayerNames",true);
                Core2DHooks["LayerNames"]=Id(map.GetMethod("OnAfterDeserialize",BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic));
                UsesCore2D=UsesInt64=true;
            }
            if(name=="PhysicsWorld_SetTransformWriteCallbackTarget"){
                var contract=type.Assembly.GetType("Unity.U2D.Physics.PhysicsCallbacks+ITransformWriteCallback",true);
                RequireCallbacks(contract);
                UsesBuffers=UsesFiles=UsesResourceIndex=true;
                var tween=type.Assembly.GetType("Unity.U2D.Physics.PhysicsBody+TransformWriteTween",true);
                Core2DHooks["TweenSize"]=Unity.Collections.LowLevel.Unsafe.UnsafeUtility.SizeOf(tween);
            }
            if(name=="PhysicsBody_SetTransformObject"){
                var tween=type.Assembly.GetType("Unity.U2D.Physics.PhysicsBody+TransformWriteTween",true);
                foreach(var entry in new[]{"GetInterpolatedPose","GetExtrapolatedPose"}){
                    var method=tween.GetMethod(entry,BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance);
                    Core2DHooks[entry]=Id(method);
                }
                Link("PhysicsMath","ToPosition3D",4);
                Link("PhysicsMath","ToPosition2D",3);
                Link("PhysicsMath","ToRotation2D",3);
                Link("PhysicsMath","ToRotationFast3D",3);
                Link("PhysicsMath","ToRotationSlow3D",4);
            }
            if(name is "PhysicsShape_SetCallbackTarget" or "PhysicsShape_SetCallbackTargetSpan" or "PhysicsChain_SetCallbackTarget"){
                Link("PhysicsEvents","SendContactFilterCallback");
                Link("PhysicsEvents","SendPreContactCallback");
                var manifold=type.Assembly.GetType("Unity.U2D.Physics.PhysicsShape+ContactManifold",true);
                EnableAddresses();
                Core2DHooks["ManifoldLayout"]=JToken.Parse(RawLayout(manifold));
                Link("PhysicsEvents","SendPreContinuousCallback");
                Link("PhysicsEvents","SendContactBeginCallback");
                Link("PhysicsEvents","SendContactEndCallback");
                Link("PhysicsEvents","SendTriggerBeginCallback");
                Link("PhysicsEvents","SendTriggerEndCallback");
            }
            if(name is "PhysicsBody_SetCallbackTarget" or "PhysicsBody_SetCallbackTargetSpan")
                Link("PhysicsEvents","SendBodyUpdateCallback");
            if(name is "PhysicsJoint_SetCallbackTarget" or "PhysicsJoint_SetCallbackTargetSpan")
                Link("PhysicsEvents","SendJointThresholdCallback");
        }
    }

    internal sealed partial class SceneCompiler
    {
        // Use the same engine entry points as the installed managed constructors.
        // A project's defaults and new Definition(false) may be different.
        JObject Core2DConfiguration()
        {
            var api=Type.GetType("Unity.U2D.Physics.Scripting2D, UnityEngine.PhysicsCore2DModule",true);
            const BindingFlags methods=BindingFlags.Static|BindingFlags.Public|BindingFlags.NonPublic;
            JToken Capture(object value,string label)
            {
                if(value==null)throw new NotSupportedException("Missing value for "+label);
                var t=value.GetType();
                if(!t.IsValueType)throw new NotSupportedException("Expected value in "+label);
                // A float's shortest JSON decimal round-trips to Single, but the
                // Lens decoder reads a double. Preserve the exact binary value
                // so equality with a float from a native result survives (e.g.
                // a slider anchor separated by exactly one linear slop).
                if(value is float scalar&&float.IsFinite(scalar))return new JValue((double)scalar);
                if(t.Namespace!="Unity.U2D.Physics"||t.IsEnum)return Value(value,label,0);
                var fields=new JObject{{"$type",TypeKey(t)},{"$struct",true}};
                foreach(var f in t.GetFields(BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic))
                    fields[f.Name]=Capture(f.GetValue(value),label+"."+f.Name);
                return fields;
            }

            var values=new JObject{{"$hooks",scripts.Core2DHooks}};
            // Managed IL can load an omitted field as default(T). Native
            // operations receive the whole struct by value. Preserve the
            // actual zero state there, including nested geometry and vectors.
            // Do not run the public constructors (many use project defaults).
            JToken Blank(Type type){
                if(type.IsPointer||type==typeof(IntPtr)||type==typeof(UIntPtr))return new JValue(0);
                if(!type.IsValueType||Nullable.GetUnderlyingType(type)!=null)return JValue.CreateNull();
                if(type.IsEnum||type.IsPrimitive)return new JValue(0);
                if(type.Namespace!="Unity.U2D.Physics"){
                    if(type==typeof(UnityEngine.Vector2)||type.FullName=="Unity.Mathematics.float2")return new JObject{{"x",0},{"y",0}};
                    if(type==typeof(UnityEngine.Vector3))return new JObject{{"x",0},{"y",0},{"z",0}};
                    if(type==typeof(UnityEngine.Quaternion)||type==typeof(UnityEngine.Vector4))
                        return new JObject{{"x",0},{"y",0},{"z",0},{"w",0}};
                    if(type==typeof(UnityEngine.Color)||type==typeof(UnityEngine.Color32))
                        return new JObject{{"r",0},{"g",0},{"b",0},{"a",0}};
                    if(type==typeof(UnityEngine.Matrix4x4))return Value(new UnityEngine.Matrix4x4(),"Matrix4x4",0);
                    return new JObject{{"$type",TypeKey(type)},{"$struct",true}};
                }
                var zero=new JObject{{"$type",TypeKey(type)},{"$struct",true}};
                foreach(var f in type.GetFields(BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic))
                    zero[f.Name]=Blank(f.FieldType);
                return zero;
            }
            var templates=new JObject();
            foreach(var entry in scripts.Core2DRecords)templates[entry.Key]=Blank(entry.Value);
            values["$zero"]=templates;
            if(scripts.RotationLiterals.Count>0){
                var angle=api.GetMethod("PhysicsMath_ToRadians",methods);
                var cosSin=api.GetMethod("PhysicsMath_CosSin",methods);
                var inputs=new SortedSet<float>();
                // Include quarter turns, integer offsets, and both signs
                // of literal angles. Bound the optimization for generated code.
                foreach(float degrees in new[]{0f,90f,180f,270f,360f}.Concat(scripts.RotationLiterals)){
                    if(inputs.Count>=1024)break;
                    var radians=(float)angle.Invoke(null,new object[]{degrees});
                    inputs.Add(radians);inputs.Add(-radians);
                    if(Math.Abs(degrees)<=(float)(2*Math.PI)){
                        inputs.Add(degrees);inputs.Add(-degrees);
                    }
                }
                var entries=new JArray();
                foreach(float theta in inputs){
                    object[] args={theta,0f,0f};
                    cosSin.Invoke(null,args);
                    entries.Add(theta);entries.Add((float)args[1]);entries.Add((float)args[2]);
                }
                values["$rotations"]=entries;
            }
            var names=new List<string>{
                "PhysicsWorld_GetDefaultDefinition","PhysicsBody_GetDefaultDefinition","PhysicsShape_GetDefaultDefinition",
                "PhysicsShape_GetDefaultSurfaceMaterial","PhysicsChain_GetDefaultDefinition","PhysicsWorld_GetDefaultExplosionDefinition",
                "DistanceJoint_GetDefaultDefinition","RelativeJoint_GetDefaultDefinition","IgnorePhysicsJoint_GetDefaultDefinition",
                "SliderJoint_GetDefaultDefinition","HingeJoint_GetDefaultDefinition","FixedJoint_GetDefaultDefinition",
                "WheelJoint_GetDefaultDefinition","PhysicsGlobal_GetLengthUnitsPerMeter","PhysicsGlobal_GetContactFilterMode",
                "PhysicsGlobal_GetContactFilterGroupMode","PhysicsGlobal_GetTransformChangeMode","PhysicsGlobal_GetSceneLoadMode",
                "PhysicsGlobal_GetUsePhysicsLayers","PhysicsGlobal_GetDisableSimulation","PhysicsGlobal_GetSafetyLocksEnabled",
                "PhysicsWorld_GetLinearSlop","PhysicsWorld_GetAABBMargin","PhysicsWorld_GetBodyMaxRotation","PhysicsWorld_GetBodyTimeToSleep",
                "PhysicsGlobal_GetConcurrentSimulations","PhysicsGlobal_GetAlwaysDrawWorlds","PhysicsGlobal_GetRenderingMode",
                "PhysicsWorld_GetHugeWorldExtent","PhysicsWorld_GetSpeculativeContactDistance"
            };
            foreach(string name in names){
                var m=api.GetMethod(name,methods);
                if(m==null)throw new NotSupportedException("Missing Physics Core 2D method "+name);
                var p=m.GetParameters();
                if(p.Length==0)values[name]=Capture(m.Invoke(null,null),name);
                else if(p.Length==1&&p[0].ParameterType==typeof(bool)){
                    var baseline=Capture(m.Invoke(null,new object[]{false}),name);
                    var project=Capture(m.Invoke(null,new object[]{true}),name);
                    values[name]=JToken.DeepEquals(baseline,project)?new JArray(baseline):new JArray(baseline,project);
                }else throw new NotSupportedException("Physics Core 2D settings "+name);
            }
            if(scripts.Core2DHooks["LayerNames"]!=null){
                var current=api.GetMethod("PhysicsGlobal_GetPhysicsCoreSettings",methods).Invoke(null,null);
                if(current!=null){
                    const BindingFlags instance=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
                    var t=current.GetType();
                    var project=new JObject{{"$type",TypeKey(t)}};
                    foreach(var field in t.GetFields(instance|BindingFlags.DeclaredOnly)){
                        var item=field.GetValue(current);
                        if(field.Name=="m_PhysicsLayerNames"){
                            if(item==null){project[field.Name]=null;continue;}
                            var source=item.GetType();
                            var raw=(string[])source.GetField("m_Names",instance).GetValue(item);
                            project[field.Name]=new JObject{{"$type",TypeKey(source)},{"m_Names",new JArray(raw??new string[64])}};
                        }else project[field.Name]=Capture(item,field.Name);
                    }
                    values["$project"]=project;
                }
            }
            return values;
        }
    }
}
