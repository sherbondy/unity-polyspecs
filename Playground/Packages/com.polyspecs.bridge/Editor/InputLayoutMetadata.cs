using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Layouts;
using UnityEngine.InputSystem.Utilities;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        static readonly string[] SensorLayouts={
            "Accelerometer",
            "Gyroscope",
            "GravitySensor",
            "AttitudeSensor",
            "LinearAccelerationSensor",
            "LightSensor",
            "MagneticFieldSensor",
            "PressureSensor",
            "ProximitySensor",
            "HumiditySensor",
            "AmbientTemperatureSensor",
            "StepCounter",
            "BiasCorrectedGyroscope",
            "HingeAngle",
            "LocationSensor",
            "CompassSensor",
            "DeviceOrientationSensor",
            "Joystick"
        };

        // Keep descriptors independent from attached hardware. In particular,
        // never ship the machine's product strings, capabilities or serials.
        // Read the package's registration rules, never the runtime's device
        // list. A generated layout can describe a particular HID, so exclude
        // factories and patterns outside the portable descriptions.
        static JArray RegisteredMatchers(JObject layouts)
        {
            const System.Reflection.BindingFlags flags=System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.NonPublic|
                System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.Instance;
            object Field(object value,string key)=>value?.GetType().GetField(key,flags)?.GetValue(value);
            var manager=typeof(InputSystem).GetField("s_Manager",flags)?.GetValue(null);
            var registry=Field(manager,"m_Layouts");
            var rows=new JArray();
            if(Field(registry,"layoutMatchers") is not System.Collections.IEnumerable entries)return rows;
            foreach(var entry in entries){
                string name=Field(entry,"layoutName")?.ToString();
                if(string.IsNullOrEmpty(name)||layouts[name]==null||Field(entry,"deviceMatcher") is not InputDeviceMatcher matcher)continue;
                var patterns=new JArray();
                bool portable=true;
                foreach(var p in matcher.patterns){
                    if(p.Key.IndexOf("serial",StringComparison.OrdinalIgnoreCase)>=0||p.Value==null){
                        portable=false;break;
                    }
                    bool regex=p.Value is System.Text.RegularExpressions.Regex;
                    if(!regex&&p.Value is not string&&!p.Value.GetType().IsPrimitive){
                        portable=false;break;
                    }
                    patterns.Add(new JArray(p.Key,regex?p.Value.ToString():p.Value,regex));
                }
                if(portable&&patterns.Count>0)rows.Add(new JArray(name,patterns));
            }
            return rows;
        }

        static JObject LayoutLibrary(JObject paths,IEnumerable<string> requested,IDictionary<string,Type> managed)
        {
            var names=new HashSet<string>(InputSystem.ListLayouts(),StringComparer.OrdinalIgnoreCase);
            var definitions=new JObject();
            var items=new JArray();
            var indices=new Dictionary<string,int>(StringComparer.Ordinal);
            var all=new SortedSet<string>(requested,StringComparer.Ordinal);
            foreach(var entry in ((JObject)paths["$items"]).Properties())all.Add(entry.Name);
            foreach(var name in new[]{"InputDevice","Sensor","Button","Stick","Axis","Vector2","Vector3","Quaternion","Integer","Pointer"})
                all.Add(name);

            static JArray Value(PrimitiveValue value)=>value.isEmpty?null:new JArray((int)value.type,value.ToString());
            int Index(InputControlLayout.ControlItem item)
            {
                var flags=(item.isModifyingExistingControl?1:0)|(item.isNoisy?2:0)|(item.isSynthetic?4:0)|
                    (item.dontReset?8:0)|(item.isFirstDefinedInThisLayout?16:0);
                var row=new JArray(item.name.ToString(),item.layout.ToString(),item.variants.ToString(),
                    item.displayName,item.shortDisplayName,item.arraySize,item.offset,item.bit,item.sizeInBits,
                    (int)item.format,flags,item.useStateFrom,
                    new JArray(item.usages.Select(x=>x.ToString())),new JArray(item.aliases.Select(x=>x.ToString())),
                    Value(item.defaultState),Value(item.minValue),Value(item.maxValue),
                    new JArray(item.parameters.Select(x=>new JArray(x.name,Value(x.value)))),
                    new JArray(item.processors.Select(p=>new JArray(p.name,
                        new JArray(p.parameters.Select(x=>new JArray(x.name,Value(x.value))))))));
                var stable=row.ToString(Newtonsoft.Json.Formatting.None);
                if(!indices.TryGetValue(stable,out int index)){
                    indices.Add(stable,index=items.Count);
                    items.Add(row);
                }
                return index;
            }
            // A factory may depend on a connected HID, invoke project code,
            // or append other layouts. Filter *before* loading. Only inspect
            // package types and declarations the exporter already needs.
            const System.Reflection.BindingFlags flags=System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.NonPublic|
                System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.Instance;
            object Field(object holder,string key)=>holder?.GetType().GetField(key,flags)?.GetValue(holder);
            var manager=typeof(InputSystem).GetField("s_Manager",flags)?.GetValue(null);
            var registry=Field(manager,"m_Layouts");
            if(Field(registry,"layoutTypes") is IDictionary<InternedString,Type> registered)
                foreach(var pair in registered)
                    if(pair.Value?.Assembly==typeof(InputSystem).Assembly)all.Add(pair.Key.ToString());
            var factories=Field(registry,"layoutBuilders") as System.Collections.IDictionary;
            foreach(var key in all){
                if(!names.Contains(key)||factories?.Contains(new InternedString(key))==true)continue;
                var layout=InputSystem.LoadLayout(key);
                if(layout==null)continue;
                var type=layout.type;
                var value=type==null?null:layout.GetValueType();
                var bits=(layout.isDeviceLayout?1:0)|(layout.isGenericTypeOfDevice?2:0)|(layout.hideInUI?4:0)|
                    (layout.isNoisy?8:0)|(layout.updateBeforeRender?16:0)|(layout.isOverride?32:0);
                definitions[key]=new JArray(layout.name.ToString(),layout.displayName,layout.variants.ToString(),
                    type==null?null:TypeKey(type),value==null?null:TypeKey(value),layout.stateSizeInBytes,
                    (int)layout.stateFormat,bits,layout.canRunInBackground,
                    new JArray(layout.baseLayouts.Select(v=>v.ToString())),new JArray(layout.appliedOverrides.Select(v=>v.ToString())),
                    new JArray(layout.commonUsages.Select(v=>v.ToString())),new JArray(layout.controls.Select(Index)));
            }
            // For an attributed device read the state *fields* only. The
            // getter and inherited C# behavior stay with the player assembly.
            var custom=new JObject();
            foreach(var pair in managed){
                Type device=pair.Value;
                var attr=device.GetCustomAttribute<InputControlLayoutAttribute>(true);
                Type state=attr?.stateType;
                bool packageState=state?.Assembly==typeof(InputDevice).Assembly;
                Type source=state==null||packageState?device:state;
                if(source!=device&&source.GetCustomAttribute<InputControlLayoutAttribute>(true)?.stateType!=null)
                    throw new NotSupportedException("Nested state layout type on "+pair.Key);
                var def=InputControlLayout.FromType(device.Name,source);
                var format=!string.IsNullOrEmpty(attr?.stateFormat)?(int)new FourCC(attr.stateFormat):(int)def.stateFormat;
                bool? Option(string name)=>attr==null?null:
                    (bool?)typeof(InputControlLayoutAttribute).GetField(name+"Internal",flags)?.GetValue(attr);
                int bits=1|(attr?.isGenericTypeOfDevice==true?2:0)|(attr?.hideInUI==true?4:0)|
                    (attr?.isNoisy==true?8:0)|(Option("updateBeforeRender")==true?16:0);
                Type parent=device.BaseType;
                while(parent!=null&&parent!=typeof(InputDevice)&&!names.Contains(parent.Name))parent=parent.BaseType;
                var bases=parent==null||parent==typeof(InputDevice)?new JArray():new JArray(parent.Name);
                custom[pair.Key]=new JArray(device.Name,attr?.displayName??def.displayName,attr?.variants??"",
                    pair.Key,null,def.stateSizeInBytes,format,bits,Option("canRunInBackground"),
                    bases,new JArray(),new JArray(attr?.commonUsages??Array.Empty<string>()),
                    new JArray(def.controls.Select(Index)));
            }
            return new JObject{["custom"]=custom,["items"]=items,["layouts"]=definitions,["matchers"]=RegisteredMatchers(definitions)};
        }
    }

    internal sealed partial class ScriptCompiler
    {
        internal bool UsesLayoutLibrary {get;private set;}
        internal bool UsesSensors {get;private set;}
        internal readonly SortedSet<string> RequestedLayouts=new(StringComparer.OrdinalIgnoreCase);
        // Keep the original C# lifecycle and format getter. Calling the
        // format getter in the exporter could execute project code. The
        // standalone VM evaluates it on a zero state at registration.
        internal readonly SortedDictionary<string,Type> DeviceLayouts=new(StringComparer.Ordinal);
        // Managed device subclasses may extend a package-provided XR
        // controller or headset. Execute its constructor, inherited setup
        // and protected setters on the same device as the user's override.
        // Public tracked values still come from the lookup and state paths.
        readonly HashSet<Type> deviceRoots=new HashSet<Type>();
        void DeviceRoots(Type derived)
        {
            for(var owner=derived.BaseType;owner!=null&&owner!=typeof(InputDevice);owner=owner.BaseType){
                if(ScriptBody(owner)||!deviceRoots.Add(owner))continue;
                if(TypeKey(owner) is not ("InputSystem.TrackedDevice" or "InputSystem.XR.XRHMD" or "InputSystem.XR.XRController" or "InputSystem.Gamepad"))continue;
                // The caller and its parent can live in separately loaded
                // player images. Register lifecycle bodies on both sides of
                // that boundary, keeping the native public lookup intact.
                var host=EditorType(owner);
                IncludeModule(host.Assembly,false);
                foreach(var image in new[]{owner,host,PlayerType(host),PlayerType(host,true)}.Distinct()){
                    var ctor=image.GetConstructor(Instance,null,Type.EmptyTypes,null);
                    if(ctor?.GetMethodBody()==null)throw new NotSupportedException("Missing Input System device initializer "+image);
                    providerBodies.Add((image,".ctor"));
                    providerState.Add(image);
                    foreach(var m in image.GetMethods(Instance|System.Reflection.BindingFlags.DeclaredOnly))
                        if((m.Name=="FinishSetup"||m.Name.StartsWith("set_",StringComparison.Ordinal))&&
                           !m.IsStatic&&!m.IsPublic&&m.GetMethodBody()!=null)
                            providerBodies.Add((image,m.Name));
                }
                if(TypeKey(owner)=="InputSystem.XR.XRController"){
                    var desc=owner.Assembly.GetType("UnityEngine.InputSystem.XR.XRDeviceDescriptor");
                    if(desc!=null)IncludeImplementation(desc);
                }
            }
        }
        void RequireInputRemoting(MethodInfo property)
        {
            // Unity creates InputSystem.remoting only for development players.
            // There is no implicit transport or automatic connection to an Editor.
            if(!DevelopmentPlayer||types["$inputRemote"]!=null)return;
            var remote=PlayerType(property.ReturnType);
            var ctor=remote.GetConstructors(Instance).Single(c=>{
                var p=c.GetParameters();
                return p.Length==2&&p[0].ParameterType.FullName=="UnityEngine.InputSystem.InputManager"&&
                    p[1].ParameterType==typeof(bool);
            });
            UsesInput=UsesSensors=UsesLayoutLibrary=UsesInputValues=UsesInputProcessors=true;
            RequireEventQueue();
            Observe(remote);
            types["$inputRemote"]=Id(ctor);
        }

        internal event Action<Type> DeviceRegistered;
        void DeviceLayoutType(Type type)
        {
            if(type==null||type.IsAbstract||type.ContainsGenericParameters||
                ResolveContract(type,typeof(InputDevice))==null||!ScriptBody(type))return;
            type=PlayerType(type);
            var key=TypeKey(type);
            if(DeviceLayouts.ContainsKey(key))return;
            var ctor=type.GetConstructor(Instance,null,Type.EmptyTypes,null);
            if(ctor==null)throw new NotSupportedException("Input device "+key+" needs a parameterless constructor.");
            DeviceLayouts.Add(key,type);
            DeviceRegistered?.Invoke(EditorType(type));
            DeviceRoots(type);
            UsesInput=UsesSensors=UsesLayoutLibrary=UsesInputValues=UsesInputProcessors=true;
            RequireEventQueue();
            Observe(type);
            var spec=new JObject{["name"]=type.Name,["ctor"]=Id(ctor)};
            types["$deviceClasses"]??=new JObject();
            types["$deviceClasses"][key]=spec;
            foreach(string method in new[]{"FinishSetup","OnAdded","OnRemoved","MakeCurrent","OnConfigurationChanged"}){
                var hook=type.GetMethod(method,Instance,null,Type.EmptyTypes,null);
                if(hook!=null&&hook.IsVirtual&&!hook.IsAbstract&&(ScriptBody(hook.DeclaringType)||providerBodies.Contains((hook.DeclaringType,hook.Name))))
                    spec[method]=Id(hook);
            }
            // InputDevice first offers a command to global observers, then
            // dispatches its protected pointer overload to the concrete device.
            // The input assembly loaded for player IL can be distinct
            // from the Editor's assembly. Match the parameter in that
            // method's own image, just as we do for the receiver contract.
            for(var owner=type;owner!=null&&ScriptBody(owner);owner=owner.BaseType){
                var command=owner.GetMethods(Instance|BindingFlags.DeclaredOnly).FirstOrDefault(candidate=>
                    candidate.Name=="ExecuteCommand"&&candidate.IsVirtual&&!candidate.IsAbstract&&
                    TypeKey(candidate.GetBaseDefinition().DeclaringType)=="InputSystem.InputDevice"&&
                    candidate.GetParameters() is {Length:1} args&&args[0].ParameterType.IsPointer&&
                    TypeKey(args[0].ParameterType.GetElementType())=="InputSystem.LowLevel.InputDeviceCommand");
                if(command==null)continue;
                EnableAddresses();
                spec["ExecuteCommand"]=Id(command);
                break;
            }
            // Use the interface map for explicit implementations as well as
            // inherited or overridden methods. Built-in Pointer and Touchscreen
            // behavior is handled by the device backends, not recompiled here.
            foreach(var definition in new[]{
                typeof(UnityEngine.InputSystem.LowLevel.IInputUpdateCallbackReceiver),
                typeof(UnityEngine.InputSystem.LowLevel.IInputStateCallbackReceiver)}){
                var contract=ResolveContract(type,definition);
                if(contract==null)continue;
                var map=type.GetInterfaceMap(contract);
                for(int i=0;i<map.TargetMethods.Length;i++){
                    var target=map.TargetMethods[i];
                    if(target.IsAbstract||!ScriptBody(target.DeclaringType))continue;
                    spec[map.InterfaceMethods[i].Name]=Id(target);
                }
            }
            var attr=EditorType(type).GetCustomAttribute<InputControlLayoutAttribute>(true);
            var state=PlayerType(attr?.stateType);
            var info=state==null?null:ResolveContract(state,typeof(UnityEngine.InputSystem.LowLevel.IInputStateTypeInfo));
            if(info!=null&&string.IsNullOrEmpty(attr.stateFormat)){
                var get=state.GetInterfaceMap(info).TargetMethods.Single();
                if(Compiles(get.DeclaringType)){
                    Observe(state);
                    spec["format"]=Id(get);
                    spec["state"]=TypeKey(state);
                }else if(EditorType(state).Assembly!=typeof(InputDevice).Assembly)
                    throw new NotSupportedException("No managed input format for "+key+". Use a declared stateFormat or include the state assembly.");
            }
        }

        void LayoutCall(System.Reflection.MethodBase method,string type,string name)
        {
            if(method.IsGenericMethod&&type.StartsWith("InputSystem.",StringComparison.Ordinal)){
                foreach(var arg in method.GetGenericArguments())DeviceLayoutType(arg);
            }
            bool input=type=="InputSystem.InputSystem";
            if(typeof(Sensor).IsAssignableFrom(method.DeclaringType)||type=="InputSystem.Joystick"){
                if(type is "InputSystem.LocationSensor" or "InputSystem.CompassSensor")ReadsLocation=true;
                else if(type!="InputSystem.Joystick")ReadsMotion=true;
                UsesSensors=true;
                RequireEventQueue();
            }
            if(input&&name=="AddDevice"){
                UsesSensors=true;
                if(method.GetParameters().FirstOrDefault()?.ParameterType!=typeof(InputDeviceDescription))return;
            }else if(!(input&&(name.Contains("Layout")&&name is not ("ListLayouts" or "ListLayoutsBasedOn" or "GetNameOfBaseLayout" or "IsFirstLayoutBasedOnSecond"))||
                type.StartsWith("InputSystem.Layouts.",StringComparison.Ordinal)||
                type is "InputSystem.Utilities.NamedValue" or "InputSystem.Utilities.NameAndParameters"||
                type=="InputSystem.InputDevice"&&name is "get_description" or "get_native" or "get_remote" or "get_updateBeforeRender" or "get_canRunInBackground"))return;
            UsesSensors=UsesLayoutLibrary=UsesInputValues=UsesInputProcessors=true;
            RequireEventQueue();
            if(method.IsGenericMethod){
                foreach(Type parameter in method.GetGenericArguments()){
                    if(!typeof(InputControl).IsAssignableFrom(parameter))continue;
                    string key=parameter.Name;
                    RequestedLayouts.Add(key.EndsWith("Control",StringComparison.Ordinal)?key[..^7]:key);
                }
            }
        }
    }
}
