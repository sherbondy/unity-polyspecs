using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Layouts;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Resolve the installed package's inherited control names, variants,
        // usages and aliases. Never query a paired device or add a device to
        // the active input manager. Keep the metadata out of unrelated Lenses.
        static readonly string[] ControlDevices={
            "Gamepad","Keyboard","Mouse","Pen","Touchscreen","XRHMD","XRHandDevice",
            "XRController","MetaAimHand","HandInteraction","DualShock3GamepadHID",
            "DualShock4GamepadHID","DualSenseGamepadHID","XInputController","SwitchProControllerHID"
        };

        // Layout names are case-insensitive. A root device can displace the
        // child named in GamepadState (e.g. OpenXR DPad and Input System
        // Dpad). Resolve both layers without registering or removing a
        // layout, rebuilding a user's devices, or changing active bindings.
        internal static JObject ControlCatalog(bool includeState=false,bool includeSensors=false,IEnumerable<string> extra=null)
        {
            var current=InputSystem.LoadLayout("Dpad");
            if(current?.type==null||!typeof(InputDevice).IsAssignableFrom(current.type))
                return CollectLayouts(includeState,null,includeSensors,extra);
            return GamepadCatalog(includeState,includeSensors,extra);
        }

        internal static JObject GamepadCatalog(bool includeState,bool includeSensors=false,IEnumerable<string> extra=null)
        {
            var pad=InputControlLayout.FromType("Dpad",typeof(UnityEngine.InputSystem.Controls.DpadControl));
            pad.MergeLayout(InputSystem.LoadLayout("Vector2"));
            return WithChildLayout(pad,()=>CollectLayouts(includeState,pad,includeSensors,extra));
        }

        // InputDevice.Build resolves children through a ref-counted cache.
        // Seed only an unused cache for the duration of this synchronous
        // Editor operation. Refuse to interfere with another device build.
        internal static T WithChildLayout<T>(InputControlLayout child,Func<T> capture)
        {
            const BindingFlags flags=BindingFlags.Static|BindingFlags.NonPublic;
            var type=typeof(InputControlLayout);
            var count=type.GetField("s_CacheInstanceRef",flags);
            var slot=type.GetField("s_CacheInstance",flags);
            var take=type.GetMethod("CacheRef",flags);
            var field=slot?.FieldType.GetField("table",BindingFlags.Public|BindingFlags.Instance);
            if(count==null||slot==null||take==null||field==null||
                field.FieldType!=typeof(Dictionary<UnityEngine.InputSystem.Utilities.InternedString,InputControlLayout>))
                throw new NotSupportedException("This Input System cannot isolate a device and child with the same layout name.");
            if((int)count.GetValue(null)!=0)
                throw new InvalidOperationException("Another Input System layout operation is active. Export after it finishes.");
            var prior=slot.GetValue(null);
            try{
                using(var lease=(IDisposable)take.Invoke(null,null)){
                    var temporary=Activator.CreateInstance(slot.FieldType);
                    var table=new Dictionary<UnityEngine.InputSystem.Utilities.InternedString,InputControlLayout>();
                    table.Add(child.name,child);
                    field.SetValue(temporary,table);
                    slot.SetValue(null,temporary);
                    return capture();
                }
            }finally{
                slot.SetValue(null,prior);
            }
        }

        static JObject CollectLayouts(bool includeState,InputControlLayout pad,bool includeSensors,IEnumerable<string> extra)
        {
            var controlFlags=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
            var linked=typeof(InputControl).GetProperty("usesStateFromOtherControl",controlFlags);
            var button=typeof(InputControl).GetProperty("isButton",controlFlags);
            var keep=typeof(InputControl).GetProperty("dontReset",controlFlags);
            var hasDefaults=typeof(InputDevice).GetProperty("hasControlsWithDefaultState",controlFlags);
            var defaultValue=typeof(InputControl).GetField("m_DefaultState",controlFlags);
            var available=new HashSet<string>(InputSystem.ListLayouts(),StringComparer.OrdinalIgnoreCase);
            var methods=typeof(InputDevice).GetMethods(BindingFlags.Static|BindingFlags.NonPublic|BindingFlags.Public);
            var signature=new[]{typeof(string),typeof(string),typeof(InputDeviceDescription),typeof(bool)};
            var build=methods.SingleOrDefault(m=>m.Name=="Build"&&m.IsGenericMethodDefinition&&
                m.GetGenericArguments().Length==1&&m.GetParameters().Select(p=>p.ParameterType).SequenceEqual(signature));
            if(build==null)throw new NotSupportedException("Cannot construct detached controls in the installed Input System.");
            var create=build.MakeGenericMethod(typeof(InputDevice));
            var layouts=new JObject();
            IEnumerable<string> selected=includeSensors?ControlDevices.Concat(SensorLayouts):ControlDevices;
            if(extra!=null)selected=selected.Union(extra,StringComparer.OrdinalIgnoreCase);
            foreach(string label in selected){
                if(!available.Contains(label))continue;
                var device=(InputDevice)create.Invoke(null,new object[]{label,null,null,false});
                if(device==null||device.added)throw new InvalidOperationException("Expected a detached "+label+" layout.");
                var all=new InputControl[]{device}.Concat(device.allControls).ToArray();
                var index=all.Select((item,i)=>(item,i)).ToDictionary(pair=>pair.item,pair=>pair.i);
                var rows=new JArray();
                foreach(var control in all){
                    var aliases=new JArray(control.aliases.Select(n=>n.ToString()));
                    var usages=new JArray(control.usages.Select(n=>n.ToString()));
                    int flags=(control.noisy?1:0)|(control.synthetic?2:0);
                    if(includeState){
                        if(linked?.GetValue(control) is true)flags|=4;
                        if(keep?.GetValue(control) is true)flags|=16;
                        if(button?.GetValue(control) is true||control is UnityEngine.InputSystem.Controls.ButtonControl)flags|=8;
                    }
                    rows.Add(new JArray(control.parent==null?-1:index[control.parent],
                        control.name,control.layout,control.displayName,control.shortDisplayName,
                        aliases,usages,TypeKey(control.GetType()),control.valueSizeInBytes,flags,
                        control.variants,TypeKey(control.valueType)));
                    if(includeState){
                        var block=control.stateBlock;
                        var row=(JArray)rows.Last;
                    row.Add(new JArray(block.byteOffset,block.bitOffset,block.sizeInBits,block.format.ToString()));
                    // Keep packing information separate from a custom
                    // layout's optional processor description at index 13.
                    if(device is Gamepad&&control is UnityEngine.InputSystem.Controls.AxisControl axis){
                        JArray encoding=null;
                        if(control is UnityEngine.InputSystem.Controls.DiscreteButtonControl hat)
                            encoding=new JArray("hat",hat.minValue,hat.maxValue,hat.nullValue,hat.wrapAtValue);
                        else if(block.format.ToString()=="BYTE"&&axis.normalize)
                        {
                            encoding=new JArray("axis",axis.normalizeMin,axis.normalizeMax,axis.normalizeZero,axis.invert);
                            // FinishSetup computes implicit zero points. InputManager
                            // installs them only for layouts declaring a default.
                            if(hasDefaults?.GetValue(device) is bool initialize &&
                               defaultValue?.GetValue(axis) is UnityEngine.InputSystem.Utilities.PrimitiveValue value)
                                encoding.Add(initialize&&!value.isEmpty?value.ToByte():(byte)0);
                        }
                        if(encoding!=null){row.Add(JValue.CreateNull());row.Add(encoding);}
                    }
                    }
                }
                layouts[label]=rows;
            }
            // Display strings and TryGetControlLayout use declarations, where
            // e.g. a touch array is one item and a stick's child is simply X.
            // Exclude unrelated custom project layouts and device descriptions.
            var types=new SortedSet<string>(StringComparer.Ordinal);
            foreach(var property in layouts.Properties())
                foreach(JArray row in property.Value)
                    types.Add((string)row[2]);
            foreach(string type in types.ToArray()){
                var current=type;
                while(!string.IsNullOrEmpty(current=pad!=null&&string.Equals(current,"Dpad",StringComparison.OrdinalIgnoreCase)?
                    "Vector2":InputSystem.GetNameOfBaseLayout(current))){
                    if(!types.Add(current))break;
                }
            }
            var definitions=new JObject();
            var display=typeof(InputControlLayout).GetField("m_DisplayName",BindingFlags.Instance|BindingFlags.NonPublic);
            foreach(var type in types){
                var layout=pad!=null&&string.Equals(type,"Dpad",StringComparison.OrdinalIgnoreCase)?pad:InputSystem.LoadLayout(type);
                if(layout==null)continue;
                var items=new JArray();
                foreach(var item in layout.controls)
                    items.Add(new JArray(item.name.ToString(),item.layout.ToString(),item.displayName,item.shortDisplayName,
                        item.arraySize,new JArray(item.usages.Select(n=>n.ToString()))));
                string title=display!=null?(string)display.GetValue(layout):layout.displayName;
                definitions[type]=new JArray(title,items);
            }
            layouts["$items"]=definitions;
            return layouts;
        }

        void CollectControlPaths(bool includeState)
        {
            try{
                var paths=ControlCatalog(includeState,scripts.UsesSensors||(bool?)data["gameControllers"]?["motion"]==true,scripts.ReferencedDeviceLayouts().ToArray());
                data["inputPaths"]=paths;
                if(scripts.UsesLayoutLibrary)data["inputLibrary"]=LayoutLibrary(paths,scripts.RequestedLayouts,scripts.DeviceLayouts);
            }catch(Exception ex){
                report.Error("PS481","Input control paths","Cannot read the installed control layouts. "+
                    ex.GetBaseException().Message+" Check the Input System package and registered layout overrides.");
            }
        }
    }

    internal sealed partial class ScriptCompiler
    {
        static readonly string[] BaseDevices={"Keyboard","Mouse","Pen","Touchscreen","Gamepad","Joystick"};
        readonly HashSet<string> deviceLayouts=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        static bool CompatibleLayout(string name)
        {
            if(!BaseDevices.Any(parent=>InputSystem.IsFirstLayoutBasedOnSecond(name,parent)))return false;
            return InputSystem.LoadLayout(name)?.type?.Assembly==typeof(InputSystem).Assembly;
        }
        // AddDevice<T> can reference a registered Input System layout
        // without ever embedding its name as a literal. Resolve the real
        // control type before retaining the device's inherited state block.
        bool RetainInstalledDevice(Type type)
        {
            var device=EditorType(type);
            if(device==null||device.Assembly!=typeof(InputSystem).Assembly||
                !typeof(InputDevice).IsAssignableFrom(device))return false;
            var name=InputSystem.ListLayouts().FirstOrDefault(n=>string.Equals(n,device.Name,StringComparison.OrdinalIgnoreCase));
            if(name==null||!CompatibleLayout(name)||InputSystem.LoadLayout(name)?.type!=device)return false;
            deviceLayouts.Add(name);
            RequireEventQueue();
            return true;
        }

        internal bool RetainDevicePath(string path)
        {
            if(!path.StartsWith("<",StringComparison.Ordinal))return false;
            int end=path.IndexOf('>');
            if(end<2||end==path.Length-1||path[end+1]!='/'&&path[end+1]!='{')return false;
            string key=path.Substring(1,end-1);
            if(deviceLayouts.Contains(key))return true;
            string name=InputSystem.ListLayouts().FirstOrDefault(n=>string.Equals(n,key,StringComparison.OrdinalIgnoreCase));
            if(name==null||!CompatibleLayout(name))return false;
            deviceLayouts.Add(name);
            RequireEventQueue();
            return true;
        }
        internal IEnumerable<string> ReferencedDeviceLayouts()
        {
            if(!UsesInputEvents)yield break;
            // A string overload such as AddDevice("ArcadePad") can refer
            // to a derived layout registered by the installed package.
            // Include only named devices based on supported families.
            var names=new HashSet<string>(literalNames,StringComparer.OrdinalIgnoreCase);
            foreach(string name in InputSystem.ListLayouts().OrderBy(k=>k,StringComparer.Ordinal))
                if(deviceLayouts.Contains(name)||names.Contains(name)&&CompatibleLayout(name))yield return name;
        }
        internal bool UsesInputPaths {get;private set;}
        void ControlPathCall(string type,string name)
        {
            if(type=="InputSystem.InputSystem"&&name is "FindControl" or "FindControls" or "GetDevice" or
                "GetDeviceById" or "AddDeviceUsage" or "RemoveDeviceUsage" or "SetDeviceUsage"||
                type=="InputSystem.InputAction"&&name is ".ctor" or "get_controls"||
                type=="InputSystem.InputControl"&&name is "GetChildControl" or "TryGetChildControl" or
                "get_children" or "get_Item" or "get_aliases" or "get_usages" or "get_synthetic" or "get_noisy" or
                "get_variants" or "get_valueSizeInBytes" or "ToString"||
                type=="InputSystem.InputDevice"&&name is "get_allControls" or "get_added" or "get_all"||
                type=="InputSystem.Utilities.InternedString"||type.StartsWith("InputSystem.InputControlPath",StringComparison.Ordinal)){
                UsesInputPaths=UsesInputLayouts=UsesValueContracts=UsesCollections=true;
                if(name=="FindControls"||name=="TryFindControls")UsesInputUsers=UsesBindingDetails=true;
                if(type=="InputSystem.InputSystem"||type.StartsWith("InputSystem.InputControlPath",StringComparison.Ordinal))
                    UsesHands=UsesTouches=true;
            }
        }
    }
}
