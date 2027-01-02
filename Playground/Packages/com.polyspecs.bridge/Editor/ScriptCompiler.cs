using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Reflection.Emit;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // Reads only method bodies reachable from scene callbacks. No assemblies,
    // dynamic code loader or Unity player are sent to Lens. Retained reflection
    // data contains only names, flags and method table indices.
    internal sealed partial class ScriptCompiler
    {
        static readonly string[] Hooks = {
            "OnBeforeTransformParentChanged","OnTransformParentChanged","OnTransformChildrenChanged",
            "OnRectTransformDimensionsChange","OnChildRectTransformDimensionsChange",
            "Awake","OnEnable","Start","FixedUpdate","Update","LateUpdate","OnAnimatorMove","OnAnimatorIK","OnGUI","OnPreCull","OnPreRender","OnWillRenderObject","OnRenderObject","OnPostRender",
            "OnAudioFilterRead","OnRenderImage","OnBecameVisible","OnBecameInvisible","OnDisable","OnDestroy","OnMouseDown","OnMouseUp",
            "OnControllerColliderHit","OnTriggerEnter","OnTriggerExit","OnTriggerStay","OnCollisionEnter","OnCollisionExit","OnCollisionStay",
            "OnJointBreak","OnJointBreak2D","OnTriggerEnter2D","OnTriggerExit2D","OnTriggerStay2D","OnCollisionEnter2D","OnCollisionExit2D","OnCollisionStay2D",
            "OnParticleSystemStopped","OnParticleCollision","OnParticleTrigger","OnParticleUpdateJobScheduled","OnApplicationPause","OnApplicationFocus","OnApplicationQuit","OnLensTap","OnLensMessage"
        };
        static readonly Dictionary<short,OpCode> Ops=typeof(OpCodes).GetFields(BindingFlags.Public|BindingFlags.Static)
            .Where(f=>f.FieldType==typeof(OpCode)).Select(f=>(OpCode)f.GetValue(null)).ToDictionary(o=>o.Value);
        readonly Dictionary<string,string> bindings=JsonConvert.DeserializeObject<Dictionary<string,string>>(Source("bindings.json"));
        readonly List<MethodBase> methods=new List<MethodBase>();
        readonly Dictionary<MethodBase,int> ids=new Dictionary<MethodBase,int>();
        readonly HashSet<Assembly> scripts=new HashSet<Assembly>();
        readonly BuildReport report;
        internal bool UsesManagedText {get;private set;}
        internal bool UsesRegex {get;private set;}
        void RequireRegex()
        {
            UsesRegex=UsesManagedText=UsesScheduling=UsesInt64=UsesCollections=true;
            // The matcher operates on UTF-16 code units, like System.Char.
            categories=lower=true;
        }
        internal bool UsesDecimal {get;private set;}
        internal bool UsesFontEngine {get;private set;}
        internal bool UsesTextCore {get;private set;}
        void RequireTextCore()
        {
            UsesTextCore=UsesFontEngine=UsesSpans=UsesBuffers=true;
            UsesManagedText=categories=supplementary=true;
        }
        internal bool UsesWeb {get;private set;}
        internal bool UsesSceneRandom {get;private set;}
        internal bool SendsRequests {get;private set;}
        internal bool ReadsStreamingAssets {get;private set;}
        internal bool UsesLocalPaths {get;private set;}
        internal bool WebDecoders {get;private set;}
        internal bool WantsRedirectControl {get;private set;}
        internal bool UsesHttpVersion {get;private set;}
        internal bool ReadsResponseTrailers {get;private set;}
        internal bool WantsWireOptions {get;private set;}
        internal bool UsesDownloadScript {get;private set;}
        internal bool SetsCertificateHandler {get;private set;}
        internal bool UsesContactEvents {get;private set;}
        internal bool UsesContactEdits {get;private set;}
        internal bool UsesCollisionMotion {get;private set;}
        internal static bool ContactRecord(string type)=>type is "ContactPairHeader" or "ContactPair" or "ContactPairPoint"
            or "ModifiableContactPair" or "ModifiableMassProperties";
        void RequireContactEvents(bool edits=false){
            UsesContactEdits|=edits;
            UsesContactEvents=UsesSpatialScene=UsesLocalPhysics=UsesScenes=UsesBuffers=true;
        }
        internal bool UsesImmediatePhysics {get;private set;}
        void RequireGeometry(bool contacts=false){
            UsesImmediatePhysics=true;
            if(contacts)UsesSpatialScene=UsesLocalPhysics=UsesScenes=UsesBuffers=true;
        }
        internal bool UsesPhysicsCommands {get;private set;}
        internal static bool PhysicsCommand(string type)=>type is
            "QueryParameters" or
            "ColliderHit" or
            "ClosestPointCommand" or
            "RaycastCommand" or
            "SpherecastCommand" or
            "CapsulecastCommand" or
            "BoxcastCommand" or
            "OverlapSphereCommand" or
            "OverlapBoxCommand" or
            "OverlapCapsuleCommand";
        void RequireCommands(string type){
            if(type=="ClosestPointCommand")UsesFiles=UsesResourceIndex=true;
            UsesBuffers=UsesJobs=UsesScenes=UsesSpatialScene=UsesLocalPhysics=UsesPhysicsCommands=true;
        }
        internal bool UsesLocalPhysics {get;private set;}
        internal bool UsesSpatialScene {get;private set;}
        internal bool UsesHierarchy {get;private set;}
        internal bool UsesSortedQueries {get;private set;}
        internal bool QueriesHierarchyStorage {get;private set;}
        internal bool QueriesSceneIdentifier {get;private set;}
        internal bool UsesScenes {get;private set;}
        internal bool UsesSpawn {get;private set;}
        internal bool UsesFileBytes {get;private set;}
        internal bool UsesFiles {get;private set;}
        internal bool UsesResourceIndex {get;private set;}
        internal bool LoadsScenes {get;private set;}
        internal bool UsesInt64 {get;private set;}
        internal bool UsesIntegerTime {get;private set;}
        internal bool UsesCore2D {get;private set;}
        Dictionary<string,string> core2DAbi;
        internal bool UsesToolkit {get;private set;}
        internal bool UsesTextFields {get;private set;}
        internal bool UsesPanelSelection {get;private set;}
        internal bool UsesPanelIcons {get;private set;}
        internal bool UsesPanelMetrics {get;private set;}
        internal bool StylesPanelText {get;private set;}
        internal bool UsesColumns {get;private set;}
        internal bool UsesTrees {get;private set;}
        internal bool UsesLists {get;private set;}
        internal bool UsesListDrag {get;private set;}
        internal bool UsesScrollers {get;private set;}
        internal bool UsesVoices {get;private set;}
        internal bool UsesMicrophone {get;private set;}
        internal bool UsesMediaAccess {get;private set;}
        internal bool UsesAudioPlugins {get;private set;}
        internal bool UsesVoiceEffects {get;private set;}
        internal bool PlaysOneShots {get;private set;}
        internal bool AnalyzesAudio {get;private set;}
        internal bool CreatesAudioClips {get;private set;}
        internal bool ReadsAudioData {get;private set;}
        internal bool UsesWebAudio {get;private set;}
        internal bool UsesPanelMotion {get;private set;}
        internal bool UsesPanelTabs {get;private set;}
        internal bool UsesPanelPanes {get;private set;}
        internal bool UsesPanelGroups {get;private set;}
        internal bool UsesPanelMenus {get;private set;}
        internal bool UsesPanelWorld {get;private set;}
        internal bool UsesPanelPointers {get;private set;}
        internal bool UsesPanelNavigation {get;private set;}
        internal bool UsesPanelViews {get;private set;}
        internal bool UsesPanelClips {get;private set;}
        internal bool UsesPanelBackgrounds {get;private set;}
        internal bool UsesPanelFilters {get;private set;}
        internal bool UsesPanelGrid {get;private set;}
        internal bool UsesPanelRanges {get;private set;}
        internal bool UsesPanelMaterials {get;private set;}
        internal bool UsesPanelSurfaces {get;private set;}
        internal bool UsesStyleNames {get;private set;}
        internal bool UsesCloth {get;private set;}
        internal bool UsesPreferences {get;private set;}
        internal bool UsesStyleSheets {get;private set;}
        internal bool ClearsPanelStyles {get;private set;}
        internal bool ReadsStyleSheets {get;private set;}
        internal bool UsesPainter {get;private set;}
        internal bool UsesPanelMeshes {get;private set;}
        internal bool UsesPanelCurves {get;private set;}
        internal bool UsesCollections {get;private set;}
        internal bool UsesColliderMeshes {get;private set;}
        internal bool UsesIMGUI {get;private set;}
        internal bool UsesGUIText {get;private set;}
        internal bool UsesKeyEvents {get;private set;}
        internal bool UsesCopyBuffer {get;private set;}
        internal bool UsesMeshes {get;private set;}
        internal bool UsesMeshBuffers {get;private set;}
        internal bool UsesMeshData {get;private set;}
        internal bool UsesMeshAssembly {get;private set;}
        internal bool UsesMeshCooking {get;private set;}
        internal bool ReadsColliderMeshes {get;private set;}
        internal bool UsesTerrain {get;private set;}
        internal bool ReadsAlphaPages {get;private set;}
        internal bool PaintsTerrain {get;private set;}
        internal bool UsesFoliage {get;private set;}
        internal bool ReadsDetailFootprints {get;private set;}
        internal bool UsesTerrainTargets {get;private set;}
        internal bool UsesAnimatorVisibility {get;private set;}
        internal bool UsesParticleVisibility {get;private set;}
        internal bool UsesCanvasClipping {get;private set;}
        internal bool UsesGraphicMeshes {get;private set;}
        internal bool UsesRaycasters {get;private set;}
        internal bool UsesTypography {get;private set;}
        internal bool UsesGenerator {get;private set;}
        internal bool UsesWorldText {get;private set;}
        internal bool QueriesGlyphs {get;private set;}
        internal bool UsesFontLookup {get;private set;}
        internal bool ChangesLabels {get;private set;}
        internal bool LiteralStyles {get;private set;}
        internal readonly SortedSet<char> LiteralLetters=new SortedSet<char>();
        internal readonly SortedSet<int> LiteralSizes=new SortedSet<int>();
        internal bool UsesProjectActions {get;private set;}
        internal bool UsesBindingDetails {get;private set;}
        internal bool UsesRebinding {get;private set;}
        internal bool UsesInputEvents {get;private set;}
        internal bool UsesInputHistory {get;private set;}
        internal JArray EventStreamSlots {get;private set;}
        internal int? EventObserverSlot {get;private set;}
        internal JArray EventMonitorSlots {get;private set;}

        internal readonly JObject EventPayloads=new JObject();
        internal readonly JObject InputCommands=new JObject();
        void EventPayload(MethodBase method,string type,string member)
        {
            if(method is MethodInfo eventMethod&&eventMethod.ReturnType.IsPointer||
                method.GetParameters().Any(p=>p.ParameterType.IsPointer))UsesAddresses=true;
            if(type=="InputSystem.InputSystem"&&member=="AddDevice"){
                if(method.IsGenericMethod&&!Compiles(method.GetGenericArguments()[0])&&
                    ResolveContract(method.GetGenericArguments()[0],typeof(UnityEngine.InputSystem.Sensor))==null&&
                    TypeKey(method.GetGenericArguments()[0]) is not
                    ("InputSystem.Keyboard" or "InputSystem.Gamepad" or "InputSystem.Mouse" or
                     "InputSystem.Pen" or "InputSystem.Touchscreen" or "InputSystem.Joystick" or
                     "XR.Hands.XRHandDevice" or "XR.Hands.MetaAimHand" or "InputSystem.XR.XRController" or "InputSystem.XR.XRHMD")&&
                    !RetainInstalledDevice(method.GetGenericArguments()[0]))
                    throw new NotSupportedException("No standalone event layout for "+TypeKey(method.GetGenericArguments()[0]));
                return;
            }
            if(type=="InputSystem.LowLevel.StateEvent"||type=="InputSystem.LowLevel.DeltaStateEvent"){
                if(member is "From" or "FromDefaultStateFor"){
                    if(SameClosedType(method.GetParameters()[0].ParameterType,typeof(UnityEngine.InputSystem.LowLevel.InputEventPtr)))
                        throw new NotSupportedException("Use the event value APIs in place of unmanaged input pointers.");
                    UsesBuffers=true;
                }
                if(member=="GetState"&&!method.IsStatic)
                    throw new NotSupportedException("Read state using StateEvent.GetState<T>(eventPtr).");
            }
            if(!method.IsGenericMethod||member is not ("CopyState" or "QueueStateEvent" or "QueueEvent" or "QueueDeltaStateEvent" or
                "Change" or "GetState" or "IsA" or "WriteValueIntoState"))return;
            if(member=="WriteValueIntoState"&&method.GetGenericArguments().Length<2)return;
            var item=method.GetGenericArguments()[member=="WriteValueIntoState"?1:0];
            var key=TypeKey(item);
            if(key is "InputSystem.LowLevel.GamepadState" or "InputSystem.LowLevel.KeyboardState" or
                "InputSystem.LowLevel.MouseState" or "InputSystem.LowLevel.PenState" or "InputSystem.LowLevel.TouchState" or "InputSystem.LowLevel.TextEvent" or
                "InputSystem.LowLevel.IMECompositionEvent" or "InputSystem.LowLevel.DeviceConfigurationEvent" or
                "InputSystem.LowLevel.DeviceRemoveEvent" or "InputSystem.LowLevel.DeviceResetEvent")return;
            if(key is "InputSystem.LowLevel.StateEvent" or "InputSystem.LowLevel.DeltaStateEvent"){
                if(member=="QueueEvent")throw new NotSupportedException("Queue the pointer returned by StateEvent.From or DeltaStateEvent.From.");
                return;
            }
            if(EventPayloads[key]!=null)return;
            var size=ManagedSize(item);
            var spec=new JObject { ["size"]=size };
            // Fields and interface maps live on the payload's actual player
            // image. Referencing an editor contract here can silently drop
            // the FourCC when another package also uses the Input System.
            var contract=ResolveContract(item,typeof(UnityEngine.InputSystem.LowLevel.IInputEventTypeInfo));
            if(contract!=null){
                // Layout is resolved from the installed player's assemblies.
                // Read the declared FourCC in the Lens, never run game code here.
                var info=item.GetInterfaceMap(contract).TargetMethods.Single();
                if(!Compiles(info.DeclaringType))throw new NotSupportedException("No managed event type code for "+key);
                spec["event"]=Id(info);
                var fields=item.GetFields(Instance).OrderBy(Unity.Collections.LowLevel.Unsafe.UnsafeUtility.GetFieldOffset).ToArray();
                if(size<20||size>65535||fields.Length==0||!SameClosedType(fields[0].FieldType,typeof(UnityEngine.InputSystem.LowLevel.InputEvent))||
                    Unity.Collections.LowLevel.Unsafe.UnsafeUtility.GetFieldOffset(fields[0])!=0)
                    throw new NotSupportedException("Input event "+key+" needs its InputEvent header at byte zero.");
                spec["header"]=fields[0].Name;
                var parts=new JArray();
                int end=20;
                foreach(var field in fields.Skip(1)){
                    int offset=Unity.Collections.LowLevel.Unsafe.UnsafeUtility.GetFieldOffset(field);
                    if(offset<end)throw new NotSupportedException("Overlapping input fields in "+key);
                    end=offset+ManagedSize(field.FieldType);
                    parts.Add(new JArray(field.Name,offset-20,JToken.Parse(RawLayout(field.FieldType))));
                }
                spec["fields"]=parts;
            }else{
                var state=ResolveContract(item,typeof(UnityEngine.InputSystem.LowLevel.IInputStateTypeInfo));
                if(state!=null){
                    var info=item.GetInterfaceMap(state).TargetMethods.Single();
                    if(!Compiles(info.DeclaringType))throw new NotSupportedException("No managed input format for "+key);
                    spec["format"]=Id(info);
                }
                // The Input System copies the unmanaged CLR state, including
                // one-byte booleans and two-byte chars. Texture upload and
                // P/Invoke marshalling rules do not describe these bytes.
                spec["shape"]=JToken.Parse(RawLayout(item));
            }
            EventPayloads.Add(key,spec);
        }

        bool EventStream(Type t)=>t!=null&&t.IsConstructedGenericType&&
            t.GetGenericTypeDefinition()==typeof(IObservable<>)&&
            SameClosedType(t,typeof(IObservable<UnityEngine.InputSystem.LowLevel.InputEventPtr>));

        internal void RequireEventQueue()
        {
            UsesInputEvents=UsesKeyIndex=UsesInputPaths=UsesInputLayouts=UsesInt64=UsesValueContracts=UsesCollections=true;
        }

        void InputEventCall(MethodBase method,string type,string member)
        {
            if(type=="InputSystem.InputControl`1"&&member=="ReadValueFromPreviousFrame"){
                UsesInputHistory=true;
                RequireEventQueue();
                return;
            }
            if(type=="InputSystem.InputSystem"&&member is "add_onDeviceCommand" or "remove_onDeviceCommand"||
                type=="InputSystem.InputDevice"&&member=="ExecuteCommand"){
                RequireEventQueue();
                EnableAddresses();
                if(method.IsGenericMethod){
                    // The payload can be a game's own struct. Use the same
                    // raw layout as UnsafeUtility.AddressOf, including padding.
                    var item=method.GetGenericArguments().Single();
                    var key=TypeKey(item);
                    var shape=JToken.Parse(RawLayout(item));
                    if(InputCommands[key]!=null&&!JToken.DeepEquals(InputCommands[key],shape))
                        throw new NotSupportedException("Conflicting device command layouts for "+key);
                    InputCommands[key]=shape;
                }
                return;
            }
            if(!(type=="InputSystem.InputSettings"&&member is "set_updateMode" or "set_backgroundBehavior"||
                type.StartsWith("InputSystem.LowLevel.InputEventTrace",StringComparison.Ordinal)||
                EventStream(method.DeclaringType)||
                type.StartsWith("InputSystem.InputControlExtensions+InputEventControl",StringComparison.Ordinal)||
                type=="InputSystem.InputSystem"&&member is "get_onAnyButtonPress" or "get_disconnectedDevices" or "FlushDisconnectedDevices"||
                type=="InputSystem.InputControlExtensions"&&member is "GetFirstButtonPressOrNull" or "GetAllButtonPresses" or
                    "HasButtonPress" or "EnumerateControls" or "EnumerateChangedControls"||
                type is "InputSystem.LowLevel.InputEvent" or "InputSystem.LowLevel.TextEvent" or
                    "InputSystem.LowLevel.IMECompositionEvent" or "InputSystem.LowLevel.DeviceConfigurationEvent" or
                    "InputSystem.LowLevel.DeviceResetEvent" or "InputSystem.LowLevel.DeviceRemoveEvent" or
                    "InputSystem.LowLevel.InputEventListener" or "InputSystem.LowLevel.KeyboardState" or
                    "InputSystem.LowLevel.GamepadState" or "InputSystem.LowLevel.MouseState" or "InputSystem.LowLevel.PenState" or
                    "InputSystem.LowLevel.InputState" or "InputSystem.Utilities.FourCC" or
                    "InputSystem.LowLevel.StateEvent" or "InputSystem.LowLevel.DeltaStateEvent"||
                type=="InputSystem.LowLevel.TouchState"&&member is "get_Format" or "get_format"||
                type=="InputSystem.LowLevel.InputEventPtr"&&member is not ("get_valid" or "get_id" or "get_time" or "get_deviceId" or "get_handled" or "set_handled")||
                type=="InputSystem.InputSystem"&&member is "AddDevice" or "RemoveDevice" or "EnableDevice" or
                    "DisableDevice" or "ResetDevice" or "TrySyncDevice" or "TryResetDevice" or "IsDeviceEnabled" or "QueueEvent" or "QueueStateEvent" or
                    "QueueDeltaStateEvent" or "QueueTextEvent" or "QueueConfigChangeEvent" or "Update" or
                    "get_onEvent" or "set_onEvent" or "add_onBeforeUpdate" or "remove_onBeforeUpdate" or
                    "add_onAfterUpdate" or "remove_onAfterUpdate"||
                type=="InputSystem.InputControlExtensions"&&(member.EndsWith("Event",StringComparison.Ordinal)||
                    member is "CopyState" or "CheckStateIsAtDefault" or "CheckStateIsAtDefaultIgnoringNoise" or "ReadDefaultValueAsObject" or
                    "ReadValueIntoBuffer" or "QueueValueChange" or "HasValueChangeInState" or "CompareState" or
                    "CompareStateIgnoringNoise" or "WriteValueIntoState")||
                type=="InputSystem.InputControl"&&member=="get_stateBlock"||
                type=="InputSystem.InputControl`1"&&member=="ReadDefaultValue"||
                (type is "InputSystem.InputControl" or "InputSystem.InputControl`1"||
                    type.StartsWith("InputSystem.Controls.",StringComparison.Ordinal))&&
                    method.GetParameters().Any(p=>p.ParameterType.IsPointer)||
                type=="InputSystem.Mouse"&&member=="WarpCursorPosition"||
                type is "InputSystem.Pen" or "InputSystem.Pointer" or "InputSystem.Touchscreen" or "InputSystem.Mouse"&&member=="MakeCurrent"||
                type=="InputSystem.InputDevice"&&member is "get_enabled" or "get_lastUpdateTime" or "get_wasUpdatedThisFrame" or "MakeCurrent"))
                return;

            RequireEventQueue();
            EventPayload(method,type,member);
            if(member=="Subscribe"&&(type=="InputSystem.LowLevel.InputEventListener"||EventStream(method.DeclaringType)))
                EventObserverSlot??=VirtualSlot(typeof(IObserver<UnityEngine.InputSystem.LowLevel.InputEventPtr>).GetMethod("OnNext"));
            if(type=="InputSystem.LowLevel.InputState"&&member is "AddChangeMonitor" or "AddChangeMonitorTimeout"&&EventMonitorSlots==null){
                var monitor=typeof(UnityEngine.InputSystem.LowLevel.IInputStateChangeMonitor);
                EventMonitorSlots=new JArray(VirtualSlot(monitor.GetMethod("NotifyControlStateChanged")),
                    VirtualSlot(monitor.GetMethod("NotifyTimerExpired")));
            }
            if(type!="InputSystem.LowLevel.InputEventTrace"||member is not ("LoadFrom" or "ReadFrom" or "WriteTo"))return;
            if(method.GetParameters()[0].ParameterType==typeof(string)){
                Storage??=new JObject();
                return;
            }
            if(EventStreamSlots!=null)return;
            // Keep the caller's Stream implementation and its current position.
            int Slot(string name,params Type[] p)=>VirtualSlot(typeof(System.IO.Stream).GetMethod(name,p));
            EventStreamSlots=new JArray(Slot("get_Length"),Slot("get_Position"),Slot("set_Position",typeof(long)),
                Slot("Read",typeof(byte[]),typeof(int),typeof(int)),Slot("Write",typeof(byte[]),typeof(int),typeof(int)),
                Slot("Flush"));
        }

        internal bool UsesInputValues {get;private set;}
        internal bool UsesUIInputModule {get;private set;}
        internal bool UsesDefaultUIActions {get;private set;}
        internal bool UsesExpressions {get;private set;}
        internal bool UsesActionParameters {get;private set;}
        internal bool UsesGuid {get;private set;}
        internal bool UsesActionSetup {get;private set;}
        internal bool UsesPlayers {get;private set;}
        internal bool UsesInputUsers {get;private set;}
        internal bool UsesActionJson {get;private set;}
        internal bool UsesKeyIndex {get;private set;}
        internal bool UsesInputLayouts {get;private set;}
        internal bool UsesLightBar {get;private set;}
        internal bool UsesKeyLabels {get;private set;}
        internal bool UsesTextEvents {get;private set;}
        internal bool MeasuresText {get;private set;}
        internal bool MeasuresLayout {get;private set;}
        internal bool ResizesText {get;private set;}
        internal bool RestylesText {get;private set;}
        internal bool LegacyFont {get;private set;}
        internal bool RaycasterEditsBlocking {get;private set;}
        internal bool ReadsFilters {get;private set;}
        internal bool UsesEmitterSources {get;private set;}
        internal bool UsesShapes2D {get;private set;}
        internal bool UsesQueries2D {get;private set;}
        internal bool UsesJobOptions2D {get;private set;}
        internal bool UsesCharacters {get;private set;}
        internal bool UsesValues {get;private set;}
        internal bool UsesSpans {get;private set;}
        internal bool UsesRectArrays {get;private set;}
        internal bool UsesReaders {get;private set;}
        internal bool UsesFilterLists {get;private set;}
        internal bool UsesFeedback {get;private set;}
        internal bool UsesReactive {get;private set;}
        internal bool UsesLocomotion {get;private set;}
        internal bool UsesConstraints {get;private set;}
        internal bool UsesGrid {get;private set;}
        internal bool UsesTiles {get;private set;}
        internal bool UsesFingerShapes {get;private set;}
        internal bool UsesXRDevices {get;private set;}
        internal bool UsesIntegratedInput {get;private set;}
        void RequireIntegratedInput()
        {
            RequireDevices();
            UsesIntegratedInput=UsesCollections=UsesInt64=true;
        }
        internal bool UsesXRHistory {get;private set;}
        internal bool UsesJointMotion {get;private set;}
        static bool TrackedAPI(string type)=>type is
            "XR.InputDevice" or
            "XR.InputDevices" or
            "XR.InputFeatureUsage" or
            "XR.InputFeatureUsage`1" or
            "XR.HapticCapabilities" or
            "XR.InputTracking" or
            "XR.XRNodeState" or
            "XR.Hand" or
            "XR.Eyes" or
            "XR.Bone";
        void RequireDevices(){UsesXRDevices=UsesHands=true;}
        internal bool UsesHands {get;private set;}
        internal bool UsesAimDevice {get;private set;}
        internal bool UsesLines {get;private set;}
        internal bool UsesTrails {get;private set;}
        internal bool BakesRibbons {get;private set;}
        internal bool UsesCurves {get;private set;}
        internal bool UsesAnimator {get;private set;}
        internal bool UsesPropertyBindings {get;private set;}
        internal bool UsesAnimationHistory {get;private set;}
        internal bool UsesMotionTargets {get;private set;}
        internal bool SeeksMotion {get;private set;}
        internal bool UsesHumanMotion {get;private set;}
        internal bool UsesFootPivot {get;private set;}
        internal bool UsesHumanoidIK {get;private set;}
        internal bool SetsLimbTargets {get;private set;}
        internal bool UsesGaze {get;private set;}
        static readonly HashSet<string> IkMethods=new HashSet<string>("GetIKHintPosition GetIKHintPositionWeight GetIKPosition GetIKPositionWeight GetIKRotation GetIKRotationWeight SetBoneLocalRotation SetIKHintPosition SetIKHintPositionWeight SetIKPosition SetIKPositionWeight SetIKRotation SetIKRotationWeight SetLookAtPosition SetLookAtWeight set_bodyPosition set_bodyRotation".Split(' '));
        static readonly HashSet<string> HumanMethods=new HashSet<string>("get_isHuman get_humanScale get_gravityWeight GetBoneTransform get_applyRootMotion set_applyRootMotion get_deltaPosition get_deltaRotation get_velocity get_angularVelocity get_rootPosition get_rootRotation get_bodyPosition get_bodyRotation get_pivotPosition get_pivotWeight get_feetPivotActive set_feetPivotActive ApplyBuiltinRootMotion".Split(' '));
        internal bool UsesCompute {get;private set;}
        internal bool UsesPixels {get;private set;}
        internal bool UsesImageApi {get;private set;}
        internal bool UsesImageNative {get;private set;}
        internal bool UsesTextureAtlas {get;private set;}
        internal bool UsesVideo {get;private set;}
        internal bool UsesVideoUrls {get;private set;}
        internal bool UsesXRDisplay {get;private set;}
        internal bool UsesFog {get;private set;}
        internal bool UsesLightProbes {get;private set;}
        internal bool UsesLightmaps {get;private set;}
        internal bool UsesLightCookies {get;private set;}
        internal bool UsesLightOverrides {get;private set;}
        internal bool UsesAmbient {get;private set;}
        internal bool ReadsSkybox {get;private set;}
        internal bool RefreshEnvironment {get;private set;}
        internal bool ReviewFlares {get;private set;}
        internal bool UsesReflectionOptions {get;private set;}
        internal bool UsesHarmonics {get;private set;}
        internal bool UsesCullingGroups {get;private set;}
        internal bool UsesTargets {get;private set;}
        internal bool UsesCommands {get;private set;}
        internal bool UsesImmediateGL {get;private set;}
        internal bool UsesTransfers {get;private set;}
        internal bool UsesSpriteInstances {get;private set;}
        internal bool ReviewCommands {get;private set;}
        internal bool UsesGraphAwake {get;private set;}
        internal bool UsesGraphCounters {get;private set;}
        internal bool UsesVfxStates {get;private set;}
        internal bool UsesGraphicsFences {get;private set;}
        internal bool PipelineHooks {get;private set;}
        internal bool UsesShaderInfo {get;private set;}
        internal bool ShaderPassTags {get;private set;}
        internal bool ShaderAttributes {get;private set;}
        internal bool MaterialLabels {get;private set;}
        internal bool UsesKeywordSpace {get;private set;}
        internal bool ReplacesShader {get;private set;}
        internal readonly SortedSet<string> ReplacementTags=new SortedSet<string>(StringComparer.Ordinal);
        internal bool TargetReadback {get;private set;}
        internal bool UsesScreenCapture {get;private set;}
        internal bool RenderHooks {get;private set;}
        internal bool ViewHistory {get;private set;}
        internal void RequireViewHistory() => UsesValues=UsesTargets=RenderHooks=ViewHistory=true;
        internal bool CameraHints {get;private set;}
        internal bool UsesInput {get;private set;}
        internal bool UsesTouches {get;private set;}
        internal bool UsesSoftInput {get;private set;}
        internal readonly JObject initializers=new JObject();
        internal readonly JObject staticFields=new JObject();
        internal readonly JObject types=new JObject();
        internal readonly JArray symbols=new JArray();
        internal Action<Type,string[],bool,Type> CaptureResource;
        internal ScriptCompiler(BuildReport report,string[] managedPackages=null)
        {
            this.report=report;
            DiscoverPlayerCode(managedPackages);
        }
        // Application.onBeforeRender uses the method's own order, independent
        // of MonoBehaviour execution order. Read the player metadata without
        // constructing game attributes or retaining unrelated reflection data.
        void RenderOrder(MethodInfo callback,int id)
        {
            if(callback==null||callback.ReturnType!=typeof(void)||callback.GetParameters().Length>1)return;
            MethodInfo root=null;
            for(var current=callback;current!=null;){
                foreach(var attribute in CustomAttributeData.GetCustomAttributes(current)){
                    if(attribute.AttributeType.FullName!=typeof(BeforeRenderOrderAttribute).FullName||
                        attribute.ConstructorArguments.Count!=1||!(attribute.ConstructorArguments[0].Value is int order))continue;
                    if(order!=0){
                        if(types["$beforeRender"]==null)types["$beforeRender"]=new JObject();
                        types["$beforeRender"][id.ToString(CultureInfo.InvariantCulture)]=order;
                    }
                    return;
                }
                if(!current.IsVirtual||current.DeclaringType.IsInterface||
                    (current.Attributes&MethodAttributes.NewSlot)!=0)return;
                root??=current.GetBaseDefinition();
                MethodInfo parent=null;
                for(var t=current.DeclaringType.BaseType;t!=null&&parent==null;t=t.BaseType){
                    foreach(var candidate in t.GetMethods(Instance|BindingFlags.DeclaredOnly)){
                        if(candidate.IsVirtual&&candidate.Name==callback.Name&&SameSlot(candidate.GetBaseDefinition(),root)){
                            parent=candidate;
                            break;
                        }
                    }
                }
                current=parent;
            }
        }
        bool programSealed;
        int Id(MethodBase m)
        {
            m=PlayerMethod(m);
            guardedImports.Observe(m,directImportCall,importCaller);
            if(ids.TryGetValue(m,out var index)) return index;
            if(programSealed)throw new InvalidOperationException("Player code discovered after linking: "+m.DeclaringType+"."+m.Name+
                ". Its asset must participate in method discovery.");
            if(methods.Count>=65536) throw new NotSupportedException("More than 65,536 reachable methods. Check for unbounded generic recursion.");
            var owner=ModuleName(m.DeclaringType.Assembly);
            RecordLibrary(m.DeclaringType.Assembly,methods.Count);
            if(report.apiUsageAssemblies!=null){
                if(!report.apiUsageAssemblies.TryGetValue(owner,out var entries))
                    report.apiUsageAssemblies[owner]=entries=new List<int>();
                entries.Add(methods.Count);
            }
            report.managedMethods.TryGetValue(owner,out int count);
            report.managedMethods[owner]=count+1;
            RenderOrder(m as MethodInfo,methods.Count);
            ids.Add(m,methods.Count);
            methods.Add(m);
            symbols.Add(TypeKey(m.DeclaringType)+"."+m.Name);
            return methods.Count-1;
        }
        // A compiler-generated .ctor on a derived serializable class is
        // usually just a call to its base class. That call can initialize
        // private state that Unity does not write into the scene asset.
        // Only elide a direct, otherwise empty engine/object constructor.
        static bool NeedsInitializer(ConstructorInfo ctor)
        {
            if(ctor==null||ctor.DeclaringType.IsValueType)return false;
            var parent=ctor.DeclaringType.BaseType;
            if(parent!=typeof(object)&&parent!=typeof(MonoBehaviour)&&parent!=typeof(ScriptableObject))return true;
            var body=ManagedBody(ctor);
            if(body==null)return true;
            var code=Read(ctor,body).Where(i=>i.code!="nop").ToArray();
            return !(code.Length==3&&code[0].code=="ldarg.0"&&code[1].code=="call"&&
                code[1].operand is ConstructorInfo baseCall&&baseCall.DeclaringType==parent&&
                baseCall.GetParameters().Length==0&&code[2].code=="ret");
        }
        internal bool Serialized(Type t)
        {
            t=PlayerType(t);
            if(PipelineType(t,"VolumeParameter")&&VolumeCandidate(t)){
                RegisterParameter(t);
                return true;
            }
            // A provider can implement only selected player methods. In
            // that case Observe cannot claim the entire type, but fields
            // such as an interaction mask still need their managed
            // deserialization hook to reconstruct the transient state.
            var observed=Observe(t);
            var callback=SerializationCallback(t);
            if(!observed&&callback==null)return false;
            string name=TypeKey(t);
            if(types["$data"]==null)types["$data"]=new JObject();
            if(types["$data"][name]!=null)return true;
            var hooks=new JObject();
            types["$data"][name]=hooks;
            var ctor=t.GetConstructor(Instance,null,Type.EmptyTypes,null);
            if(observed&&NeedsInitializer(ctor))hooks["ctor"]=Id(ctor);
            if(callback!=null)hooks["$after"]=Id(callback);
            return true;
        }
        MethodInfo SerializationCallback(Type t)
        {
            if(t.IsInterface||t.IsAbstract||t.ContainsGenericParameters||
                !typeof(ISerializationCallbackReceiver).IsAssignableFrom(t))return null;
            var map=t.GetInterfaceMap(typeof(ISerializationCallbackReceiver));
            for(int i=0;i<map.InterfaceMethods.Length;i++){
                if(map.InterfaceMethods[i].Name!="OnAfterDeserialize")continue;
                var method=map.TargetMethods[i];
                if(Compiles(method.DeclaringType)||providerBodies.Contains((method.DeclaringType,method.Name)))
                    return method;
            }
            return null;
        }

        // Some object graphs begin at a provider callback, not an ordinary
        // newobj. Keep their constructors and callbacks only if the program
        // reads that provider. Roots join the normal IL work list once.
        readonly Dictionary<string,Dictionary<string,Action>> providerRoots=
            new Dictionary<string,Dictionary<string,Action>>(StringComparer.Ordinal);
        internal void RetainProviderOnUse(Type owner,Action connect,params string[] accessors)
        {
            var key=TypeKey(owner);
            if(!providerRoots.TryGetValue(key,out var table))
                providerRoots[key]=table=new Dictionary<string,Action>(StringComparer.Ordinal);
            void Link(){
                foreach(var name in accessors)table.Remove(name);
                if(table.Count==0)providerRoots.Remove(key);
                connect();
            }
            foreach(var name in accessors)table.Add(name,Link);
        }
        internal int ProviderMethod(MethodBase method)
        {
            if(method==null||!Compiles(method.DeclaringType)&&!providerBodies.Contains((method.DeclaringType,method.Name))||
                method.IsAbstract||method.ContainsGenericParameters)
                throw new NotSupportedException("Expected a concrete managed provider method.");
            return Id(method);
        }
        internal event Action<Type,JObject> ComponentRegistered;
        internal void Register(Type t)
        {
            // An engine asset can carry managed callbacks and values. Root
            // only its own implementation, never its entire native module.
            // Otherwise a single asset would route every native call in the
            // same assembly into the engine's private managed wrappers.
            if(typeof(ScriptableObject).IsAssignableFrom(t)&&
               ModuleName(t.Assembly).StartsWith("UnityEngine.",StringComparison.Ordinal)&&
               ManagedRecord(t))
                IncludeImplementation(t);
            if(!ARPackage(t))IncludeComponentBody(t);
            bool ordinary=!ARPackage(t)&&!Implements(t);
            IncludeModule(t.Assembly,ordinary);
            if(ordinary)scripts.Add(t.Assembly);
            t=PlayerType(t);
            var name=TypeKey(t);
            if(types[name]!=null)return;
            var hooks=new JObject();
            types[name]=hooks;
            if(typeof(MonoBehaviour).IsAssignableFrom(t)&&!t.IsAbstract)
                ComponentRegistered?.Invoke(EditorType(t),hooks);
            Observe(t);
            // Unity runs instance field initializers before restoring authored
            // fields. Private reference state is often first read in Awake.
            if(!t.IsAbstract&&(typeof(MonoBehaviour).IsAssignableFrom(t)||typeof(ScriptableObject).IsAssignableFrom(t))){
                var ctor=t.GetConstructor(Instance,null,Type.EmptyTypes,null);
                if(NeedsInitializer(ctor))hooks["$init"]=Id(ctor);
            }
            RendererOverrides(t);
            RegisterLayout(t,hooks);
            // The input module, scene and uGUI may come from separate
            // player images. Register callbacks against the receiver's CLR
            // contracts, including explicit (non-public) implementations.
            if(!t.IsAbstract&&ResolveContract(t,typeof(UnityEngine.EventSystems.BaseRaycaster))!=null){
                UsesRaycasters=true;
                hooks["$casterType"]=ResolveContract(t,typeof(UnityEngine.UI.GraphicRaycaster))!=null?"UI.GraphicRaycaster":
                    ResolveContract(t,typeof(UnityEngine.EventSystems.Physics2DRaycaster))!=null?"EventSystems.Physics2DRaycaster":
                    ResolveContract(t,typeof(UnityEngine.EventSystems.PhysicsRaycaster))!=null?"EventSystems.PhysicsRaycaster":
                    "EventSystems.BaseRaycaster";
                RegisterOverrides(t,typeof(UnityEngine.EventSystems.BaseRaycaster),
                    new[]{"Raycast","get_eventCamera","get_sortOrderPriority","get_renderOrderPriority"});
                if(name=="XR.Interaction.Toolkit.UI.TrackedDeviceGraphicRaycaster"){
                    UsesHands=UsesGraphicMeshes=UsesMeshes=true;
                    hooks["$trackedCaster"]=true;
                }
            }
            // Package types retained individually use the same event/reader
            // dispatch as game assemblies. Check the actual implementation,
            // not the assembly or the interface type (which can be native).
            bool ManagedCallback(MethodInfo method)=>!method.IsAbstract&&
                (ScriptBody(method.DeclaringType)||ARManaged(method.DeclaringType));
            // Explicit interface implementations can have private or qualified
            // method names. Resolve each through the player's own interface map.
            if(!t.IsInterface)foreach(var contract in new[]{typeof(UnityEngine.UI.IClippable),typeof(UnityEngine.UI.IClipper),typeof(UnityEngine.UI.IMaskable)}){
                var actual=ResolveContract(t,contract);
                if(actual==null)continue;
                var callbacks=t.GetInterfaceMap(actual);
                for(int j=0;j<callbacks.InterfaceMethods.Length;j++){
                    var callback=callbacks.InterfaceMethods[j];
                    var body=callbacks.TargetMethods[j];
                    if(!callback.IsSpecialName&&ManagedCallback(body)){
                        hooks["$"+callback.Name]=Id(body);
                        UsesCanvasClipping=UsesGraphicMeshes=UsesMeshes=true;
                    }
                }
            }
            if(!t.IsInterface&&ResolveContract(t,typeof(UnityEngine.UI.ICanvasElement)) is Type canvasElement){
                var callbacks=t.GetInterfaceMap(canvasElement);
                for(int j=0;j<callbacks.InterfaceMethods.Length;j++){
                    var callback=callbacks.InterfaceMethods[j].Name;
                    if((callback=="Rebuild"||callback=="LayoutComplete"||callback=="GraphicUpdateComplete")&&
                        ManagedCallback(callbacks.TargetMethods[j]))
                        hooks["$"+callback]=Id(callbacks.TargetMethods[j]);
                }
            }
            foreach(var message in messages)RegisterMessage(t,message);
            foreach(var message in sent)RegisterReceiver(t,message);
            if(dynamicMessages)RegisterDynamicReceivers(t);
            foreach(var routine in namedRoutines)RegisterReceiver(t,routine,true);
            if(dynamicRoutines)RegisterDynamicReceivers(t,true);
            RegisterAnimationNames(t);
            for(var c=t;c!=null && c!=typeof(MonoBehaviour)&&c!=typeof(ScriptableObject)&&(ScriptBody(c)||ARManaged(c));c=c.BaseType)
                foreach(var m in c.GetMethods(BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.DeclaredOnly)
                    .Where(m=>Hooks.Contains(m.Name)||IncludeGizmos&&
                        (m.Name=="OnDrawGizmos"||m.Name=="OnDrawGizmosSelected")&&m.GetParameters().Length==0)
                    .OrderBy(m=>m.MetadataToken))
                    if(hooks[m.Name]==null){
                        if(m.Name=="OnRectTransformDimensionsChange"||m.Name=="OnChildRectTransformDimensionsChange"){
                            if(m.GetParameters().Length!=0||m.ReturnType!=typeof(void))continue;
                            // Custom Graphics already dispatch this through
                            // the canvas registry after their mesh is dirty.
                            if(m.Name=="OnRectTransformDimensionsChange"&&ResolveContract(t,typeof(UnityEngine.UI.Graphic))!=null)continue;
                            MeasuresLayout=true;
                        }
                        hooks[m.Name]=Id(m);
                        if(m.Name=="OnGUI")UsesIMGUI=true;
                        if(m.Name=="OnAudioFilterRead"){UseFilter();ReadsSound=true;}
                        if(m.Name=="OnAnimatorMove")UsesAnimator=UsesHumanMotion=true;
                        if(m.Name=="OnAnimatorIK")UsesAnimator=UsesHumanMotion=UsesHumanoidIK=true;
                        if(m.Name=="OnDrawGizmos"||m.Name=="OnDrawGizmosSelected")UsesHost=UsesDrawing=UsesValues=true;
                        if(m.Name=="OnApplicationQuit")UsesHost=true;
                        if(m.Name=="OnPreCull"||m.Name=="OnPreRender"||m.Name=="OnWillRenderObject"||m.Name=="OnRenderObject"||
                           m.Name=="OnPostRender"||m.Name=="OnRenderImage"||m.Name=="OnBecameVisible"||m.Name=="OnBecameInvisible")
                            UsesValues=UsesTargets=RenderHooks=true;
                    }
            if(SerializationCallback(t) is MethodInfo deserialize)hooks["$after"]=Id(deserialize);
            if(typeof(UnityEngine.Tilemaps.TileBase).IsAssignableFrom(t)){
                foreach(var m in t.GetMethods(Instance)){
                    if((m.Name is "GetTileData" or "GetTileAnimationData" or "RefreshTile" or "StartUp")&&m.GetBaseDefinition().DeclaringType==typeof(UnityEngine.Tilemaps.TileBase)&&
                       scripts.Contains(m.DeclaringType.Assembly))hooks["$"+m.Name]=Id(m);
                }
            }
            // EventSystem dispatch is interface-based. Avoid matching unrelated
            // methods by name and support explicit implementations.
            foreach(var contract in t.GetInterfaces())
            {
                if(TypeKey(contract).StartsWith("XR.Interaction.Toolkit.Inputs.Readers.IXRInput",StringComparison.Ordinal)){
                    var reader=t.GetInterfaceMap(contract);
                    for(int j=0;j<reader.InterfaceMethods.Length;j++)
                        if(ManagedCallback(reader.TargetMethods[j]))
                            hooks["$reader"+reader.InterfaceMethods[j].Name]=Id(reader.TargetMethods[j]);
                }
                if(contract.Namespace!="UnityEngine.EventSystems")continue;
                var map=t.GetInterfaceMap(contract);
                for(int i=0;i<map.InterfaceMethods.Length;i++){
                    var method=map.InterfaceMethods[i];
                    var args=method.GetParameters();
                    if(args.Length==1&&(SameClosedType(args[0].ParameterType,typeof(UnityEngine.EventSystems.PointerEventData))||
                        SameClosedType(args[0].ParameterType,typeof(UnityEngine.EventSystems.BaseEventData))||
                        SameClosedType(args[0].ParameterType,typeof(UnityEngine.EventSystems.AxisEventData))))
                        if(ManagedCallback(map.TargetMethods[i]))hooks[method.Name]=Id(map.TargetMethods[i]);
                }
            }
            EnsureInitializer(t);
        }
        internal void RegisterOverrides(Type type,Type boundary,string[] names)
        {
            if(names.Length==0)return;
            type=PlayerType(type);
            // Resolve a registered boundary in the receiver's domain. A
            // missing boundary must fail the build, not drop every override.
            boundary=ResolveContract(type,boundary)??throw new NotSupportedException(
                "No corresponding player base "+TypeKey(boundary)+" on "+TypeKey(type)+".");
            var hooks=types[TypeKey(type)];
            foreach(var method in type.GetMethods(Instance)){
                if(!method.IsVirtual||!names.Contains(method.Name)||method.DeclaringType==boundary||
                   !boundary.IsAssignableFrom(method.DeclaringType)||!ScriptBody(method.DeclaringType))continue;
                var baseMethod=method.GetBaseDefinition();
                if(baseMethod==method||!baseMethod.DeclaringType.IsAssignableFrom(boundary))continue;
                var key="$"+method.Name;
                // uGUI <=2.0 dispatches the Mesh and VertexHelper callbacks
                // separately. Some controls override both in the same class.
                if(method.Name=="OnPopulateMesh"&&method.GetParameters() is var p&&p.Length==1&&
                    p[0].ParameterType==typeof(UnityEngine.Mesh)){
                    key="$OnPopulateMeshLegacy";
                    UsesGraphicMeshes=UsesMeshes=true;
                }
                if(hooks[key]!=null&&(int)hooks[key]!=Id(method))throw new NotSupportedException("Ambiguous native override "+type.FullName+"."+method.Name);
                hooks[key]=Id(method);
            }
        }
        // A persistent listener is a serialized method group. Bind it to
        // the same forwarder used by a C# delegate. This preserves the
        // overload, pulls in required modules and applies TranslateCall's
        // diagnostics to the actual signature, even with no ordinary caller.
        internal bool TryRegisterListener(MethodInfo method,out int index)
        {
            index=-1;
            if(!method.IsPublic||method.ReturnType!=typeof(void)||method.IsGenericMethod||
                method.ContainsGenericParameters||method.IsAbstract)return false;
            var player=(MethodInfo)PlayerMethod(method);
            var parameters=player.GetParameters();
            if(parameters.Length>4||parameters.Any(p=>p.ParameterType.IsByRef||
                p.ParameterType.IsByRefLike||p.ParameterType.IsPointer))return false;
            if(!bindings.TryGetValue(TypeKey(player.DeclaringType),out var members)||
                !members.Split(' ').Contains(player.Name))return false;
            forwarded.Add(player);
            index=Id(player);
            return true;
        }
        internal bool IsGameMethod(MethodInfo method)=>ScriptBody(method.DeclaringType);
        internal int ManagedGetter(Type type,string name)
        {
            var method=type.GetProperty(name,Instance)?.GetMethod;
            if(method==null||!Compiles(method.DeclaringType))
                throw new NotSupportedException("Missing managed property "+type+"."+name);
            return Id(method);
        }
        internal int RegisterCallback(MethodInfo m)
        {
            if(m.IsStatic)EnsureInitializer(m.DeclaringType);
            else Register(m.DeclaringType);
            return Id(m);
        }
        internal bool RegisterAction(Type type,string name,out int id)
        {
            id=-1;
            if(string.IsNullOrEmpty(name))return false;
            var m=type.GetMethod(name,BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic,null,Type.EmptyTypes,null);
            if(m==null||m.ReturnType!=typeof(void))return false;
            Register(type);
            id=Id(m);
            return true;
        }
        void EnsureInitializer(Type t)
        {
            t=PlayerType(t);
            // The per-player Resources service owns its default instance
            // and override. Unity's static initializer registers Editor
            // domain cleanup that cannot outlive this Lens.
            // Object's native instance-id offset has no JS storage.
            // The Lens owns Application's exit token and teardown. The
            // player constructor also registers Editor lifecycle scopes
            // that cannot run here. Legacy log state starts at null.
            if(t==typeof(Application)||t==typeof(ResourcesAPI)||t==typeof(UnityEngine.Object))return;
            if(t==typeof(TimeSpan))return; // Zero and both limits lower directly to ticks.
            // Built-in vector, rotation and transform constants are loaded
            // directly by the ldsfld/ldsflda lowering below. Their managed
            // helpers can run without a second, mutable copy of identity.
            if(t.TypeInitializer!=null&&NumericData(t)&&MathModule(t)&&
                t.GetFields(BindingFlags.Static|BindingFlags.Public|BindingFlags.NonPublic)
                    .All(f=>f.IsLiteral||f.IsInitOnly&&f.FieldType==t&&(f.Name=="identity"||f.Name=="zero")))return;
            if(t.TypeInitializer!=null && initializers[TypeKey(t)]==null) initializers[TypeKey(t)]=Id(t.TypeInitializer);
        }
        internal string Compile(Action discoverAssets=null)
        {
            protectedMethods.Clear();
            frameSites.Clear();
            loadRoutines.Clear();
            loadSteps.Clear();
            renderSteps.Clear();
            spatialReads.Clear();
            UsesExceptionFilters=false;
            var output=new StringBuilder("[");
            for(int i=0;;i++)
            {
                if(i==methods.Count){
                    FinishStorage();
                    FinishCopies();
                    FinishPanelData();
                    LinkListSources();
                    LinkCanvasElements();
                    if(UsesClipPlayables)CapturePlayableClips?.Invoke();
                    LinkSiteFactories();
                    LinkManagedCode();
                    LinkDebugCalls();
                    LinkComponentFactories();
                    LinkMissingOverrides();
                    LinkFrameMethods();
                    LinkMemberFacts();
#if UNITY_6000_7_OR_NEWER
                    if(i==methods.Count)LinkLocaleStores();
#endif
                    if(i==methods.Count)discoverAssets?.Invoke();
                    if(i==methods.Count)FinishFunctionPointers();
                    if(i==methods.Count)LinkSerializers();
                    if(i==methods.Count)LinkExpressionFactories();
                    if(i==methods.Count){programSealed=true;break;}
                }
                var method=methods[i];
                int firstSite=frameSites.Count;
                // Keep each executable literal below the Lens array
                // boundary. The final method ID 65,535 must be callable.
                if(i==32768)output.Append("].concat([\n");
                else if(i>0)output.Append(",\n");
                translating=null;
                emittingOwner=method.DeclaringType;
                emittingCaller=method.IsStatic?null:method.DeclaringType;
                try {
                    bool forward=method is MethodInfo m&&forwarded.Contains(m);
                    bool factory=method is ConstructorInfo constructor&&factoryBindings.Contains(constructor);
                    output.Append(factory?ForwardFactory((ConstructorInfo)method):forward?Forward((MethodInfo)method):TransportBody(method)??FileBody(method)??CompressionMethod(method)??StreamScheduler(method)??CompileMethod(method,output.Length));
                    NoteDeclaration(method,factory||forward||HostStreamMethod(method)?"binding":"managed");
                }
                catch(Exception ex)
                {
                    frameSites.RemoveRange(firstSite,frameSites.Count-firstSite);
                    NoteDeclaration(method,"blocked");
                    if(translating!=null)NoteCall(translating,"blocked");
                    report.Error("PS210",method.ToString(),TypeKey(method.DeclaringType)+": "+ex.Message);
                    output.Append("null");
                }finally{emittingCaller=emittingOwner=null;}
            }
            if(initializers.Count!=0)types["$lazyStatics"]=true;
            LinkDelegateSignatures();
            CompileContracts();
            FinishFrames();
            FinishTypeFacts();
            FinishValueContracts();
            ValidateDispatch();
            ValidateHostImports();
            report.methods=methods.Count;
            var program=LinkExceptionFilters(LinkSceneLoads(output.Append(methods.Count>32768?"])":"]")));
            // Capture intrinsics once for the entire linked method table.
            // Keep every Single rounding point intact, even on tight loops.
            return program.Contains("f32(")?
                "(function(Math,Number,Object,Array,f32){return "+program+
                "})(Math,Number,Object,Array,Math.fround)":program;
        }

        sealed class Instruction
        {
            public int offset;
            public int height=-1;
            public int consumed;
            public string code;
            public OpCode opcode;
            public NumberKind input;
            public object operand;
        }
        static List<Instruction> Read(MethodBase m,MethodBody body)
        {
            using var r=new BinaryReader(new MemoryStream(body.GetILAsByteArray()));
            var list=new List<Instruction>();
            var context=m.DeclaringType.GetGenericArguments();
            var args=m.IsGenericMethod?m.GetGenericArguments():Type.EmptyTypes;
            int Pc()=>(int)r.BaseStream.Position;
            while(Pc()<r.BaseStream.Length)
            {
                var ins=new Instruction{offset=Pc()};
                short value=r.ReadByte();
                if(value==0xfe)value=unchecked((short)(0xfe00|r.ReadByte()));
                var op=Ops[value]; ins.code=op.Name;ins.opcode=op;
                object x=null;
                switch(op.OperandType)
                {
                    case OperandType.InlineNone: break;
                    case OperandType.InlineI:x=r.ReadInt32();break;
                    case OperandType.ShortInlineI:x=(int)r.ReadSByte();break;
                    case OperandType.InlineI8: x=r.ReadInt64();break;
                    case OperandType.ShortInlineR:x=r.ReadSingle();break;
                    case OperandType.InlineR:x=r.ReadDouble();break;
                    case OperandType.ShortInlineVar:x=(int)r.ReadByte();break;
                    case OperandType.InlineVar:x=(int)r.ReadUInt16();break;
                    case OperandType.InlineString:x=m.Module.ResolveString(r.ReadInt32());break;
                    case OperandType.InlineMethod:x=ResolveCall(m.Module,r.ReadInt32(),context,args);break;
                    case OperandType.InlineField:x=m.Module.ResolveField(r.ReadInt32(),context,args);break;
                    case OperandType.InlineType:x=m.Module.ResolveType(r.ReadInt32(),context,args);break;
                    case OperandType.InlineTok:{
                        // A TypeRef/TypeDef token denotes the open definition.
                        // Mono otherwise tries to substitute the caller's
                        // generic arguments into typeof(SomeType<>).
                        int token=r.ReadInt32();
                        int table=token>>24;
                        x=table==1||table==2?m.Module.ResolveType(token):
                            m.Module.ResolveMember(token,context,args);
                        break;
                    }
                    case OperandType.ShortInlineBrTarget:x=r.ReadSByte()+Pc();break;
                    case OperandType.InlineBrTarget:x=r.ReadInt32()+Pc();break;
                    case OperandType.InlineSwitch:
                        var n=r.ReadInt32();
                        var start=Pc()+n*4;
                        x=Enumerable.Range(0,n).Select(_=>start+r.ReadInt32()).ToArray();
                        break;
                    default:throw new NotSupportedException("Unsupported operand for "+op.Name);
                }
                if(ins.code.EndsWith(".s",StringComparison.Ordinal))ins.code=ins.code.Substring(0,ins.code.Length-2);
                ins.operand=x; list.Add(ins);
            }
            return list;
        }
        string Default(Type t)
        {
            // Native zero must compare equal to ldc.i4.0 / conv.u. Pointers
            // are unmanaged values even though Type.IsValueType is false.
            if(t.IsPointer)return "0";
            if(!t.IsValueType)return "null";
            TrackValue(t);
            Observe(t);
            int width=FloatWidth(t);
            if(width!=0)return FloatBuilder(width)+(width==4?"(0,0,0,0)":"()");
            if(ARType(t))return "R.ar.values.zero("+Quote(TypeKey(t))+(t.IsGenericType?","+Quote(TypeKey(t.GetGenericArguments()[0])):"")+")";
            if(t==typeof(Quaternion))return "R.q(0,0,0,0)";
            if(t==typeof(Vector2Int))return "R.v2()";
            if(t==typeof(Vector3Int))return "R.v()";
            if(t==typeof(RectInt))return "({x:0,y:0,width:0,height:0})";
            if(InlineStorage(t))return InlineDefault(t);
            if(TypeKey(t)=="Unity.Collections.Unicode+Rune"){UsesFixedValues=true;return "R.fixedValues.rune(0)";}
            if(t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(Nullable<>))return "null";
            return t.IsPrimitive||t.IsEnum?"0":"R.zero("+Quote(TypeKey(t))+")";
        }
        void TrackValue(Type t)
        {
            if(t.Namespace=="UnityEngine"&&ContactRecord(t.Name))RequireContactEvents(t.Name.StartsWith("Modifiable",StringComparison.Ordinal));
            if(t.Namespace=="UnityEngine.LowLevelPhysics")RequireGeometry();
            if(t.Namespace=="UnityEngine"&&PhysicsCommand(t.Name))RequireCommands(t.Name);
            if(t.Namespace=="UnityEngine.XR"&&TrackedAPI(TypeKey(t)))RequireDevices();
            if(t.Namespace=="UnityEngine.AI")RequireNavMesh();
            if(t.Namespace is "Unity.AI.Navigation.LowLevel" or "UnityEngine.Experimental.AI")RequireNavQueries();
            if(t.Namespace=="Unity.Collections"){
                if(FixedFamily(t))UsesFixedValues=true;
                else UsesBuffers=true;
            }
            if(t==typeof(TreeInstance)||t==typeof(DetailInstanceTransform))UsesTerrain=UsesMeshes=UsesMeshCooking=UsesValues=UsesFoliage=true;
            if(t==typeof(CustomRenderTextureUpdateZone))CustomTargets();
            if(t==typeof(UIVertex))UsesGraphicMeshes=true;
            if(t==typeof(UnityEngine.Rendering.SphericalHarmonicsL2))UsesHarmonics=true;
            if(t.Namespace=="UnityEngine.Rendering"&&FeatureBinding(TypeKey(t)))EnableFeatures();
            if(t==typeof(UnityEngine.UIElements.Vertex))UsesPainter=UsesToolkit=true;
            if(DateType(t))UsesCivilTime=UsesInt64=UsesScheduling=true;
            if(t==typeof(Guid))UsesGuid=true;
            if(t==typeof(decimal))UsesDecimal=UsesInt64=true;
            if(t.Name=="InputBinding"&&SameClosedType(t,typeof(UnityEngine.InputSystem.InputBinding)))UsesBindingDetails=true;
            if(t==typeof(Unity.Jobs.JobHandle))UsesJobs=true;
            if(t==typeof(UnityEngine.Jobs.TransformAccessArray)||t==typeof(UnityEngine.Jobs.TransformAccess))UsesTransformJobs=UsesJobs=true;
            if(NumericData(t))UsesNumerics=true;
            if(t==typeof(Vector2Int)||t==typeof(Vector3Int)||t==typeof(Vector4)||t==typeof(Rect)||t==typeof(RectInt)||
                t==typeof(Bounds)||t==typeof(BoundsInt)||t==typeof(Plane)||t==typeof(Matrix4x4)||
                t==typeof(BoundsInt.PositionEnumerator)||t==typeof(RectInt.PositionEnumerator))UsesValues=true;
        }
        static string Constant(object value)
        {
            if(value is float fp&&float.IsInfinity(fp))return fp>0?"Infinity":"-Infinity";
            if(value is double dp&&double.IsInfinity(dp))return dp>0?"Infinity":"-Infinity";
            // Mono can round-trip "R" through its own parser while a JS
            // parser chooses the neighboring double. Hashing and bit casts
            // observe that difference. Preserve signed zero and NaN too.
            if(value is float f)return float.IsNaN(f)?(BitConverter.SingleToInt32Bits(f)<0?"(-NaN)":"NaN"):f==0&&BitConverter.SingleToInt32Bits(f)<0?"-0":
                ((double)f).ToString("G17",CultureInfo.InvariantCulture);
            if(value is double d)return double.IsNaN(d)?(BitConverter.DoubleToInt64Bits(d)<0?"(-NaN)":"NaN"):d==0&&BitConverter.DoubleToInt64Bits(d)<0?"-0":
                d.ToString("G17",CultureInfo.InvariantCulture);
            if(value is long v && (v>9007199254740991L || v< -9007199254740991L))throw new NotSupportedException("Integer outside JS safe range");
            return Convert.ToString(value,CultureInfo.InvariantCulture);
        }
        static readonly Dictionary<string,string> Binary=new Dictionary<string,string> {
            {"add.ovf","+"},{"add.ovf.un","+"},{"sub.ovf","-"},{"sub.ovf.un","-"},{"mul.ovf","*"},{"mul.ovf.un","*"},
            {"add","+"},{"sub","-"},{"mul","*"},{"div","/"},{"div.un","/"},{"rem","%"},{"rem.un","%"},
            {"and","&"},{"or","|"},{"xor","^"},{"shl","<<"},{"shr",">>"},{"shr.un",">>>"},
            {"ceq","==="},{"clt","<"},{"clt.un","<"},{"cgt",">"},{"cgt.un",">"},
            {"beq","==="},{"bne.un","!=="},{"bgt",">"},{"bgt.un",">"},{"bge",">="},{"bge.un",">="},
            {"ble","<="},{"ble.un","<="},{"blt","<"},{"blt.un","<"}
        };
        // A method can share broad-phase snapshots only while it cannot
        // change collider membership, dimensions or untracked poses. Managed calls
        // go back through run(), which checks the actual target, including
        // a virtual override, static initializer or nested helper. All
        // unknown bindings and indirect mutations end the read interval.
        internal readonly JArray spatialReads=new JArray();
        static bool StableSpatialCall(MethodBase member,string expression)
        {
            if(expression.StartsWith("R.run(",StringComparison.Ordinal))return true;
            var type=member.DeclaringType;
            string name=member.Name;
            // Only world-space setters route all writes through a subtree refit.
            if(type==typeof(Transform)&&name is "set_rotation" or "set_position" or "SetPositionAndRotation")return true;
            if(type==typeof(Transform)||type==typeof(GameObject)||type==typeof(Component))
                return name.StartsWith("get_",StringComparison.Ordinal)||name is "GetComponent" or
                    "GetComponentInChildren" or "GetComponentInParent";
            if(type==typeof(Renderer))return name=="get_sharedMaterial";
            if(type==typeof(CharacterController))
                return name is "Move" or "SimpleMove" or "get_isGrounded" or "get_velocity" or "get_collisionFlags";
            if(type==typeof(UnityEngine.Object))
                return name is "op_Equality" or "op_Inequality" or "op_Implicit" or "GetInstanceID" or "GetEntityId";
            // The broad phase reads published 2D shapes. Direct body poses
            // refit all attached leaves. Sync, Simulate and component edits
            // still terminate the interval before the engine call.
            if(type==typeof(Rigidbody2D)||type==typeof(Collider2D))
                return name is "Cast" or "Raycast" or "Distance" or "Overlap" or "OverlapPoint" or "ClosestPoint" or
                    "GetContacts" or "IsTouching" or "IsTouchingLayers" or "get_attachedRigidbody" or
                    "get_position" or "get_rotation" or "set_position" or "set_rotation" or
                    "MovePosition" or "MoveRotation" or "get_linearVelocity" or "get_angularVelocity";
            if(type==typeof(Physics2D)||type==typeof(PhysicsScene2D))
                return name is "get_gravity" or "get_defaultPhysicsScene" or "get_queriesHitTriggers" or
                    "get_queriesStartInColliders" or "Distance" or "ClosestPoint" or "Raycast" or "RaycastAll" or
                    "Linecast" or "LinecastAll" or "CircleCast" or "CircleCastAll" or "CapsuleCast" or
                    "CapsuleCastAll" or "BoxCast" or "BoxCastAll" or "OverlapCollider" or
                    "OverlapBox" or "OverlapBoxAll" or "OverlapArea" or "OverlapAreaAll" or
                    "OverlapPoint" or "OverlapPointAll" or "OverlapCircle" or "OverlapCircleAll" or
                    "OverlapCapsule" or "OverlapCapsuleAll" or "GetContacts" or "IsTouching" or "IsTouchingLayers";
            if(type==typeof(RaycastHit2D)||type==typeof(ColliderDistance2D)||type==typeof(ContactFilter2D))return true;
            if(type==typeof(Physics)||type==typeof(PhysicsScene))
                return name is "Raycast" or "RaycastAll" or "RaycastNonAlloc" or "Linecast" or
                    "SphereCast" or "SphereCastAll" or "SphereCastNonAlloc" or "CapsuleCast" or
                    "CapsuleCastAll" or "CapsuleCastNonAlloc" or "BoxCast" or "BoxCastAll" or "BoxCastNonAlloc" or
                    "OverlapSphere" or "OverlapSphereNonAlloc" or "OverlapBox" or "OverlapBoxNonAlloc" or
                    "OverlapCapsule" or "OverlapCapsuleNonAlloc" or "CheckSphere" or "CheckCapsule" or "CheckBox" or
                    "get_gravity" or "get_queriesHitTriggers" or "get_defaultPhysicsScene";
            // Kinematic targets are deferred. Immediate body poses and
            // navigation warps explicitly refit affected collider leaves.
            if(type==typeof(Rigidbody))
                return name is "get_position" or "get_rotation" or "MovePosition" or "SweepTest" or "SweepTestAll";
            if(type?.FullName=="UnityEngine.AI.NavMeshAgent")return name=="Warp";
            if(type==typeof(Animator))
                return name is "get_speed" or "set_speed" or "GetFloat" or "GetInteger" or "GetBool" or
                    "SetFloat" or "SetInteger" or "SetBool" or "get_deltaPosition" or "get_deltaRotation";
            if(type==typeof(Time))return name.StartsWith("get_",StringComparison.Ordinal);
            return type==typeof(Mathf)||type==typeof(Math)||type==typeof(System.MathF)||
                type==typeof(Ray)||type==typeof(Ray2D)||type==typeof(RaycastHit)||type==typeof(Bounds)||type==typeof(Plane)||
                type==typeof(Vector2)||type==typeof(Vector3)||type==typeof(Vector4)||type==typeof(Quaternion)||
                type==typeof(Matrix4x4);
        }
        string CompileMethod(MethodBase method,int methodStart)
        {
            var body=ManagedBody(method)??throw new NotSupportedException("No managed method body");
            var il=EngineProgram(method,ref body)??Read(method,body);
            Inspect(il,GraphWrites);
            SelectManagedBurst(method,il);
            SelectBackend(il,body);
            bool memory=AddressMethod(method)||body.LocalVariables.Any(v=>v.IsPinned||v.LocalType.IsPointer)||
                il.Any(i=>i.code=="localloc"||i.code=="initblk"||i.code=="cpblk"||
                    i.operand is MethodBase call&&AddressMethod(call)&&!EntropyCall(call)||
                    i.operand is MethodInfo view&&view.DeclaringType==typeof(System.Runtime.InteropServices.MemoryMarshal)&&
                        view.Name is ("CreateSpan" or "CreateReadOnlySpan")||
                    i.operand is FieldInfo location&&(location.Attributes&FieldAttributes.HasFieldRVA)!=0&&i.code=="ldsflda");
            bool spatialRead=!memory&&!il.Any(i=>i.code.StartsWith("stind",StringComparison.Ordinal)||
                i.code is "stobj" or "cpobj" or "calli" or "ldftn" or "ldvirtftn"||
                i.code=="stfld"&&i.operand is FieldInfo field&&!Compiles(field.DeclaringType)&&
                // Vector components belong to value copies. A Transform or a
                // Rigidbody pose write must still go through a tracked setter.
                field.DeclaringType!=typeof(Vector2)&&field.DeclaringType!=typeof(Vector3)&&field.DeclaringType!=typeof(Vector4));
            // CLI leave skips to its destination only after all protected
            // regions it exits have run their finally blocks, innermost first.
            // Each handler gets a continuation register (branch or exception).
            var catches=body.ExceptionHandlingClauses.ToList();
            // C# emits a fault region around MoveNext for iterators with using
            // or try/finally. It unwinds only on exception, never on leave.
            UsesExceptionFilters|=catches.Any(c=>c.Flags==ExceptionHandlingClauseOptions.Filter);
            foreach(var c in catches.Where(c=>c.Flags==ExceptionHandlingClauseOptions.Clause))
                if(c.CatchType!=typeof(object))Observe(c.CatchType);
            bool Protects(ExceptionHandlingClause c,int offset)=>offset>=c.TryOffset&&offset<c.TryOffset+c.TryLength;
            int Handler(int offset,params ExceptionHandlingClauseOptions[] kinds)=>catches.Where(c=>kinds.Contains(c.Flags)&&
                offset>=c.HandlerOffset&&offset<c.HandlerOffset+c.HandlerLength).OrderBy(c=>c.HandlerLength).First().HandlerOffset;
            TraceTypes(il,method,body);
            var guardedCalls=ReceiverProof.Find(il,body);
            RecordRotations(il);
            // Discover calls and reflection roots only in reachable code.
            // Retain exception handlers reached by the CLI stack trace.
            DiscoverCalls(il.Any(i=>i.height<0)?il.Where(i=>i.height>=0).ToList():il);
            memory|=method is MethodInfo memoryResult&&memoryResult.ReturnType.IsByRef||
                il.Any(i=>i.code=="unaligned."||i.input==NumberKind.Address&&
                    (Binary.ContainsKey(i.code)||i.code=="conv.u"||i.code=="conv.i"));
            var loader=memory?null:new LoadRoutine{start=methodStart,guarded=catches.Count!=0};
            if(memory)EnableAddresses();
            if(il.Any(i=>i.input==NumberKind.I8||i.code=="ldc.i8"||i.code=="conv.i8"||i.code=="conv.u8"))UsesInt64=true;
            var targets=new HashSet<int>{0};
            var cycles=new HashSet<int>();
            void TargetOffset(int source,int dest){
                targets.Add(dest);
                if(dest<=source)cycles.Add(dest);
            }
            foreach(var c in catches){
                targets.Add(c.TryOffset);targets.Add(c.TryOffset+c.TryLength);
                targets.Add(c.HandlerOffset);targets.Add(c.HandlerOffset+c.HandlerLength);
                if(c.Flags==ExceptionHandlingClauseOptions.Filter)targets.Add(c.FilterOffset);
            }
            foreach(var i in il) {
                if(i.code=="leave"||i.code.StartsWith("br",StringComparison.Ordinal)||i.code.StartsWith("b",StringComparison.Ordinal)&&Binary.ContainsKey(i.code))TargetOffset(i.offset,(int)i.operand);
                if(i.code=="switch")foreach(int j in (int[])i.operand)TargetOffset(i.offset,j);
            }
            // Valid CLI branches agree on the evaluation stack height. Give
            // each slot a JS local instead of allocating and splicing a JS
            // array at every call site. The trace also labels unreachable IL.
            int height=0;
            string Slot(int slot)=>"r"+slot.ToString(CultureInfo.InvariantCulture);
            string Pop(){
                if(height<=0)throw new InvalidProgramException("Empty evaluation stack");
                return Slot(--height);
            }
            bool linear=catches.Count==0&&targets.Count==1&&!il.Any(i=>i.opcode.FlowControl==FlowControl.Branch||i.opcode.FlowControl==FlowControl.Cond_Branch);
            int size=Math.Max(1,il.Max(i=>i.height));
            string before="";
            // Host initialization owns the InputSystem manager. Compiling
            // its observable getter must never bootstrap the editor runtime.
            // NativeReference's static safety ID is private to Unity's
            // allocator. Its value operations use checked Lens storage.
            // A standalone Debug entry uses the lazy ILogger instead of the
            // Editor's lifecycle cleanup and native console registration.
            // The QualitySettings helper bodies enumerate the player profile.
            // Callbacks and pipeline caches are owned by this Lens instance.
            if(method.DeclaringType!=typeof(UnityEngine.Debug)&&method.DeclaringType!=typeof(QualitySettings)&&
               method.DeclaringType!=typeof(Input)&&method.DeclaringType!=typeof(Application)&&method.DeclaringType!=typeof(ResourcesAPI)&&
                method.DeclaringType!=typeof(UnityEngine.Object)&&
                !LayoutAccessor(method)&&!SameClosedType(method.DeclaringType,typeof(UnityEngine.InputSystem.InputSystem))&&!NativeReferenceValue(method)&&!EngineValueBody(method)&&
                method.Name!=".cctor"&&method.DeclaringType.TypeInitializer!=null&&
                (method.IsStatic||method.IsConstructor||method.DeclaringType.IsValueType)){
                EnsureInitializer(method.DeclaringType);
                before="R.initialize("+Quote(TypeKey(method.DeclaringType))+");";
            }
            var flow=linear||memory||cycles.Count==0?null:FlowPlan.TryBuild(il,body,targets,catches,report.apiUsageSlots!=null);
            // Address-taken locals keep stable indexed storage for ref aliases.
            // Direct locals can use ordinary JavaScript variables. Do not
            // specialize pinned storage or methods with a real handler.
            var variables=new Dictionary<int,string>();
            string locals;
            if(body.LocalVariables.Count!=0&&body.LocalVariables.Count<=128&&!memory&&(catches.Count==0||flow!=null)){
                var addressTaken=new HashSet<int>(il.Where(i=>i.code=="ldloca").Select(i=>Convert.ToInt32(i.operand)));
                var names=new List<string>();
                var storage=new string[body.LocalVariables.Count];
                foreach(var item in body.LocalVariables){
                    int slot=item.LocalIndex;
                    var value=Default(item.LocalType);
                    if(addressTaken.Contains(slot))storage[slot]=value;
                    else{
                        var name="v"+slot;
                        variables.Add(slot,name);
                        names.Add(name+"="+value);
                    }
                }
                if(addressTaken.Count!=0)names.Insert(0,"l=["+string.Join(",",storage)+"]");
                locals=string.Join(",",names);
            }else locals=body.LocalVariables.Count==0?"":"l=["+string.Join(",",body.LocalVariables.Select(v=>Default(v.LocalType)))+"]";
            // Charge once per invocation and again at every loop header.
            // Forward jumps do not repeat work. A sequence of short leaf
            // calls has a lower cost than a loop that revisits its caller.
            // Exception dispatch can jump to a handler without a branch
            // instruction, so keep its guard on every interpreter step.
            var enter=il.Count<=128?"R.step(.25);":il.Count<=256?"R.step(.5);":"R.step();";
            var sb=new StringBuilder("function(R,a){"+before+"var "+string.Join(",",Enumerable.Range(0,size).Select(Slot))+
                (locals.Length==0?"":","+locals)+
                (flow!=null?",x,y,z;"+(catches.Count>0?"R.step();":enter):
                    string.Concat(catches.Select(c=>",h"+c.HandlerOffset))+
                    ",x,y,z,p=0;"+(catches.Count>0?"for(;;){R.step();try{switch(p){":
                        enter+(linear?"":"for(;;){switch(p){"))));
            int firstCase=sb.Length;
            void Emit(string src)=>sb.Append(src);
            void Push(string value){
                if(height>=size)throw new InvalidProgramException("Evaluation stack overflow");
                Emit(Slot(height++)+"="+value+";");
            }
            static bool NeedsCopy(Type type)=>type.IsValueType&&!type.IsPrimitive&&!type.IsEnum||
                type.IsGenericParameter||type==typeof(object);
            // Only borrow a struct when the next instruction consumes it
            // inline without mutating or retaining it. Never pass raw storage
            // through a managed call, a branch, a pointer or a by-ref return.
            // Elide an address only when a constructor consumes it directly
            // in this basic block. Keep by-ref calls, dup, branching arguments,
            // exception boundaries and untyped memory on the regular path.
            var localGridStores=new Dictionary<int,string>();
            var gridReads=new HashSet<int>();
            bool LocalGridStore(int index,Type type,string storage)
            {
                if(memory||type!=typeof(Vector2Int)&&type!=typeof(Vector3Int)&&type!=typeof(RectInt))return false;
                int slot=il[index].height;
                for(int n=index+1;n<il.Count&&n<=index+48;n++){
                    var op=il[n];
                    if(targets.Contains(op.offset)||op.height<=slot)return false;
                    int consume;
                    if(op.code is "call" or "callvirt" or "newobj"){
                        if(op.operand is not MethodBase use)return false;
                        int count=use.GetParameters().Length;
                        consume=count+(!use.IsStatic&&op.code!="newobj"?1:0);
                        if(op.height-consume==slot&&op.code=="call"&&use.IsConstructor&&use.DeclaringType==type&&
                            (type==typeof(RectInt)?count==4:count==2||count==3)&&use.GetParameters().All(p=>p.ParameterType==typeof(int))){
                            localGridStores.Add(n,storage);
                            return true;
                        }
                    }else{
                        if(op.opcode.FlowControl!=FlowControl.Next)return false;
                        var pops=op.opcode.StackBehaviourPop;
                        if(pops==StackBehaviour.Varpop)return false;
                        consume=pops==StackBehaviour.Pop0?0:pops.ToString().Split('_').Length;
                    }
                    if(op.height-consume<=slot)return false;
                }
                return false;
            }
            // ldfld consumes its receiver immediately. The preceding ldloca,
            // ldelema or ldflda does not need to allocate a managed reference
            // when no other instruction can enter, retain or modify that slot.
            // ldfld still copies the resulting field at the normal IL boundary.
            var borrowedFields=new HashSet<int>();
            bool ReadReceiver(int index,Type type)
            {
                if(memory||type==null||!type.IsValueType||type.IsExplicitLayout||type.IsByRefLike||
                    type.IsPrimitive||type.IsEnum||index+1>=il.Count)return false;
                var next=il[index+1];
                return next.code=="ldfld"&&!targets.Contains(next.offset)&&
                    next.operand is FieldInfo field&&!field.IsStatic&&field.DeclaringType==type;
            }
            bool InlineGridRead(int index,Type type,bool address)
            {
                if(memory||index+1>=il.Count||!(type==typeof(RectInt)||type==typeof(Vector2Int)||type==typeof(Vector3Int)))return false;
                var next=il[index+1];
                if(targets.Contains(next.offset))return false;
                if(next.code is not ("call" or "callvirt")||next.operand is not MethodInfo read||read.IsStatic)return false;
                if(address){
                    if(read.DeclaringType!=type||read.GetParameters().Length!=0||read.ReturnType!=typeof(int))return false;
                    return type==typeof(RectInt)
                        ?read.Name is "get_x" or "get_y" or "get_width" or "get_height" or "get_xMin" or "get_yMin" or "get_xMax" or "get_yMax"
                        :read.Name is "get_x" or "get_y" or "get_z";
                }
                if(type==typeof(RectInt)||read.Name is not ("Contains" or "Add"))return false;
                var collection=read.DeclaringType;
                return collection==(type==typeof(Vector3Int)?typeof(List<Vector3Int>):typeof(List<Vector2Int>))&&
                    read.GetParameters() is { Length:1 } p&&p[0].ParameterType==type;
            }
            // Argument and local slots already contain a single evaluated
            // value. Copy the known fields without probing unrelated layouts.
            // Keep individual snapshots for ref aliases and array elements.
            static int VectorWidth(Type type)=>type==typeof(Vector2)?2:type==typeof(Vector3)?3:
                type==typeof(Vector4)||type==typeof(Quaternion)?4:0;
            static string Value(string expression,Type type)
            {
                int width=VectorWidth(type);
                if(width!=0)return "R.vectorValue("+expression+","+width+")";
                if(type==typeof(Vector2Int))return "({x:"+expression+".x,y:"+expression+".y})";
                if(type==typeof(Vector3Int))return "({x:"+expression+".x,y:"+expression+".y,z:"+expression+".z})";
                if(type==typeof(RectInt))return "({x:"+expression+".x,y:"+expression+".y,width:"+expression+".width,height:"+expression+".height})";
                return NeedsCopy(type)?"R.val("+expression+")":NumericSlot(expression,type);
            }
            var parameters=method.GetParameters();
            int firstSite=frameSites.Count;
            int length=flow?.order.Count??il.Count;
            for(int sequence=0;sequence<length;sequence++)
            {
                int index=flow==null?sequence:flow.order[sequence];
                var i=il[index];
                var op=i.code;
                var v=i.operand;
                height=i.height;
                if(height<0)continue;
                if(flow!=null)Emit(flow.before[index]);
                if(!linear&&targets.Contains(i.offset)){
                    if(flow==null){
                        Emit("case "+i.offset+":");
                        if(catches.Count>0)Emit("p="+i.offset+";");
                    }
                    if(catches.Count==0&&cycles.Contains(i.offset)){Emit("R.step();");loader?.loops.Add(sb.Length);}
                }
                NoteFrameSite(methodStart+sb.Length,i);
                string Jump()=>flow==null?"p="+v+";continue;":flow.jumps[index];
                if(op=="nop"||op=="readonly."||op=="constrained."||op=="volatile.")continue;
                if(op.StartsWith("ldc.",StringComparison.Ordinal))
                {
                    if(v is long bits){
                        Push("R.i64.make("+unchecked((uint)bits)+","+(bits>>32)+")");
                        continue;
                    }
                    Push(v!=null?Constant(v):op.EndsWith("m1",StringComparison.Ordinal)?"-1":op.Substring(op.LastIndexOf('.')+1));
                    continue;
                }
                // The transform job table is a managed object on the target.
                // Pass this table through the engine's transient IntPtr slot.
                // Other pointer arithmetic still requires a real memory layout.
                bool TransformArrayArgument(int start)=>
                    start>=0&&start+3<il.Count&&il[start].code=="ldloca"&&
                    int.TryParse(il[start].operand?.ToString(),out int indexOfArray)&&
                    body.LocalVariables[indexOfArray].LocalType==typeof(UnityEngine.Jobs.TransformAccessArray)&&
                    il[start+1].code=="conv.u"&&il[start+2].code=="newobj"&&
                    il[start+2].operand is ConstructorInfo ctor&&ctor.DeclaringType==typeof(IntPtr)&&
                    !targets.Contains(il[start+1].offset)&&!targets.Contains(il[start+2].offset)&&!targets.Contains(il[start+3].offset)&&
                    il[start+3].operand is MethodInfo consumer&&consumer.IsStatic&&
                    consumer.DeclaringType.FullName=="Unity.U2D.Physics.Scripting2D"&&
                    ModuleName(consumer.DeclaringType.Assembly)=="UnityEngine.PhysicsCore2DModule"&&
                    consumer.Name is ("PhysicsBody_GetBatchTransformObjects" or "PhysicsWorld_GetOwnedTransforms" or "PhysicsGlobal_CalculateWorldTransformWrite");
                if(op=="conv.u"&&TransformArrayArgument(index-1)||op=="newobj"&&TransformArrayArgument(index-2))continue;
                if(op.StartsWith("ldloc",StringComparison.Ordinal)||op.StartsWith("stloc",StringComparison.Ordinal)||
                   op.StartsWith("ldarg",StringComparison.Ordinal)||op.StartsWith("starg",StringComparison.Ordinal))
                {
                    string storage=op.Contains("arg")?"a":"l";
                    string n=v==null?op.Substring(op.Length-1):v.ToString();
                    int slot=int.Parse(n,CultureInfo.InvariantCulture);
                    Type local=storage=="l"?body.LocalVariables[slot].LocalType:
                        !method.IsStatic&&slot==0?method.DeclaringType:parameters[slot-(method.IsStatic?0:1)].ParameterType;
                    string address=storage=="l"&&variables.TryGetValue(slot,out var directLocal)?directLocal:storage+"["+n+"]";
                    if(op.StartsWith("st",StringComparison.Ordinal))Emit(address+"="+Value(Pop(),local)+";");
                    else if(ReadReceiver(index,local)&&(storage=="l"||method.IsStatic||slot!=0)){
                        borrowedFields.Add(index+1);
                        Push(address);
                    }
                    else if(InlineGridRead(index,local,op.EndsWith("a",StringComparison.Ordinal))&&
                        (storage=="l"||method.IsStatic||slot!=0)){
                        if(op.EndsWith("a",StringComparison.Ordinal))gridReads.Add(index+1);
                        Push(address);
                    }else if(op=="ldloca"&&TransformArrayArgument(index)){
                        UsesTransformJobs=true;
                        Push(address);
                    }else if(storage=="l"&&op=="ldloca"&&LocalGridStore(index,local,address)){
                        // Reserve the stack slot without materializing a ref.
                        height++;
                    }
                    else if(op.EndsWith("a",StringComparison.Ordinal)){
                        string reference="R.ref("+storage+","+n+")";
                        Push(memory?MarkReference(reference,local):reference);
                    }
                    else if(memory&&local.IsByRef&&RawLayout(local.GetElementType(),false) is string byrefLayout)
                        Push("R.pointers.bind("+address+","+byrefLayout+")");
                    else if(storage=="a"&&slot==0&&!method.IsStatic&&method.DeclaringType.IsValueType)Push(address);
                    else Push(storage=="l"&&local==typeof(float)?address:Value(address,local));
                    continue;
                }
                if(Binary.TryGetValue(op,out string token))
                {
                    var right=Pop();
                    var left=Pop();
                    if(memory){Emit("y="+right+";x="+left+";");left="x";right="y";}
                    string expr=Expression(i,token,left,right);
                    if(memory&&(token=="+"||token=="-"||token=="==="||token=="!=="||token=="<"||token==">"||token=="<="||token==">="))
                        expr="((x&&(x.$ptr||x.$ref))||(y&&(y.$ptr||y.$ref))?R.pointers.arithmetic("+Quote(token)+",x,y):("+expr+"))";
                    if(op.StartsWith("b",StringComparison.Ordinal))Emit("if("+expr+"){"+Jump()+"}");
                    else Push(op.StartsWith("c",StringComparison.Ordinal)?"("+expr+"?1:0)":expr);
                    continue;
                }
                if(op=="ldelema"){
                    Emit("y="+Pop()+";");
                    if(ReadReceiver(index,(Type)v)){
                        borrowedFields.Add(index+1);
                        Push("R.element("+Pop()+",y)");
                        continue;
                    }
                    string reference="R.ref("+Pop()+",y,undefined,true)";
                    Push(memory?MarkReference(reference,(Type)v,true):reference);continue;
                }
                if(op.StartsWith("ldelem",StringComparison.Ordinal)){
                    Emit("y="+Pop()+";");
                    Push(NumericLoad((op=="ldelem.ref"?"R.element(":"R.at(")+Pop()+",y)",op));
                    continue;
                }
                if(op=="stelem.ref"){Emit("z="+Pop()+";y="+Pop()+";R.storeReference("+Pop()+",y,z);");continue;}
                if(op.StartsWith("stelem",StringComparison.Ordinal)){Emit("z="+(op=="stelem.r4"||v is Type element&&element==typeof(float)?NumericSlot(Pop(),typeof(float)):Pop())+";y="+Pop()+";R.put("+Pop()+",y,z);");continue;}
                if(op.StartsWith("ldind",StringComparison.Ordinal)||op=="ldobj"){
                    var from=Pop();
                    Push(NumericLoad(memory?"R.pointers.load("+from+","+AccessLayout(op,v,i.input)+")":"R.val(R.get("+from+"))",op));continue;
                }
                if(op.StartsWith("stind",StringComparison.Ordinal)||op=="stobj"){
                    var value=op=="stind.r4"||v is Type target&&target==typeof(float)?NumericSlot(Pop(),typeof(float)):Pop();
                    var to=Pop();
                    Emit(memory?"R.pointers.store("+to+","+AccessLayout(op,v,i.input)+","+value+");":"y="+value+";R.write("+to+",y);");
                    continue;
                }
                if(op.StartsWith("conv.",StringComparison.Ordinal))
                {
                    if(op.StartsWith("conv.ovf.",StringComparison.Ordinal)){
                        UsesInt64=true;
                        Push("R.i64.convert("+Quote(op.Substring(9))+","+Pop()+","+Quote(i.input.ToString())+")");
                        continue;
                    }
                    if(op=="conv.i8"||op=="conv.u8"){
                        if(Floating(i.input))Push("R.i64.fromFloat("+Pop()+","+(op=="conv.u8"?"true":"false")+")");
                        else if(i.input!=NumberKind.I8){
                            var word=Pop();
                            if(i.input==NumberKind.I4&&op=="conv.i8")word="("+word+"|0)";
                            Push("R.i64.from("+word+","+(op=="conv.u8"&&i.input==NumberKind.I4?"true":"false")+")");
                        }
                        continue;
                    }
                    if(i.input==NumberKind.I8&&(op=="conv.r8"||op=="conv.r4"||op=="conv.r.un")){
                        var number="R.i64.value("+Pop()+","+(op=="conv.r.un"?"true":"false")+")";
                        Push(op=="conv.r4"?"f32("+number+")":number);
                        continue;
                    }
                    // Preserve the managed address at the framework entropy
                    // intrinsic. There is no native pointer in the Lens VM.
                    if(op=="conv.u"&&index>0&&il[index-1].code=="ldloca"&&index+2<il.Count&&
                        il[index+2].operand is MethodBase sink&&EntropyCall(sink))continue;
                    if(memory&&(op=="conv.u"||op=="conv.i")){
                        Push("R.pointers.convert("+Pop()+","+System.Runtime.CompilerServices.RuntimeHelpers.OffsetToStringData+")");continue;
                    }
                    if((op=="conv.u"||op=="conv.i")&&index>0&&
                        (il[index-1].code=="ldelema"||il[index-1].code=="ldloca"||il[index-1].code=="ldflda"||
                        il[index-1].code=="ldsflda"||il[index-1].code=="ldarga"))continue;
                    // A cast from uint to int can be a no-op in CIL. Signed
                    // widening consumes the low 32 bits even when the previous
                    // load produced an unsigned JS number. Unsigned widening
                    // has its own conv.r.un, which leaves a floating operand.
                    if(op=="conv.r8"||op=="conv.r4"){
                        var word=Pop();
                        if(i.input==NumberKind.I4)word="("+word+"|0)";
                        Push(op=="conv.r4"?"f32("+word+")":word);
                        continue;
                    }
                    if(op=="conv.r.un"){Push(Pop()+">>>0");continue;}
                    if(Floating(i.input)&&op is "conv.i4" or "conv.u4" or "conv.i2" or "conv.u2" or "conv.i1" or "conv.u1"){
                        bool positive=op=="conv.u4";
                        // The small unsigned targets narrow a signed result,
                        // but a negative floating source first clamps to zero.
                        string x=Pop();
                        if(op is "conv.u1" or "conv.u2")x="Math.max(0,"+x+")";
                        Push("R.fromFloat("+x+(positive?",true)":")"));
                        if(op is "conv.i4" or "conv.u4")continue;
                    }
                    if(op=="conv.i4"||op=="conv.i") Push(Pop()+"|0");
                    else if(op=="conv.u4"||op=="conv.u")Push(Pop()+">>>0");
                    else if(op=="conv.i1")Push("("+Pop()+"<<24)>>24");
                    else if(op=="conv.i2")Push("("+Pop()+"<<16)>>16");
                    else if(op=="conv.u1")Push(Pop()+"&255");
                    else if(op=="conv.u2")Push(Pop()+"&65535");
                    else throw new NotSupportedException(op);
                    continue;
                }
                switch(op)
                {
                    case "sizeof":Push(ManagedSize((Type)v).ToString(CultureInfo.InvariantCulture));break;
                    case "localloc":Push("R.pointers.stack("+Pop()+")");break;
                    case "cpblk":case "initblk":
                        Emit("z="+Pop()+";y="+Pop()+";R.pointers.utility("+Quote(op=="cpblk"?"MemCpy":"MemSet")+",["+Pop()+",y,z]);");
                        break;
                    case "unaligned.":break;
                    case "ldftn":case "ldvirtftn":
                        var function=(MethodInfo)v;
                        functionPointers.Add((MethodInfo)PlayerMethod(function));
                        var receiverPointer=op=="ldvirtftn"?Pop():"null";
                        Push(Target(function,receiverPointer,op=="ldvirtftn"));break;
                    case "ldstr":{
                        var text=(string)v;
                        // URP supplies the absolute project path to graph methods
                        // via CallerFilePath. Keep only the source filename for
                        // diagnostics, without rewriting game string literals.
                        if(text.Length>0&&CallerPath(il,index)&&Path.IsPathRooted(text))
                            text=Path.GetFileName(text);
                        if(text.IndexOf("<MetaAimHand>",StringComparison.OrdinalIgnoreCase)>=0)UsesAimDevice=true;
                        if(!LiteralStyles&&(text.IndexOf("<b>",StringComparison.OrdinalIgnoreCase)>=0||
                            text.IndexOf("<i>",StringComparison.OrdinalIgnoreCase)>=0))LiteralStyles=true;
                        if(LiteralLetters.Count<1024)
                            foreach(char c in text)if(c>=127&&!char.IsSurrogate(c)&&LiteralLetters.Count<1024)LiteralLetters.Add(c);
                        stringLiterals.Add(text);
                        Push(Quote(text));break;
                    }
                    case "ldnull":Push("null");break;
                    case "dup":Push("R.val("+Slot(height-1)+")");break;
                    case "pop":Pop();break;
                    case "neg":Push(i.input==NumberKind.I8?"R.i64.neg("+Pop()+")":i.input==NumberKind.I4?"(-"+Pop()+")|0":"-"+Pop());break;
                    case "not":Push(i.input==NumberKind.I8?"R.i64.op(\"xor\","+Pop()+",-1)":"~"+Pop());break;
                    case "leave":{
                        if(flow!=null){Emit(Jump());break;}
                        int dest=(int)v;
                        foreach(var handler in catches.Where(c=>c.Flags==ExceptionHandlingClauseOptions.Finally&&
                            Protects(c,i.offset)&&!Protects(c,(int)v)).OrderByDescending(c=>c.TryLength)){
                            Emit("h"+handler.HandlerOffset+"="+dest+";");
                            dest=handler.HandlerOffset;
                        }
                        Emit("p="+dest+";continue;");
                        break;
                    }
                    case "endfinally":{
                        string branch="h"+Handler(i.offset,ExceptionHandlingClauseOptions.Finally,ExceptionHandlingClauseOptions.Fault);
                        Emit("if(typeof "+branch+"!=='number')throw "+branch+";p="+branch+";continue;");
                        break;
                    }
                    case "endfilter":Emit("return R.truth("+Pop()+");");break;
                    case "rethrow":Emit("throw h"+Handler(i.offset,ExceptionHandlingClauseOptions.Clause,ExceptionHandlingClauseOptions.Filter)+";");break;
                    case "br":Emit(Jump());break;
                    case "brtrue":case "brfalse":{
                        var condition=Pop();
                        // I4 covers integers, comparisons and managed bool.
                        // Object references (including the empty string) and
                        // non-finite floats still require CLI truth testing.
                        if(i.input!=NumberKind.I4)condition=flow==null?"R.truth("+condition+")":
                            "("+condition+"!=null&&"+condition+"!==0&&"+condition+"!==false)";
                        Emit("if("+(op=="brfalse"?"!":"")+condition+"){"+Jump()+"}");
                        break;
                    }
                    case "switch":Emit("x=["+string.Join(",",(int[])v)+"]["+Pop()+"];if(x!==undefined){p=x;continue;}");break;
                    case "ldlen":Push("R.length("+Pop()+")");break;
                    case "newarr":{
                        var elementType=(Type)v;
                        var numeric=elementType.IsEnum?Enum.GetUnderlyingType(elementType):elementType;
                        string tag=numeric==typeof(int)?",1":numeric==typeof(uint)?",2":"";
                        Push(TypeTag(elementType.MakeArrayType(),"R.array("+Pop()+","+Default(elementType)+tag+")"));break;
                    }
                    case "box":case "unbox":case "unbox.any":case "castclass":case "isinst":
                        Push(ValueContract(op,(Type)v,Pop()));break;
                    case "initobj":Emit((memory?"R.pointers.store("+Pop()+","+AccessLayout(op,v):"R.write("+Pop())+","+Default((Type)v)+");");break;
                    case "ldtoken":
                        if(v is Type type){RequestQuery(type);if(type.IsClass)RequireVolumeProgram(type);nativeLiterals.Add(type);Push(Quote(RuntimeKey(type)));}
                        else if(v is MethodBase methodToken)Push(MethodToken(methodToken));
                        else if(v is FieldInfo fieldToken&&(fieldToken.Attributes&FieldAttributes.HasFieldRVA)==0){
                            var definition=PlayerType(fieldToken.DeclaringType);
                            var retained=DeclaredField(fieldToken,definition);
                            typeLiterals.Add(definition);
                            IndexSignature(retained.FieldType);
                            NoteDeclaration(retained,"field");
                            Push("({$type:'System.RuntimeFieldHandle',$struct:true,owner:"+Quote(Descriptor(definition))+
                                ",token:"+retained.MetadataToken+"})");
                        }else Push(ArrayLiteral(il,index));
                        break;
                    case "ldfld":case "stfld":case "ldflda":case "ldsfld":case "stsfld":case "ldsflda":
                        var field=(FieldInfo)v;
                        IndexSignature(field.FieldType);
                        NoteDeclaration(field,"field");
                        Emit(UsageSite(field));
                        if((field.Attributes&FieldAttributes.HasFieldRVA)!=0&&(op=="ldsflda"||op=="ldsfld")){
                            var location=ConstantAddress(field);
                            Push(op=="ldsflda"?location:"R.pointers.load("+location+","+RawLayout(field.FieldType)+")");
                            break;
                        }
                        if(op=="ldfld"&&field.DeclaringType==typeof(string)&&field.Name=="_firstChar"){
                            Push("("+Pop()+".charCodeAt(0)|0)");break;
                        }
                        var key=field.IsStatic?TypeKey(field.DeclaringType)+"."+field.Name:ValueMember(field);
                        if(op=="ldsfld"&&field.Name is "s_GlobalDefaultButtonPressPoint" or "s_GlobalDefaultButtonReleaseThreshold"&&
                            EditorType(field.DeclaringType)==typeof(UnityEngine.InputSystem.Controls.ButtonControl)){
                            UsesInput=true;
                            Push("R.actions.settings."+(field.Name.EndsWith("PressPoint",StringComparison.Ordinal)?"defaultButtonPressPoint":"buttonReleaseThreshold"));break;
                        }
                        if(field.IsStatic&&(op=="ldsfld"||op=="ldsflda")&&TypeKey(field.DeclaringType)=="XR.CommonUsages"){
                            // Unity's native usage names are case-sensitive and can differ
                            // from their C# field names. Preserve the installed XR module.
                            RequireDevices();
                            var valueType=field.FieldType.GetGenericArguments()[0];
                            string usageName=(string)field.FieldType.GetProperty("name").GetValue(field.GetValue(null));
                            string usage="R.xrDevices.usage("+Quote(usageName)+","+Quote(TypeKey(valueType))+")";
                            Push(op=="ldsflda"?"R.ref(["+usage+"],0)":usage);break;
                        }
                        if(op=="ldsfld"&&field.DeclaringType==typeof(UnityEngine.Display)&&field.Name=="displays"){
                            Push("R.screen.displays");break;
                        }
                        if(op=="ldsfld"&&field.DeclaringType==typeof(Mathf)&&field.Name=="Epsilon"){
                            Push(Mathf.Epsilon.ToString("R",CultureInfo.InvariantCulture));break;
                        }
                        if(field.IsStatic&&(op=="ldsfld"||op=="ldsflda")&&DateType(field.DeclaringType)){
                            if(field.Name!="MinValue"&&field.Name!="MaxValue"&&field.Name!="UnixEpoch")
                                throw new NotSupportedException("Unsupported clock constant "+field.Name);
                            UsesCivilTime=UsesInt64=UsesScheduling=true;
                            string stamp="R.civil.constant("+Quote(TypeKey(field.DeclaringType))+","+Quote(field.Name)+")";
                            Push(op=="ldsflda"?"R.ref(["+stamp+"],0)":stamp);break;
                        }
                        if(field.IsStatic&&(op=="ldsfld"||op=="ldsflda")&&
                           field.DeclaringType==typeof(Type)&&field.Name=="EmptyTypes"){
                            UsesValueContracts=true;
                            const string list="(R.emptyTypes??=R.boxes.tag([],'System.Type[]'))";
                            Push(op=="ldsflda"?"("+list+",R.ref(R,'emptyTypes'))":list);break;
                        }
                        if(field.IsStatic&&(op=="ldsfld"||op=="ldsflda")&&(
                           field.DeclaringType==typeof(System.Text.RegularExpressions.Regex)&&field.Name=="InfiniteMatchTimeout"||
                           field.DeclaringType==typeof(System.Threading.Timeout)&&field.Name=="InfiniteTimeSpan")){
                            if(field.DeclaringType==typeof(System.Text.RegularExpressions.Regex))RequireRegex();
                            UsesScheduling=UsesInt64=true;
                            var infinite="R.scheduling.span(-10000)";
                            Push(op=="ldsflda"?"R.ref(["+infinite+"],0)":infinite);break;
                        }
                        if(field.IsStatic&&(op=="ldsfld"||op=="ldsflda")&&field.DeclaringType==typeof(TimeSpan)&&
                            (field.Name=="Zero"||field.Name=="MinValue"||field.Name=="MaxValue")){
                            UsesScheduling=UsesInt64=true;
                            string span="R.scheduling.span("+ (field.Name=="Zero"?"0":field.Name=="MaxValue"?
                                "R.i64.make(4294967295,2147483647)":"R.i64.make(0,-2147483648)")+")";
                            Push(op=="ldsflda"?"R.ref(["+span+"],0)":span);break;
                        }
                        if(field.IsStatic&&(op=="ldsfld"||op=="ldsflda")&&field.DeclaringType==typeof(System.Diagnostics.Stopwatch)&&
                            (field.Name=="Frequency"||field.Name=="IsHighResolution")){
                            string value=field.Name=="Frequency"?"10000000":"1";
                            Push(op=="ldsflda"?"R.ref(["+value+"],0)":value);break;
                        }
                        if(field.IsStatic&&(op=="ldsfld"||op=="ldsflda")&&field.DeclaringType==typeof(decimal)){
                            UsesDecimal=UsesInt64=true;
                            string money="R.decimal.constant("+Quote(field.Name)+")";
                            Push(op=="ldsflda"?"R.ref(["+money+"],0)":money);break;
                        }
                        if(field.IsStatic&&(op=="ldsfld"||op=="ldsflda")&&NumericData(field.DeclaringType)&&(field.Name=="zero"||field.Name=="identity")){
                            UsesNumerics=true;
                            string value="R.numerics.zero("+Quote(field.DeclaringType.Name)+","+(field.Name=="identity"?"true":"false")+")";
                            Push(op=="ldsflda"?"R.ref(["+value+"],0)":value);break;
                        }
                        if(field.IsStatic&&field.DeclaringType==typeof(Guid)&&field.Name=="Empty"&&(op=="ldsfld"||op=="ldsflda")){
                            UsesGuid=true;
                            Push(op=="ldsflda"?"R.ref([R.guids.value()],0)":"R.guids.value()");break;
                        }
                        if(field.IsStatic&&(field.DeclaringType==typeof(UnityEngine.UIElements.PointerType)||
                            field.DeclaringType==typeof(UnityEngine.UIElements.PointerId))&&(op=="ldsfld"||op=="ldsflda")&&
                            (field.FieldType==typeof(string)||field.FieldType==typeof(int))&&field.IsPublic&&field.IsInitOnly){
                            var value=JsonConvert.SerializeObject(field.GetValue(null));
                            Push(op=="ldsflda"?"R.ref(["+value+"],0)":value);break;
                        }
                        if(field.IsStatic&&field.DeclaringType?.FullName=="UnityEngine.UIElements.UniqueStyleString"&&
                            field.Name is "Null" or "Empty"&&(op=="ldsfld"||op=="ldsflda")){
                            UsesToolkit=true;
                            string literal=field.Name=="Null"?"null":"\"\"";
                            string styleKey="R.toolkit.styleKey("+literal+")";
                            Push(op=="ldsflda"?"R.ref(["+styleKey+"],0)":styleKey);break;
                        }
                        if(field.IsStatic&&field.DeclaringType==typeof(UnityEngine.UIElements.BindingId)&&
                           field.Name=="Invalid"&&(op=="ldsfld"||op=="ldsflda")){
                            RequirePanelData();
                            const string empty="R.zero(\"UIElements.BindingId\")";
                            Push(op=="ldsflda"?"R.ref(["+empty+"],0)":empty);break;
                        }
                        if(field.IsStatic&&field.DeclaringType==typeof(UnityEngine.UIElements.Vertex)&&
                           field.Name=="nearZ"&&(op=="ldsfld"||op=="ldsflda")){
                            var z=UnityEngine.UIElements.Vertex.nearZ.ToString("R",CultureInfo.InvariantCulture);
                            Push(op=="ldsflda"?"R.ref(["+z+"],0)":z);break;
                        }
                        if(field.IsStatic&&field.DeclaringType==typeof(UnityEngine.Rendering.RasterState)&&
                           field.Name=="defaultValue"&&(op=="ldsfld"||op=="ldsflda")){
                            EnableFeatures();
                            const string raster="R.features.call('Rendering.RasterState','get_defaultValue',null,[])";
                            Push(op=="ldsflda"?"R.ref(["+raster+"],0)":raster);break;
                        }
                        if(field.IsStatic&&field.DeclaringType==typeof(UnityEngine.Rendering.ShaderTagId)&&
                            field.Name=="none"&&(op=="ldsfld"||op=="ldsflda")){
                            const string emptyTag="({$struct:true,$type:'Rendering.ShaderTagId',name:''})";
                            Push(op=="ldsflda"?"R.ref(["+emptyTag+"],0)":emptyTag);break;
                        }
                        if(field.IsStatic&&field.DeclaringType==typeof(UIVertex)&&(op=="ldsfld"||op=="ldsflda")){
                            UsesGraphicMeshes=true;
                            var member=field.Name switch{
                                "simpleVert"=>"R.graphicMeshes.simple()",
                                "s_DefaultColor"=>"R.color(255,255,255,255)",
                                "s_DefaultTangent"=>"R.q(1,0,0,-1)",
                                _=>throw new NotSupportedException("Static UIVertex field "+field.Name)
                            };
                            Push(op=="ldsflda"?"R.ref(["+member+"],0)":member);break;
                        }
                        if(field.IsStatic&&(field.DeclaringType==typeof(IntPtr)||field.DeclaringType==typeof(UIntPtr))&&
                            field.Name=="Zero"&&(op=="ldsfld"||op=="ldsflda")){
                            Push(op=="ldsflda"?"R.ref([0],0)":"0");break;
                        }
                        if(field.IsStatic&&(op=="ldsfld"||op=="ldsflda")&&
                            TypeKey(field.DeclaringType)=="Unity.Collections.AllocatorManager"&&CollectionsModule(field.DeclaringType)){
                            string handle=field.Name switch{
                                "Invalid"=>"0","None"=>"1","Temp"=>"2","TempJob"=>"3","Persistent"=>"4",
                                _=>throw new NotSupportedException("Only built-in game allocators can be used on a Lens.")
                            };
                            Push(op=="ldsflda"?"R.ref(["+handle+"],0)":handle);break;
                        }
                        if(field.IsStatic&&field.DeclaringType.Assembly==typeof(Array).Assembly&&field.DeclaringType.IsGenericType&&
                            field.DeclaringType.GetGenericTypeDefinition().FullName=="System.EmptyArray`1"&&field.Name=="Value"&&op=="ldsfld"){
                            var item=field.DeclaringType.GetGenericArguments()[0];
                            Push(TypeTag(item.MakeArrayType(),"R.call(\"System.Array\",\"Empty\",null,[],"+Quote(TypeKey(item))+")"));
                            break;
                        }
                        if(field.IsStatic&&field.IsInitOnly&&field.Name=="Options"&&field.DeclaringType.FullName=="Unity.Burst.BurstCompiler"&&
                           field.FieldType.FullName=="Unity.Burst.BurstCompilerOptions"&&(op=="ldsfld"||op=="ldsflda")&&
                           ModuleName(field.DeclaringType.Assembly) is "Unity.Burst" or "UnityEngine.BurstModule"){
                            // Burst's startup code reads a global options object even on
                            // targets that execute the original managed code exclusively.
                            const string options="(R.burstOptions||(R.burstOptions={$type:'Unity.Burst.BurstCompilerOptions',EnableBurstSafetyChecks:1}))";
                            Push(op=="ldsflda"?"("+options+",R.ref(R,'burstOptions'))":options);
                            break;
                        }
                        // UI Toolkit exposes USS selectors, element names and
                        // related constants as static readonly strings. Resolve
                        // the public engine fields, never a game initializer.
                        if(field.IsStatic&&field.IsPublic&&field.IsInitOnly&&field.FieldType==typeof(string)&&
                            (op=="ldsfld"||op=="ldsflda")&&(field.DeclaringType==typeof(Uri)||
                            field.DeclaringType.Namespace=="UnityEngine.UIElements"&&
                            ModuleName(field.DeclaringType.Assembly)=="UnityEngine.UIElementsModule")){
                            var value=JsonConvert.SerializeObject(field.GetValue(null));
                            Push(op=="ldsflda"?"R.ref(["+value+"],0)":value);break;
                        }
                        if(field.DeclaringType==typeof(GUIContent)&&field.Name=="k_ZeroWidthSpace"&&field.IsStatic&&op=="ldsfld"){
                            Push(Quote("\u200b"));break;
                        }
                        if(field.IsStatic&&field.DeclaringType==typeof(string)&&field.Name=="Empty"&&(op=="ldsfld"||op=="ldsflda")){
                            Push(op=="ldsflda"?"R.ref(["+Quote("")+"],0)":Quote(""));break;
                        }
                        if(field.IsStatic)
                        {
                            if(field.DeclaringType==typeof(UnityEngine.AI.NavMesh)&&field.Name=="onPreUpdate")RequireNavMesh();
                            else if(field.DeclaringType.FullName=="UnityEngine.TextCore.NativeRichTextAssetRegistry"&&
                                field.Name.StartsWith("external",StringComparison.Ordinal)&&typeof(Delegate).IsAssignableFrom(field.FieldType))RequireTextCore();
                            else{
                                if(!Compiles(field.DeclaringType)&&!TimelineClipType(field.DeclaringType)&&field.DeclaringType!=typeof(File)&&
                                   !providerState.Contains(field.DeclaringType)&&!EngineServiceField(field))
                                    throw new NotSupportedException("Static field "+key);
                                if(field.DeclaringType!=typeof(Input))EnsureInitializer(field.DeclaringType);
                                if(field.DeclaringType!=typeof(Input)&&field.DeclaringType.TypeInitializer!=null&&
                                   (method.Name!=".cctor"||method.DeclaringType!=field.DeclaringType))
                                    Emit("R.initialize("+Quote(TypeKey(field.DeclaringType))+");");
                            }
                            // Struct refs must point to a fresh default value, never a
                            // numeric placeholder. R.ref installs the default on demand.
                            if(staticFields[key]==null&&(!field.FieldType.IsValueType||field.FieldType.IsPrimitive||field.FieldType.IsEnum))
                                staticFields[key]=field.FieldType.IsValueType?new JValue(0):JValue.CreateNull();
                        }
                        bool storing=op.StartsWith("st",StringComparison.Ordinal);
                        string assigned=storing?Pop():null;
                        string owner=field.IsStatic?null:Pop();
                        // Explicit layout can alias fields even in entirely
                        // safe C#. Use the same checked, byte-backed receiver
                        // as NativeArray and ref access for these values.
                        var declaring=field.DeclaringType;
                        if(!field.IsStatic&&TypeKey(declaring)=="Unity.Collections.AllocatorManager+AllocatorHandle"&&CollectionsModule(declaring)&&
                            field.Name is "Index" or "Version"){
                            UsesBuffers=true;
                            string half=field.Name=="Index"?"0":"16";
                            if(op=="ldfld")Push("((R.get("+owner+")>>>"+half+")&65535)");
                            else{
                                string addr="R.buffers.half("+owner+","+half+")";
                                if(storing)Emit("R.write("+addr+","+assigned+");");
                                else Push(addr);
                            }
                            break;
                        }
                        var explicitValue=!field.IsStatic&&declaring.IsValueType&&declaring.IsExplicitLayout&&Compiles(declaring);
                        var raw=explicitValue?RawLayout(declaring):memory&&!field.IsStatic&&declaring.IsValueType?RawLayout(declaring,false):null;
                        if(explicitValue){
                            EnableAddresses();
                            if(aliasLayouts.ContainsKey(declaring)){
                                // CLR field tokens, rather than a synthesized object
                                // with every possible view, select the active lane.
                                TrackValue(field.FieldType);
                                Observe(field.FieldType);
                                var offset=Unity.Collections.LowLevel.Unsafe.UnsafeUtility.GetFieldOffset(field);
                                var address="R.pointers.alias("+owner+","+raw+","+offset+")";
                                var layout=RawLayout(field.FieldType);
                                if(storing)Emit("R.pointers.store("+address+","+layout+","+NumericSlot(assigned,field.FieldType)+");");
                                else if(op=="ldflda")Push("R.pointers.reference("+address+","+layout+")");
                                else Push("R.pointers.load("+address+","+layout+")");
                                break;
                            }
                        }
                        bool localStatic=field.IsStatic&&field.IsDefined(typeof(ThreadStaticAttribute),false);
                        if(localStatic)UsesScheduling=true;
                        string receiver=localStatic?"R.scheduling.thread.fields":field.IsStatic?"R.statics":raw!=null?"R.pointers.receiver("+owner+","+raw+(op=="ldflda"?",true":"")+")":
                            field.DeclaringType.IsValueType&&!borrowedFields.Contains(index)?"R.get("+owner+")":owner;
                        // Managed script instances and static fields are created
                        // with a null prototype. Read only this storage directly
                        // even in large methods that require the dispatch loop.
                        // Keep host values, pointers and exception objects on
                        // checked accessors. Slot expressions have no side effects.
                        bool ownField=!memory&&(field.IsStatic||
                            scripts.Contains(field.DeclaringType.Assembly)&&field.DeclaringType.IsClass&&
                            !typeof(Exception).IsAssignableFrom(field.DeclaringType)&&
                            !typeof(Delegate).IsAssignableFrom(field.DeclaringType)&&
                            !field.DeclaringType.IsArray&&field.DeclaringType!=typeof(string));
                        if(storing){
                            int width=VectorWidth(field.FieldType);
                            string slot=receiver+","+Quote(key)+","+NumericSlot(assigned,field.FieldType);
                            // stfld and stsfld know the destination type. Evaluate the
                            // receiver and value once, then check the receiver for null.
                            if(width!=0)Emit("R.setVector("+slot+","+width+");");
                            else if(ownField&&!NeedsCopy(field.FieldType)){
                                if(!field.IsStatic)Emit("if("+receiver+"==null)R.nullCall();");
                                Emit(receiver+"["+Quote(key)+"]="+NumericSlot(assigned,field.FieldType)+";");
                            }
                            else if(!memory&&raw==null&&!NeedsCopy(field.FieldType))Emit("R.setMember("+slot+");");
                            else Emit("R.set("+slot+");");
                        }
                        else if(op.EndsWith("a",StringComparison.Ordinal)){
                            if(InlineGridRead(index,field.FieldType,true)){
                                gridReads.Add(index+1);
                                TrackValue(field.FieldType);
                                Observe(field.FieldType);
                                string access="R.structField("+receiver+","+Quote(key)+","+Quote(TypeKey(field.FieldType))+")";
                                if(ownField)access="("+receiver+"?.["+Quote(key)+"]??"+access+")";
                                Push(access);
                                break;
                            }
                            // ldflda must initialize a missing field exactly once. Building
                            // its zero value eagerly on each access can allocate an entire
                            // aggregate per iteration (e.g. fixed lists of records).
                            // Evaluate the receiver once, including packed pointer views.
                            string fallback=Default(field.FieldType);
                            if(ReadReceiver(index,field.FieldType)){
                                borrowedFields.Add(index+1);
                                string access="x["+Quote(key)+"]";
                                Push("(x="+receiver+",x==null?R.nullCall():R.own(x,"+Quote(key)+")?"+
                                    access+":("+access+"="+fallback+"))");
                                break;
                            }
                            var reference=field.FieldType.IsValueType&&NeedsCopy(field.FieldType)?
                                "R.ref(x="+receiver+","+Quote(key)+",x!=null&&R.own(x,"+Quote(key)+")?void 0:"+fallback+")":
                                "R.ref("+receiver+","+Quote(key)+","+fallback+")";
                            Push(memory?MarkReference(reference,field.FieldType):reference);
                        }
                        else {
                            string zero=Default(field.FieldType);
                            bool cloneField=NeedsCopy(field.FieldType);
                            int width=VectorWidth(field.FieldType);
                            string read=width!=0?"R.vectorField("+receiver+","+Quote(key)+","+width+")":
                                ownField&&!cloneField?
                                "("+receiver+"==null?R.nullCall():("+receiver+"["+Quote(key)+"]??"+zero+"))":
                                (cloneField?"R.field(":"R.member(")+receiver+","+Quote(key)+","+zero+")";
                            if(!memory&&width==0&&raw==null&&cloneField&&zero!="null"){
                                // Computing the default first would recursively
                                // initialize a second record even on a hit.
                                string access="x["+Quote(key)+"]";
                                string use="R.val("+access+")";
                                if(ReadReceiver(index,field.FieldType)){
                                    borrowedFields.Add(index+1);
                                    use=access;
                                }
                                read="(x="+receiver+",x==null?R.nullCall():R.own(x,"+Quote(key)+")?"+use+":"+zero+")";
                            }
                            Push(field.FieldType==typeof(float)?NumericSlot(read,field.FieldType):read);
                        }
                        break;
                    case "call":case "callvirt":case "newobj":
                        var callee=(MethodBase)v;
                        translating=callee;
                        int count=callee.GetParameters().Length;
                        InputCall(callee,index>0&&!targets.Contains(i.offset)?il[index-1]:null);
                        FactoryCall(il,index,callee,method,body,targets);
                        if(index>0&&(callee.DeclaringType==typeof(Shader)&&callee.Name=="Find"||
                           callee.DeclaringType==typeof(ResourcesAPI)&&callee.Name=="FindShaderByName"))
                            ShaderLookup(il[index-1]);
                        if(index>0&&callee.DeclaringType==typeof(Camera)&&
                            (callee.Name=="RenderWithShader"||callee.Name=="SetReplacementShader")&&
                            il[index-1].code=="ldstr"&&il[index-1].operand is string replacementTag&&replacementTag.Length!=0)
                            ReplacementTags.Add(replacementTag);
                        if(index>0&&callee.DeclaringType==typeof(UnityEngine.Rendering.ShaderTagId)&&
                            il[index-1].code=="ldstr"&&il[index-1].operand is string tagName&&tagName.Length!=0)
                            ReplacementTags.Add(tagName);
                        CultureCall(il,index,callee);
                        if(index>0&&callee.DeclaringType==typeof(TextMesh)&&callee.Name=="set_fontSize"&&
                            il[index-1].code.StartsWith("ldc.i4",StringComparison.Ordinal)&&il[index-1].operand!=null){
                            int points=Convert.ToInt32(il[index-1].operand);
                            if(points>0&&points<=512)LiteralSizes.Add(points);
                        }
                        AddressCall(callee,il,index,targets,method,body);
                        if(callee.DeclaringType==typeof(RenderTexture)&&callee.IsConstructor&&
                            !FixedSurface(il,index,callee,targets))ReviewTargets=true;
                        if(callee.DeclaringType==typeof(GameObject)&&callee.Name=="CreatePrimitive")
                            PrimitiveCall(index>0?il[index-1]:null,targets.Contains(i.offset));
                        if(callee.DeclaringType==typeof(Resources)&&callee.Name=="GetBuiltinResource"){
                            if(callee.IsGenericMethod&&callee.GetGenericArguments()[0]!=typeof(Font)||
                                index>0&&il[index-1].code=="ldstr"&&il[index-1].operand as string!="LegacyRuntime.ttf")
                                throw new NotSupportedException("Use Resources.GetBuiltinResource<Font>(\"LegacyRuntime.ttf\") or a serialized Font reference.");
                            LegacyFont=true;
                        }
                        if((callee.Name=="Load"||callee.Name=="LoadAll"||callee.Name=="LoadAsync")&&
                            (callee.DeclaringType==typeof(Resources)||ResourceProviderMethod(callee))&&
                            method.DeclaringType!=typeof(Resources)&&method.DeclaringType!=typeof(ResourceRequest))
                        {
                            ResourceCall(method,body,il,index,targets,callee);
                        }
                        if(callee.DeclaringType==typeof(MonoBehaviour)&&(callee.Name=="Invoke"||callee.Name=="InvokeRepeating"||
                           callee.Name=="StartCoroutine"&&callee.GetParameters()[0].ParameterType==typeof(string))){
                            var literal=il.Take(index).LastOrDefault(prior=>prior.height==i.height-count);
                            if(callee.Name=="StartCoroutine"){
                                // Branches can select a different name even if
                                // the last instruction at this stack depth is ldstr.
                                var routineName=literal?.code=="ldstr"&&!targets.Any(offset=>offset>literal.offset&&offset<=i.offset)
                                    ?literal.operand as string:null;
                                RoutineTarget(routineName);
                            }else{
                                if(literal?.operand is not string message)throw new NotSupportedException("Use a literal method name or nameof.");
                                Message(message);
                            }
                        }
                        bool ctor=op=="newobj";
                        var args=new string[count];
                        // Keep Single arguments at their declared precision on
                        // entry, including direct native and generated calls.
                        var parameterTypes=callee.GetParameters();
                        for(int j=count-1;j>=0;j--){
                            string arg=Pop();
                            args[j]=parameterTypes[j].ParameterType==typeof(float)?NumericSlot(arg,typeof(float)):arg;
                        }
                        var self=callee.IsStatic||ctor?"null":Pop();
                        // The CLI permits a T* as the address of 'this' or a
                        // ref argument. Calls on *p do not emit ldobj first.
                        // A typed lvalue is necessary even for scalar methods
                        // such as CompareTo, and preserves stores in mutators.
                        if(memory){
                            var instance=index>0&&il[index-1].code=="constrained."?il[index-1].operand as Type:callee.DeclaringType;
                            if(!callee.IsStatic&&!ctor&&instance?.IsValueType==true&&RawLayout(instance,false) is string layout)
                                self="R.pointers.argument("+self+","+layout+")";
                            for(int j=0;j<count;j++){
                                var p=parameterTypes[j].ParameterType;
                                if(p.IsByRef&&RawLayout(p.GetElementType(),false) is string shape)
                                    args[j]="R.pointers.argument("+args[j]+","+shape+")";
                            }
                        }
                        // callvirt checks its receiver even when the selected
                        // body is nonvirtual and never reads 'this'. Check it
                        // after all arguments have been evaluated, before
                        // entering either managed code or a host binding.
                        if(op=="callvirt"&&!callee.IsStatic&&!callee.DeclaringType.IsValueType&&
                            !(index>0&&il[index-1].code=="constrained."&&il[index-1].operand is Type receiverType&&
                                Nullable.GetUnderlyingType(receiverType)!=null)){
                            var value=index>0&&il[index-1].code=="constrained."?"R.get("+self+")":self;
                            Emit("if("+value+"==null)R.nullCall();");
                        }
                        string call;
                        var destination=callee;
                        // Constrained value-type calls retain the declaring enum even when
                        // the selected method lives on System.Object.
                        if(callee.Name=="MarshalNotNull"&&count==1&&callee.IsStatic&&
                           callee.DeclaringType==typeof(UnityEngine.Object).GetNestedType("MarshalledUnityObject",BindingFlags.NonPublic|BindingFlags.Public)&&
                           method.DeclaringType.FullName=="UnityEngine.TextCore.Text.FontAsset"&&FontProgram(method.DeclaringType)&&
                           method.Name is "EnsureNativeFontAssetIsCreated" or "DestroyNativeFontAsset")
                            // The next native call takes the owner as an opaque
                            // identity. Never expose a raw object pointer to IL.
                            call=args[0];
                        else if(callee.Name=="ToString"&&count==0&&index>0&&il[index-1].code=="constrained."&&
                           il[index-1].operand is Type enumType&&enumType.IsEnum){
                            string enumKey=EnumTable(enumType);
                            call="R.enumName("+Quote(enumKey)+","+self+")";
                        }
                        else if(op=="callvirt"&&index>0&&il[index-1].code=="constrained."&&
                            il[index-1].operand is Type enumReceiver&&enumReceiver.IsEnum&&
                            (callee.DeclaringType==typeof(Enum)||callee.DeclaringType==typeof(object))){
                            string box=ValueContract("box",enumReceiver,"R.get("+self+")");
                            call=TranslateCall(callee,false,box,args,false);
                        }
                        else if((callee.Name=="ToString"||callee.Name=="GetHashCode")&&count==0&&index>0&&
                            il[index-1].code=="constrained."&&il[index-1].operand is Type numericType&&(
                                NumericData(numericType)||InlineStorage(numericType)||
                                numericType.IsGenericType&&(numericType.GetGenericTypeDefinition()==typeof(Span<>)||
                                    numericType.GetGenericTypeDefinition()==typeof(ReadOnlySpan<>)))&&
                            numericType.GetMethod(callee.Name,Type.EmptyTypes) is MethodInfo impl&&impl.DeclaringType==numericType)
                        {
                            destination=impl;
                            call=TranslateCall(impl,false,self,args,false);
                        }
                        else if(op=="callvirt"&&index>0&&il[index-1].code=="constrained."&&
                            il[index-1].operand is Type constrainedType&&callee is MethodInfo slot&&Constrained(constrainedType,slot) is MethodInfo direct)
                        {
                            // A value type is sealed. A constrained call on it
                            // executes this exact implementation, even for an
                            // Object slot. Charge the binding actually called.
                            if(constrainedType.IsValueType)destination=direct;
                            call=TranslateCall(direct,false,constrainedType.IsValueType?self:"R.get("+self+")",args,!constrainedType.IsValueType);
                        }
                        else if(op=="callvirt"&&index>0&&il[index-1].code=="constrained."&&
                            il[index-1].operand is Type record&&callee.DeclaringType==typeof(object)&&
                            (callee.Name is "Equals" or "GetHashCode")&&ValueTypeDefault(record,callee.Name)){
                            // A constrained call without an override boxes a copy before
                            // invoking ValueType, including host structs stored without a tag.
                            string box=ValueContract("box",record,"R.get("+self+")");
                            call=TranslateCall(callee,false,box,args,false);
                        }
                        else try {
                            if(op=="call"&&callee.IsPrivate&&callee.IsStatic&&!callee.IsConstructor){
                                var prior=directImportCall;
                                var previousCaller=importCaller;
                                try{
                                    directImportCall=PlayerMethod(callee);
                                    importCaller=HandlesMissingLibrary(catches,il,i.offset)?null:method;
                                    call=TranslateCall(callee,ctor,self,args,op=="callvirt",GeneratedClip(il,index,targets,callee));
                                }
                                finally{directImportCall=prior;importCaller=previousCaller;}
                            }else if(guardedCalls?.Contains(index)==true){
                                var prior=guardedVirtual;
                                try{
                                    guardedVirtual=PlayerMethod(callee) as MethodInfo;
                                    call=TranslateCall(callee,ctor,self,args,true,GeneratedClip(il,index,targets,callee));
                                }finally{guardedVirtual=prior;}
                            }else call=TranslateCall(callee,ctor,self,args,op=="callvirt",GeneratedClip(il,index,targets,callee));
                            if(localGridStores.TryGetValue(index,out string store)){
                                var value=GridValueCall(callee.DeclaringType,callee.Name,true,self,args);
                                if(value==null||call!="R.write("+self+","+value+")")throw new InvalidProgramException("Grid constructor mismatch");
                                call=store+"="+value;
                            }else if(!memory&&index+1<il.Count&&!targets.Contains(il[index+1].offset)&&
                                il[index+1].code.StartsWith("stloc",StringComparison.Ordinal)&&
                                callee is MethodInfo access&&access.Name=="get_Item"&&access.DeclaringType.IsGenericType&&
                                access.DeclaringType.GetGenericTypeDefinition()==typeof(List<>)&&
                                (access.ReturnType==typeof(Vector3Int)||access.ReturnType==typeof(Vector2Int)||access.ReturnType==typeof(RectInt))){
                                // The immediately following local store already snapshots
                                // every component. Retain the managed list's range check.
                                call=call.Replace("R.collections.readList(","R.collections.listElement(");
                            }else if(gridReads.Contains(index)){
                                // Receiver is a value loaded for an immediate getter.
                                call=call.Replace("R.get("+self+")",self);
                            }
                            if(op=="callvirt"&&callee is MethodInfo native)
                                call=NativeVirtual(native,self,args,call);
                        }
                        catch(NotSupportedException ex){
                            // Continue the reachability walk for diagnostics.
                            // The failed report prevents emission of this build.
                            NoteCall(callee,"blocked");
                            report.Error("PS210",method+" IL_"+i.offset.ToString("x4"),TypeKey(method.DeclaringType)+": "+ex.Message);
                            call="void 0";
                        }
                        NoteCall(destination,!LogSink(destination)&&!NativeGuid(destination)&&!NativeFaceCall(destination)&&!IntegerTimeCall(destination)&&!Core2DBuffer(destination)&&(Compiles(destination.DeclaringType)||FileMethod(destination)||EngineBody(destination)||WebBody(destination)||ArchiveBody(destination)||FileInfoBody(destination))&&!VolumeHost(destination)&&!HostStreamMethod(destination)&&
                            !(destination is MethodInfo import&&NativeImport(import))?"managed":"binding");
                        translating=null;
                        if(spatialRead&&!StableSpatialCall(callee,call))spatialRead=false;
                        Emit(UsageSite(destination));
                        int callStart=sb.Length;
                        // Preserve the element type when managed arrays cross an
                        // engine boundary. A covariant return keeps its more
                        // specific runtime type from the original allocation.
                        if(!ctor&&callee is MethodInfo typed&&(typed.ReturnType==typeof(Type)||typed.ReturnType==typeof(Type[]))){
                            UsesValueContracts=true;
                            Push((typed.ReturnType==typeof(Type)?"R.boxes.typeObject(":"R.boxes.typeArray(")+call+")");
                        }
                        else if(!ctor&&callee is MethodInfo returned&&returned.ReturnType.IsArray&&
                            !returned.ReturnType.ContainsGenericParameters&&!returned.ReturnType.GetElementType().IsPointer)
                            Push(TypeTag(returned.ReturnType,call,true));
                        else if(!ctor&&callee is MethodInfo resultMethod&&resultMethod.ReturnType.IsGenericType&&
                            resultMethod.ReturnType.GetGenericTypeDefinition()==typeof(List<>)&&
                            !resultMethod.ReturnType.ContainsGenericParameters)
                            Push(TypeTag(resultMethod.ReturnType,call,true));
                        else if(!ctor && callee is MethodInfo result && result.ReturnType==typeof(float))Push(NumericSlot(call,result.ReturnType));
                        else if(ctor || callee is MethodInfo mi && mi.ReturnType!=typeof(void))Push(call);
                        else Emit(call+";");
                        loader?.Call(sb,callStart,call);
                        break;
                    case "throw":{
                        var thrown=Pop();
                        Emit("if("+thrown+"==null)R.nullCall();throw R.exception("+thrown+");");break;
                    }
                    case "ret":
                        if(method is MethodInfo byref&&byref.ReturnType.IsByRef&&
                            RawLayout(byref.ReturnType.GetElementType(),false) is string targetLayout)
                            Emit("return R.pointers.retype("+Pop()+","+targetLayout+");");
                        else Emit(method is MethodInfo m && m.ReturnType!=typeof(void)?"return "+NumericSlot(Pop(),m.ReturnType)+";":"return;");
                        break;
                    default:throw new NotSupportedException("Unsupported IL "+op+" at IL_"+i.offset.ToString("x4"));
                }
            }
            if(UsesJobs&&LowerJob(method,body,il,targets,memory) is string kernel){
                frameSites.RemoveRange(firstSite,frameSites.Count-firstSite);
                return kernel;
            }
            if(loader!=null&&ids.TryGetValue(method,out int loaderId))loadRoutines[loaderId]=loader;
            if(spatialRead&&ids.TryGetValue(method,out int readId))spatialReads.Add(readId);
            if(flow!=null)return sb.Append(flow.tail).Append("}").ToString();
            if(linear)return sb.Append("}").ToString();
            sb.Append("default:throw Error('Invalid branch '+p);}");
            if(catches.Count>0){
                int caseLength=sb.Length-firstCase;
                Emit("}catch(e){if(!R.catchable(e))throw e;");
                foreach(var c in catches.OrderBy(c=>c.TryLength))
                    Emit("if("+ProtectsPC(c)+
                        (c.Flags==ExceptionHandlingClauseOptions.Clause?MatchesError(c):"")+
                        "){h"+c.HandlerOffset+"=e;"+
                        (c.Flags==ExceptionHandlingClauseOptions.Clause?"r0=e;":"")+"p="+c.HandlerOffset+";continue;}");
                Emit("throw e;}");
                protectedMethods.Add(new ProtectedMethod{start=methodStart,length=sb.Length+2,firstCase=methodStart+firstCase,
                    caseLength=caseLength,slots=size,preamble=before,locals=locals,regions=catches});
            }
            return sb.Append("}}").ToString();
        }
        static bool EntropyCall(MethodBase m)=>m.DeclaringType.Assembly==typeof(object).Assembly&&
            m.DeclaringType.FullName=="Interop"&&m.IsStatic&&m.Name=="GetRandomBytes"&&m.GetParameters().Length==2;
        // Calls here have already passed the ordinary binding, reachability
        // and signature checks. Each operand is an evaluated IL stack slot.
        // The grid coordinates below are signed Int32, including wraparound.
        string NewList(Type type)
        {
            runtimeSources.Add(type);
            UsesValueContracts=true;
            return "R.boxes.list("+Quote(RuntimeKey(type))+")";
        }
        string GridValueCall(Type t,string name,bool ctor,string self,string[] args)
        {
            if(t==typeof(RectInt)){
                if(name==".ctor"&&args.Length==4){
                    string value="({x:"+args[0]+"|0,y:"+args[1]+"|0,width:"+args[2]+"|0,height:"+args[3]+"|0})";
                    return ctor?value:"R.write("+self+","+value+")";
                }
                if(name is "set_x" or "set_y" or "set_width" or "set_height")
                    return "(R.get("+self+")."+name.Substring(4)+"="+args[0]+"|0)";
                if(name is "set_xMin" or "set_yMin" or "set_xMax" or "set_yMax"){
                    string start="x."+name[4],extent=name[4]=='x'?"x.width":"x.height";
                    // A negative extent reverses the endpoints. Unity keeps
                    // the larger endpoint for a Min assignment, but uses the
                    // stored origin for Max. Addition wraps before ordering.
                    string change=name.EndsWith("Min",StringComparison.Ordinal)
                        ?extent+"=(Math.max("+start+",("+start+"+"+extent+")|0)-"+args[0]+")|0,"+start+"="+args[0]+"|0"
                        :extent+"=("+args[0]+"-"+start+")|0";
                    return "(x=R.get("+self+"),"+change+")";
                }
            }
            if(t==typeof(RectInt)&&name.StartsWith("get_",StringComparison.Ordinal)){
                string key=name.Substring(4);
                if(key is "x" or "y" or "width" or "height")return "R.get("+self+")."+key;
                if(key is "xMin" or "yMin" or "xMax" or "yMax"){
                    string axis="x."+key[0],size=key[0]=='x'?"width":"height";
                    string fn=key.EndsWith("Min",StringComparison.Ordinal)?"min":"max";
                    return "(x=R.get("+self+"),Math."+fn+"("+axis+",("+axis+"+x."+size+")|0))";
                }
            }
            if(t==typeof(List<Vector2Int>)||t==typeof(List<Vector3Int>)){
                if(name=="Add"&&args.Length==1)return "R.collections.appendGrid("+self+","+args[0]+","+(t==typeof(List<Vector3Int>)?"true":"false")+")";
                // List<T>.Contains uses the exact equality of these two
                // built-in integer structs. No custom comparer is involved.
                if(name=="Contains"&&args.Length==1)
                    return "R.collections.containsGrid("+self+","+args[0]+","+(t==typeof(List<Vector3Int>)?"true":"false")+")";
            }
            if(t!=typeof(Vector2Int)&&t!=typeof(Vector3Int))return null;
            bool third=t==typeof(Vector3Int);
            string vector=third?"R.v(":"R.v2(";
            if(name is "get_x" or "get_y" or "get_z")return "R.get("+self+")."+name[4];
            if(name=="get_zero")return vector+")";
            if(name=="get_one")return vector+(third?"1,1,1)":"1,1)");
            if(name=="get_right")return vector+"1,0)";
            if(name=="get_left")return vector+"-1,0)";
            if(name=="get_up")return vector+"0,1)";
            if(name=="get_down")return vector+"0,-1)";
            if(name=="get_forward")return vector+"0,0,1)";
            if(name=="get_back")return vector+"0,0,-1)";
            if(name==".ctor"&&args.Length is 2 or 3){
                string value="({x:"+args[0]+"|0,y:"+args[1]+"|0"+(third?",z:"+(args.Length==3?args[2]+"|0":"0"):"")+"})";
                return ctor?value:"R.write("+self+","+value+")";
            }
            if(name is "op_Addition" or "op_Subtraction"){
                string op=name=="op_Addition"?"+":"-";
                string Axis(string k)=>"("+args[0]+"."+k+op+args[1]+"."+k+")|0";
                return "({x:"+Axis("x")+",y:"+Axis("y")+(third?",z:"+Axis("z"):"")+"})";
            }
            return null;
        }

        // Nullable<T> uses null for an empty value. Object virtual calls on
        // the struct still have a receiver, even when boxing would yield null.
        // Resolve the underlying override with its full object signature.
        string NullableOverride(Type value,string name,string self,string[] args)
        {
            var parameters=name=="Equals"?new[]{typeof(object)}:Type.EmptyTypes;
            var slot=typeof(object).GetMethod(name,BindingFlags.Instance|BindingFlags.Public,null,parameters,null);
            var direct=Constrained(value,slot);
            var target=direct==null?ValueContract("box",value,"R.get("+self+")"):self;
            string empty=name=="Equals"?"+("+args[0]+"==null)":name=="ToString"?"\"\"":"0";
            string invoke=TranslateCall(direct??slot,false,target,args,false);
            return "(R.get("+self+")==null?"+empty+":"+invoke+")";
        }

        string TranslateCall(MethodBase m,bool ctor,string self,string[] args,bool dispatch=false,bool generatedClip=false)
        {
            string arguments="["+string.Join(",",args)+"]";
            m=PlayerMethod(m);
            var t=m.DeclaringType;
            var type=TypeKey(t);
            var name=m.Name;
            LinkXRManagement(t,m);
            if(t==typeof(UnityEngine.Object)&&m.IsStatic&&name=="FindObjectFromInstanceID"&&args.Length==1&&
                TypeKey(m.GetParameters()[0].ParameterType)=="EntityId"){
                UsesResourceIndex=UsesFiles=true;
                return "R.resources.call('EntityIdToObject',"+args[0]+")";
            }
            if(type=="TextCore.Text.FontAsset"&&FaceEntry(m) is string faceEntry){
                RequireTextCore();
                return "R.call("+Quote(type)+","+Quote(faceEntry)+",null,"+arguments+")";
            }
            if(type=="UIElements.FilterFunctionDefinitionUtils"&&name=="GetBuiltinDefinition"&&
               ModuleName(t.Assembly)=="UnityEngine.UIElementsModule"&&m.IsStatic&&args.Length==1&&
               TypeKey(m.GetParameters()[0].ParameterType)=="UIElements.FilterFunctionType"){
                UsesToolkit=UsesPanelFilters=true;
                return "R.toolkit.filters.definition("+args[0]+")";
            }
            if(name=="get_Item"&&!m.IsStatic&&m is MethodInfo slotGetter&&args.Length==1&&
               slotGetter.ReturnType.IsByRef&&slotGetter.GetParameters()[0].ParameterType==typeof(int)&&
               PanelSlots(t) is int length&&length>0&&slotGetter.ReturnType.GetElementType()==t.GetGenericArguments()[0]){
                UsesToolkit=true;
                var member=t.GetGenericArguments()[0];
                return "R.toolkit.slot(R.get("+self+"),"+args[0]+","+length+","+Quote(TypeKey(member))+")";
            }
            if(t.Namespace=="UnityEngine.SubsystemsImplementation.Extensions"&&
               t.Assembly==typeof(SubsystemManager).Assembly&&m.IsGenericMethod&&
               name is "GetProvider" or "CreateProxy"){
                var service=m.GetGenericArguments()[0];
                if(Compiles(service)){
                    IncludeImplementation(t);
                    if(name=="CreateProxy")IncludeImplementation(((MethodInfo)m).ReturnType);
                }
            }
            if(providerRoots.Count!=0&&providerRoots.TryGetValue(type,out var accessors)&&
                accessors.TryGetValue(name,out var connect))connect();
            if(Nullable.GetUnderlyingType(t) is Type underlying&&name is "GetHashCode" or "ToString" or "Equals")
                return NullableOverride(underlying,name,self,args);
            if(DiagnosticCall(m,arguments) is string diagnostic)return diagnostic;
            if(TextLayoutCall(m,self,arguments) is string textLayout)return textLayout;
            if(FrameCall(m,self,arguments) is string stackFrame)return stackFrame;
            if(FrameworkCall(m,ctor,self,args) is string framework)return framework;
            // The Device facade simulates a different target in the Editor.
            // Both paths see this player's real host and the same state.
            if(type is "Device.Application" or "Device.SystemInfo" or "Device.Screen")type=type.Substring(7);
            if(type=="SystemInfo"&&name=="get_maxGraphicsBufferSize")UsesInt64=true;
            if(HttpCall(m,self,args) is string http)return http;
            if(t==typeof(Delegate)&&name=="DynamicInvoke"){
                dynamicTypeLookup=UsesValueContracts=queryParameters=true;
                reflectionQueries.Add("Invoke");
                typeRequests.Add("$members");
                typeRequests.Add("IsAssignableFrom");
            }
            if(t==typeof(Delegate)&&name=="get_Method")delegateMetadata=UsesValueContracts=true;
            if(t==typeof(IFormattable)||t==typeof(IConvertible)||t==typeof(IFormatProvider)||t==typeof(ICustomFormatter)){
                UsesNumbers=UsesCivilTime=UsesInt64=UsesScheduling=dateProviders=needsDatePatterns=UsesValueContracts=UsesManagedText=true;
                UsesDecimal=true;
            }
            if(type.StartsWith("Unity.Localization.",StringComparison.Ordinal))RequireLocalization(t);
            if(type=="Unity.Scripting.LifecycleManagement.CodeGen.ClassAutoCleanup"&&name==".ctor"&&
                ModuleName(t.Assembly)=="Unity.Scripting"&&!ctor){
                UsesHost=true;
                var cleanup=t.GetMethod("Cleanup",Instance);
                return "R.host.register("+self+","+VirtualSlot(cleanup)+","+(args.Length==1?"3":args[1])+")";
            }
            if(NativeGuid(m)){
                UsesGuid=true;
                return name switch{
                    "GUIDToHexInternal"=>"R.guids.unityText("+args[0]+")",
                    "HexToGUIDInternal"=>"R.guids.unity("+args[0]+")",
                    _=>"R.guids.createUnity()"
                };
            }
            if(t.Namespace=="Unity.U2D.Physics"&&ModuleName(t.Assembly)=="UnityEngine.PhysicsCore2DModule")
                Core2DCallbacks(t,name);
            if(Core2DBuffer(m)){
                // Engine buffers are returned as owned NativeArrays or as views
                // over transient step data. Do not expose a native pointer.
                UsesCore2D=UsesInt64=UsesBuffers=UsesSpans=UsesValues=true;
                if(name=="FromSpan"||name=="FromNativeArray")
                    return "R.core2D.$input("+args[0]+","+(name=="FromSpan"?"false":"true")+")";
                if(name=="Dispose")return "R.core2D.$dispose("+self+")";
                if(name=="get_isValid"||name=="get_isEmpty")return "(R.get("+self+").m_Size"+(name=="get_isValid"?">0":"===0")+")";
                var element=m.GetGenericArguments()[0];
                if(name=="AsEngineObject")UsesFiles=UsesResourceIndex=true;
                if(name=="As"||name=="AsEngineObject")
                    return "R.core2D.$item("+self+","+args[0]+","+(name=="As"?"null":Quote(TypeKey(element)))+")";
                if(name=="ToNativeArray")
                    return "R.core2D.$array("+(m.IsStatic?args[0]:self)+","+Default(element)+","+Unity.Collections.LowLevel.Unsafe.UnsafeUtility.SizeOf(element)+")";
                return "R.core2D.$view("+self+","+Quote(TypeKey(((MethodInfo)m).ReturnType))+")";
            }
            if(t.Namespace=="Unity.U2D.Physics"&&ModuleName(t.Assembly)=="UnityEngine.PhysicsCore2DModule"&&
                t.Name is ("Scripting2D" or "PhysicsSpaceScripting2D" or "PhysicsComposerScripting2D" or "PhysicsDestructorScripting2D")){
                core2DAbi??=JsonConvert.DeserializeObject<Dictionary<string,string>>(Source("core2d-abi.json"));
                if(!(m is MethodInfo function)||!m.IsStatic||!core2DAbi.TryGetValue(name,out string expected)||
                    expected!=t.Name+"."+function.ReturnType.Name+"("+string.Join(",",m.GetParameters().Select(x=>x.ParameterType.Name))+")")
                    throw new NotSupportedException("Physics Core 2D binding "+m);
                UsesCore2D=UsesInt64=UsesValues=true;
                return "R.core2D."+name+"("+string.Join(",",args)+")";
            }
            if(IntegerTimeCall(m)){
                UsesIntegerTime=UsesInt64=true;
                string op=name.Substring(0,name.Length-"_Injected".Length);
                if(op is not ("FromDouble" or "IsValid" or "Convert" or "ToDouble" or "Add" or "Subtract" or "Multiply" or "Divide"))
                    throw new NotSupportedException("Integer time call "+m);
                if(t.Name=="TicksPerSecond"&&op=="IsValid")op="ValidRate";
                return "R.integerTime.invoke("+Quote(op)+","+string.Join(",",args)+")";
            }
            if(t==typeof(Time)&&name.EndsWith("Rational",StringComparison.Ordinal))UsesIntegerTime=UsesInt64=true;
            if(CollationCall(m,t,name,self,args) is string cultureOp)return cultureOp;
            if(EntropyCall(m)){
                UsesGuid=true;
                return "R.guids.fill("+string.Join(",",args)+")";
            }
            if((t.Assembly==typeof(object).Assembly||t.Assembly==typeof(System.IO.Compression.ZipArchive).Assembly)&&
                (t.FullName=="SR"||t.FullName=="System.SR")&&name=="Format"){
                UsesManagedText=true;
                return "R.call(\"System.String\",\"Format\",null,"+arguments+")";
            }
            if(ArchiveCall(m,t,name,self,arguments) is string archiveCall)return archiveCall;
            if(VolumeCall(m,t,name,self,args) is string volumeCall)return volumeCall;
            if(LazyCall(m,t,name,self,args,ctor) is string lazyCall)return lazyCall;
            if(SystemIOCall(m,t,name,self,args,ctor) is string ioCall)return ioCall;
            if(ManagedResourceCall(m,t,name,self,arguments) is string resourceOp)return resourceOp;
            if(BurstCall(m,t,name,self,args) is string sharedOp)return sharedOp;
            if(MemoryViewCall(m,t,name,self,arguments,ctor) is string viewOp)return viewOp;
            if(AddressOperation(m,t,name,self,args) is string raw)return raw;
            if(NativeMemoryCall(m,t,name,self,args,ctor) is string pointerOp)return pointerOp;
            if(TaskCall(m,t,type,name,self,args) is string taskCode)return taskCode;
            if(ARType(t)){
                if(type=="XR.ARSubsystems.XRReferenceImageLibrary"&&name=="get_dataStore")ReadsImageData=true;
                if(type is "XR.ARSubsystems.XRPlaneSubsystem" or "XR.ARSubsystems.XRRaycastSubsystem" or "XR.ARSubsystems.XRAnchorSubsystem")
                    UsesARRecords=true;
                if(type=="XR.ARSubsystems.TrackableChanges`1"&&name==".ctor"&&m.GetParameters().Length==9)ARLayout(t);
            }
            if((name=="AddComponent"||name=="GetComponent")&&m.IsGenericMethod)ARType(m.GetGenericArguments()[0]);
            ContractCall(m,t,name);
            TypeRequest(t,name);
            // Native constructor results still participate in CLR casts and
            // array covariance. Include the concrete type even when no
            // compiler-emitted method or boxed value mentions it again.
            if(ctor&&!t.IsValueType&&!t.ContainsGenericParameters)runtimeSources.Add(t);
            if(m is MethodInfo factoryMethod&&factoryMethod.ReturnType.IsClass&&
               !factoryMethod.ReturnType.ContainsGenericParameters&&!factoryMethod.ReturnType.IsArray)
                runtimeSources.Add(factoryMethod.ReturnType);
            EnumRequest(m);
            MemberRequest(m);
            if(t.Namespace=="System.Linq.Expressions"){
                UsesExpressions=UsesValueContracts=true;
                if(name=="Lambda"||name=="get_Parameters")UsesCollections=true;
                if(name=="Field"&&m.GetParameters().Last().ParameterType==typeof(string)){
                    reflectFields=true;
                    typeRequests.Add("$members");
                    typeRequests.Add("get_BaseType");
                }
            }
            ClockCall(t,name);
            WorkQueueCall(t,name,m);
            NumberCall(m,t,name);
            if(t.Namespace=="System.Text.RegularExpressions")RequireRegex();
            if(DateType(t)&&m.GetParameters().Any(p=>typeof(Calendar).IsAssignableFrom(p.ParameterType)))
                dateProviders=needsDatePatterns=true;
            AvatarCall(t,name);
            if(ComparisonCall(t,name,self,arguments) is string comparer)return comparer;
            if(t==typeof(Attribute)&&name==".ctor"&&!ctor)return "void 0";
            if(t==typeof(object)&&name==".ctor")return ctor?"({$type:'System.Object'})":"void 0";
            if(t==typeof(object)&&!dispatch&&!m.IsStatic&&name=="ToString")return "R.boxes.name(R.get("+self+"))";
            if(type.StartsWith("Experimental.AI.",StringComparison.Ordinal)||type.StartsWith("Unity.AI.Navigation.LowLevel.",StringComparison.Ordinal))RequireNavQueries();
            else if(type.StartsWith("AI.",StringComparison.Ordinal)||type.StartsWith("Unity.AI.Navigation.",StringComparison.Ordinal))NavMeshMethod(type,name);
            FeatureCall(t,type,name,ctor);
            VolumeCall(t,type,name);
            if(type is "Rendering.VolumeProfile" or "Rendering.VolumeStack" or "Rendering.VolumeManager"){
                if(m.IsGenericMethod)foreach(var parameter in m.GetGenericArguments())RequireVolumeProgram(parameter);
            }
            if(t==typeof(Activator)&&m.IsGenericMethod&&name=="CreateInstance")return Activate(m.GetGenericArguments()[0]);
            if(type.StartsWith("System.Threading.",StringComparison.Ordinal)&&type!="System.Threading.Interlocked"||
               type.StartsWith("System.Collections.Concurrent.",StringComparison.Ordinal)||type=="System.TimeSpan"||
               type=="System.GC"||type=="System.Diagnostics.Stopwatch"||type=="System.Environment"&&name!="get_NewLine"||
               type=="System.Runtime.ExceptionServices.ExceptionDispatchInfo")UsesScheduling=true;
            if(type=="LowLevel.PlayerLoop"||type=="LowLevel.PlayerLoopSystem")
                UsesPlayerLoop=UsesScheduling=true;
            if(type=="System.TimeSpan"||type=="System.Diagnostics.Stopwatch"||type=="System.Threading.Interlocked"&&m.GetParameters().Any(p=>p.ParameterType==typeof(long).MakeByRefType()))UsesInt64=true;
            if(t==typeof(MonoBehaviour)&&name=="get_destroyCancellationToken")UsesScheduling=true;
            if(type=="Application"&&name=="get_exitCancellationToken")UsesScheduling=true;
            var playableType=PlayableCall(m,type,name);
            PanelDataCall(type,name);
            if(type=="UIElements.VisualElement"&&m.IsGenericMethod&&name.Contains("Component"))
                RequirePanelComponent(m.GetGenericArguments()[0]);
            if(type=="UIElements.VisualElement"&&name=="NotifyComponentChanged")RequirePanelData();
            HostCall(type,name);
            if(t==typeof(UnityEngine.Random))UsesSceneRandom=true;
            if(type=="Physics"&&name=="BakeMesh")UsesResourceIndex=UsesFiles=UsesMeshCooking=UsesMeshes=true;
            if(type=="MeshCollider"&&name!="get_convex"){
                UsesMeshCooking=UsesMeshes=true;
                if(name is "get_sharedMesh" or "set_convex" or "set_cookingOptions")ReadsColliderMeshes=true;
            }
            if(type=="TreePrototype"||type=="DetailPrototype"||type=="Terrain"&&name=="AddTreeInstance"||
                type=="TerrainData"&&name!="get_treeInstanceCount"&&(name.Contains("Prototype")||name.Contains("Tree")||name.Contains("treeInstance")||
                    name.Contains("Detail")||name.Contains("detail")||name.Contains("wavingGrass")||name=="GetSupportedLayers")){
                UsesTerrain=UsesMeshes=UsesMeshCooking=UsesValues=UsesFoliage=true;
                if(name=="GetDetailLayer"||name=="SetDetailLayer")UsesRectArrays=true;
                if(type=="DetailPrototype"||name=="set_detailPrototypes"||name=="SetDetailScatterMode"||
                    name=="RefreshPrototypes"||name=="ComputeDetailCoverage"||name=="SetDetailResolution")
                    ReadsDetailFootprints=true;
            }
            if(type=="Terrain"||type=="TerrainData"||type=="TerrainCollider"||type=="TerrainLayer"||type=="TerrainCallbacks"){
                UsesTerrain=UsesMeshes=UsesMeshCooking=UsesValues=true;
                if(type=="TerrainData"&&name=="GetAlphamaps")ReadsAlphaPages=true;
                if(type=="TerrainData"&&(name=="get_heightmapTexture"||name=="get_holesTexture"||
                    name=="CopyActiveRenderTextureToHeightmap"||name=="CopyActiveRenderTextureToTexture"||
                    name=="DirtyTextureRegion"||name=="DirtyHeightmapRegion"||name=="SyncTexture"||
                    name=="UpdateDirtyRegion"||name.Contains("HolesTextureCompression"))||
                    type=="Terrain"&&name.StartsWith("get_",StringComparison.Ordinal)&&name.EndsWith("Format",StringComparison.Ordinal))
                    UsesTargets=UsesTerrainTargets=UsesPixels=true;
                if(type=="TerrainData"&&(name=="SetAlphamaps"||name=="set_terrainLayers"||name=="SetBaseMapDirty"||
                    name=="set_alphamapResolution"||name=="get_alphamapTextures"||name=="GetAlphamapTexture"||
                    name=="DirtyTextureRegion"||name=="SyncTexture"||name=="CopyActiveRenderTextureToTexture")||
                    type=="TerrainLayer"&&(name==".ctor"||name.StartsWith("set_",StringComparison.Ordinal)||
                    name.EndsWith("Texture",StringComparison.Ordinal)||name.Contains("Remap")||name=="get_smoothnessSource"))
                    PaintsTerrain=ReadsAlphaPages=UsesPixels=true;
                if(name=="GetHeights"||name=="SetHeights"||name=="GetHoles"||name=="SetHoles"||
                    name=="GetInterpolatedHeights"||name=="SetHeightsDelayLOD"||name=="SetHolesDelayLOD"||
                    name=="GetAlphamaps"||name=="SetAlphamaps")UsesRectArrays=true;
            }
            if(t.IsArray&&t.GetArrayRank()>1){
                var rank=t.GetArrayRank();
                if(rank>32||name==".ctor"&&args.Length!=rank||name!=".ctor"&&name!="Set"&&name!="Get"&&name!="Address")
                    throw new NotSupportedException("Use a zero-based rectangular array with two to 32 dimensions.");
                UsesRectArrays=true;
                var element=t.GetElementType();
                var scalar=element.IsEnum?Enum.GetUnderlyingType(element):element;
                var numeric=scalar==typeof(int)?"1":scalar==typeof(uint)?"2":"0";
                var access="R.rectArrays.access("+Quote(name)+","+(ctor?"null":self)+","+arguments+","+
                    (ctor?Default(element):"null")+","+numeric+")";
                return ctor?TypeTag(t,access):access;
            }
            if(t==typeof(decimal))UsesDecimal=UsesInt64=true;
            if(type=="TextCore.LowLevel.FontEngine"||type=="Font"&&name is ("GetPathsToOSFonts" or "GetOSInstalledFontNames" or ".ctor"))
                UsesFontEngine=true;
            if(type.StartsWith("TextCore.",StringComparison.Ordinal)&&bindings.ContainsKey(type)&&type!="TextCore.LowLevel.FontEngine")RequireTextCore();
            if(t==typeof(char))RequireCharacterInfo(m);
            if(t==typeof(string)&&name=="IsInterned")readsInternPool=true;
            if((name=="Parse"||name=="TryParse")&&(t.IsPrimitive||t==typeof(decimal)))UsesManagedText=true;
            if(t==typeof(string)||t==typeof(StringBuilder)||t==typeof(char)){
                UsesManagedText=true;
                if(m.GetParameters().Any(p=>p.ParameterType.IsGenericType&&p.ParameterType.GetGenericTypeDefinition()==typeof(IEnumerable<>)))
                    UsesCollections=true;
            }
            if(t==typeof(Array)){
                var sequence=ArraySequence(m,arguments);
                if(sequence!=null)return sequence;
                if(name=="CreateInstance"){
                    typeRequests.Add("$array");
                    UsesValueContracts=true;
                }
            }
            if(t==typeof(Array)&&(name=="GetEnumerator"||name=="AsReadOnly"))UsesCollections=true;
            else if(t==typeof(Array)&&name!="Empty"&&name!="IndexOf")UsesRectArrays=true;
            if(t==typeof(Array)&&name=="Resize"){
                var elementType=m.GetGenericArguments()[0];
                var numeric=elementType.IsEnum?Enum.GetUnderlyingType(elementType):elementType;
                TypeTag(elementType.MakeArrayType(),"null");
                return "R.rectArrays.resize("+args[0]+","+args[1]+","+Default(elementType)+","+
                    (numeric==typeof(int)?"1":numeric==typeof(uint)?"2":"0")+","+Quote(RuntimeKey(elementType.MakeArrayType()))+")";
            }
            TrackValue(t);
            if(t==typeof(long)||t==typeof(ulong))UsesInt64=true;
            if(type=="Application"){
                if(name is "CanStreamedLevelBeLoaded" or "get_isLoadingLevel")UsesScenes=true;
                if(name=="get_streamingAssetsPath")ReadsStreamingAssets=true;
                if(name=="get_streamingAssetsPath"||name=="get_persistentDataPath"||name=="get_temporaryCachePath")
                    UsesLocalPaths=true;
            }
            if(t==typeof(JsonUtility)||t==typeof(File)||t==typeof(Path)||type=="Application"&&UsesLocalPaths)
                StorageCall(m);
            CubeOperation(type,name);
            SpriteOperation(type,name);
            SkinOperation(type,name);
            if(type=="Sprite"&&name=="GetPhysicsOutline"&&m.GetParameters().Length==1||
                type=="ImageConversion"&&name=="LoadImage"&&m.GetParameters().Any(p=>p.ParameterType.IsByRefLike))
                UsesSpans=true;
            if(type=="Object"&&name=="Instantiate"&&m.IsGenericMethod&&m.GetGenericArguments()[0]==typeof(AnimationClip))RequireClipEdits();
            if(type=="Object"&&name=="Instantiate"&&m.IsGenericMethod&&m.GetGenericArguments()[0]==typeof(Sprite))UsesSpriteApi=true;
            if(type=="Camera"&&name=="RenderToCubemap"&&m.GetParameters().Length>2)
                throw new NotSupportedException("Stereoscopic RenderToCubemap requires separate left and right eye capture.");
            if(type=="Texture2D"&&!(m.IsStatic&&name.StartsWith("get_",StringComparison.Ordinal)))UsesPixels=true;
            if(type=="Texture2D"&&(name=="GenerateAtlas"||name=="PackTextures"))UsesTextureAtlas=true;
            if(type=="ImageConversion"||type=="Texture2D"&&(name=="Compress"||name=="PackTextures")){
                UsesPixels=UsesImageApi=true;
                if(!name.EndsWith("_EnableLegacyPngGammaRuntimeLoadBehavior",StringComparison.Ordinal))UsesImageNative=true;
                if(name.StartsWith("EncodeArrayTo",StringComparison.Ordinal))UsesValues=arrayStorage=true;
                if(name.StartsWith("EncodeNativeArrayTo",StringComparison.Ordinal))UsesBuffers=true;
            }
            if(type=="Animator"&&(name=="get_cullingMode"||name=="set_cullingMode"))UsesAnimatorVisibility=true;
            if(type=="ParticleSystem+MainModule"&&(name=="set_cullingMode"||name=="set_loop")||
               type=="ParticleSystem"&&name=="set_loop")UsesParticleVisibility=true;
            if(type is "BoundingSphere" or "CullingGroup" or "CullingGroupEvent")UsesCullingGroups=true;
            if(type=="Camera"&&(name is "get_velocity" or "get_previousViewProjectionMatrix")||
               type=="ParticleSystemRenderer"&&name=="set_cameraVelocityScale")
                RequireViewHistory();
            if(type=="Camera"&&(name is "get_scene" or "set_scene"))UsesScenes=true;
            if(type=="CustomRenderTexture"||type=="CustomRenderTextureManager"){
                CustomTargets();
                if(name is "GetAllCustomRenderTextures" or "GetUpdateZones")UsesCollections=true;
            }
            if(type=="CullingGroup")UsesValues=UsesTargets=RenderHooks=true;
            if(type=="Renderer"&&name=="get_isVisible")UsesValues=UsesTargets=true;
            if(type=="Shader"&&(name.StartsWith("GetProperty",StringComparison.Ordinal)||name=="FindPropertyIndex"||
                name=="get_renderQueue"||name=="get_passCount")||type=="Material"&&(name.Contains("Pass")||
                name.Contains("passCount")||name.Contains("Tag")||name.Contains("TextureProperty")||
                name.Contains("enableInstancing")||name.Contains("doubleSidedGI")||name.Contains("globalIlluminationFlags")))
                UsesShaderInfo=true;
            if(type=="Rendering.LocalKeyword"||type=="Rendering.LocalKeywordSpace"||type=="Rendering.GlobalKeyword"||
                type=="Rendering.MaterialQualityUtilities"||name=="get_keywordSpace"||name=="SetKeyword"||
                name=="get_enabledKeywords"||name=="set_enabledKeywords"||name=="get_globalKeywords"||name=="get_enabledGlobalKeywords"||
                name.EndsWith("Keyword",StringComparison.Ordinal)&&m.GetParameters().Any(p=>p.ParameterType.Name.TrimEnd('&').EndsWith("Keyword",StringComparison.Ordinal)))
                UsesKeywordSpace=UsesShaderInfo=true;
            if(type=="Shader"){
                if(name=="FindPassTagValue"||name=="FindSubshaderTagValue"||
                    name=="GetPassCountInSubshader"||name=="get_subshaderCount")
                    ShaderPassTags=UsesShaderInfo=true;
                if(name=="GetPropertyAttributes")ShaderAttributes=UsesShaderInfo=true;
            }
            if(type=="Material"){
                if(name=="GetPropertyNames")MaterialLabels=UsesShaderInfo=true;
                if(name=="get_rawRenderQueue")UsesShaderInfo=true;
                if(name=="CopyMatchingPropertiesFromMaterial"||name=="IsKeywordEnabled"||name=="get_shaderKeywords")
                    UsesKeywordSpace=UsesShaderInfo=true;
            }
            if(type=="Light"){
                if(name.EndsWith("_shadowMatrixOverride",StringComparison.Ordinal))UsesValues=true;
                if(name=="set_cookie")UsesLightCookies=true;
                if(name.StartsWith("set_shadow",StringComparison.Ordinal)||name.StartsWith("set_useShadow",StringComparison.Ordinal)||
                    name is "set_lightShadowCasterMode" or "set_bakingOutput" or "set_renderMode" or "set_shapeRadius" or
                    "set_lightUnit" or "set_areaSize" or "set_forceVisible" or "set_layerShadowCullDistances" or
                    "set_useBoundingSphereOverride" or "set_useViewFrustumForShadowCasterCull")UsesLightOverrides=true;
            }
            if(type=="VFX.VFXSpawnerState")UsesVfxStates=true;
            if(type=="VFX.VisualEffect"||type=="VFX.VisualEffectAsset"||type=="VFX.VFXManager"){
                if(name is "GetExposedProperties" or "GetEvents" or "GetSystemNames" or "GetSpawnSystemNames" or
                    "GetParticleSystemNames" or "GetOutputEventNames" or "GetComponents")UsesCollections=true;
                if(name=="GetSpawnSystemInfo")UsesGraphCounters=UsesVfxStates=true;
                if(name=="GetParticleSystemInfo")UsesGraphCounters=UsesValueContracts=true;
                if(name=="HasAnySystemAwake")UsesGraphAwake=true;
            }
            if(type=="Rendering.GraphicsFence"||
                (type=="Graphics"||type=="Rendering.CommandBuffer")&&name.Contains("GPUFence"))
                UsesGraphicsFences=true;
            if(type=="Rendering.CommandBuffer"||FeatureBinding(type)){
                if(name is ("Internal_DrawMultipleMeshes" or "DrawMultipleMeshes"))UsesMeshes=true;
                if(name=="InvokeOnRenderObjectCallbacks")RenderHooks=true;
            }
            if(type=="Graphics"||type=="Rendering.CommandBuffer"||FeatureBinding(type)){
                bool meshDraw=name is "RenderMeshPrimitives" or "RenderMeshIndirect" or "DrawMeshInstancedIndirect" or "DrawMeshInstancedProcedural";
                if(meshDraw||name.StartsWith("RenderPrimitives",StringComparison.Ordinal)||name.StartsWith("DrawProcedural",StringComparison.Ordinal)){
                    UsesPrimitives=true;
                    if(meshDraw)UsesMeshBuffers=true;
                    if(type=="Graphics"||meshDraw||name=="DrawProceduralIndirect")UsesDirectPrimitives=true;
                }
            }
            if(type=="Rendering.RenderPipelineManager")PipelineHooks=RenderHooks=true;
            if(type=="Rendering.Blitter"&&name.StartsWith("Blit",StringComparison.Ordinal)||
                type=="Rendering.RenderGraphModule.Util.RenderGraphUtils"&&name=="AddBlitPass"||
                (type=="Graphics"||type=="Rendering.CommandBuffer")&&name=="Blit"&&m.GetParameters().Any(p=>p.ParameterType==typeof(Material))||
                (type=="Rendering.CommandBuffer"||FeatureBinding(type))&&(name=="DrawProcedural"||name=="DrawFullScreen")){
                UsesFullScreen=UsesTransfers=UsesPixels=UsesTargets=true;
                EnableFeatures();
            }
            if(type=="Rendering.CommandBufferPool"||type=="Rendering.RenderPipelineManager"||type=="Rendering.ScriptableRenderContext"||
                type=="Rendering.CommandBuffer"||type=="Rendering.RenderTargetIdentifier"||type=="RenderParams"||type=="SpriteParams"||
                type=="Graphics"&&(name.StartsWith("ExecuteCommandBuffer",StringComparison.Ordinal)||name.StartsWith("Draw",StringComparison.Ordinal)||name is ("RenderMesh" or "RenderMeshInstanced" or "RenderSprite" or "RenderSpriteInstanced"))||
                (type=="Camera"||type=="Light")&&(name.Contains("CommandBuffer")||name=="get_commandBufferCount")||
                type=="Material"&&name=="SetPass"){
                UsesCommands=UsesTargets=UsesValues=true;
                if(type!="Rendering.RenderPipelineManager"&&name!="get_commandBufferCount")ReviewCommands=true;
                if(type=="Camera"||type=="Light"||type=="Rendering.ScriptableRenderContext"&&
                    name is ("HasInvokeOnRenderObjectCallbacks" or "InvokeOnRenderObjectCallback"))RenderHooks=true;
                if(name.StartsWith("Draw",StringComparison.Ordinal)||name=="RenderMesh"||name=="RenderMeshInstanced")UsesMeshes=true;
                if(type=="SpriteParams"||name is "RenderSprite" or "RenderSpriteInstanced")UsesSpriteApi=true;
                if(name=="RenderSpriteInstanced")UsesSpriteInstances=true;
            }
            if((type=="Material"||type=="MaterialPropertyBlock"||type=="Shader")&&name.Contains("Matrix"))UsesValues=true;
            if(type=="GeometryUtility"||type=="Camera"&&(name.EndsWith("Matrix",StringComparison.Ordinal)||
                name=="CalculateFrustumCorners"||name=="CalculateProjectionMatrixFromPhysicalProperties"))UsesValues=true;
            if(type.StartsWith("Video.",StringComparison.Ordinal)||
                type=="GameObject"&&name=="AddComponent"&&m.IsGenericMethod&&m.GetGenericArguments()[0]==typeof(UnityEngine.Video.VideoPlayer))
                UsesVideo=true;
            if(type=="Video.VideoPlayer"&&name=="set_targetTexture")UsesTargets=true;
            if(type=="UIElements.PanelSettings"){
                UsesPanelViews=true;
                if(name is "set_targetTexture" or "get_targetTexture")UsesTargets=true;
            }
            if(type=="UIElements.IPanel"&&name=="get_scaledPixelsPerPoint")UsesPanelViews=true;
            if(type=="Video.VideoPlayer"&&name=="set_url"){
                UsesVideoUrls=UsesWeb=true;
                Storage??=new JObject();
            }
            if(type=="RenderTargetSetup"||type=="Rendering.RenderTargetBinding"||
                type=="Display"&&(name=="get_colorBuffer"||name=="get_depthBuffer")||
                type=="RenderTexture"||type=="RenderTextureDescriptor"||type=="GL"||type=="Graphics"||
                type=="Camera"&&(name is "Render" or "set_targetTexture" or "SetTargetBuffers" or "get_activeTexture" or "SubmitRenderRequest")||
                type=="Texture2D"&&name=="ReadPixels")UsesTargets=true;
            if((type=="Graphics"||type=="Rendering.CommandBuffer")&&(name=="CopyTexture"||name=="ConvertTexture")||
                type=="RenderTexture"&&name=="ConvertToEquirect"||
                (type=="RenderTexture"||type=="Rendering.CommandBuffer")&&name=="GenerateMips"){
                UsesTransfers=UsesTargets=UsesPixels=true;
                if(name=="ConvertTexture")UsesTextureReadback=true;
                if(name=="ConvertToEquirect")RequireCubes();
            }
            if(type=="Texture2D"&&name=="ReadPixels")TargetReadback=UsesTransfers=UsesPixels=true;
            if(type=="Graphics"&&name=="Blit"||type=="GL"&&name=="Clear"||
                type=="Rendering.CommandBuffer"&&(name=="Blit"||name=="ClearRenderTarget"))
                UsesTransfers=UsesTargets=UsesPixels=true;
            if(type=="ScreenCapture"){
                UsesPixels=UsesTargets=UsesScreenCapture=true;
                if(name=="CaptureScreenshot"){
                    UsesImageNative=UsesImageApi=UsesVolumes=UsesInt64=true;
                    Storage??=new JObject();
                }
            }
            if(type=="XR.XRSettings")UsesXRDisplay=UsesTargets=true;
            if(type=="XR.Eyes")UsesInt64=UsesValueContracts=true;
            if(type is "XR.XRInputSubsystem" or "XR.XRInputSubsystemDescriptor"||
                type=="XR.InputDevice"&&name=="get_subsystem"||
                type=="XR.InputTracking"&&name is ("Recenter" or "get_disablePositionalTracking" or "set_disablePositionalTracking"))
                RequireIntegratedInput();
            // The Lens compositor never registers as a Unity XR display.
            // Retain the player's actual managed fallback for virtual
            // measurements rather than estimating display telemetry.
            if(type=="XR.XRDisplaySubsystem"&&name is
                ("get_displayRefreshRate" or "get_fovZoomFactor" or "set_fovZoomFactor" or
                "TryGetAppGPUTimeLastFrame" or "TryGetDroppedFrameCount" or "TryGetFramePresentCount")){
                var fallback=t.Assembly.GetType("UnityEngine.XR.XRDisplaySubsystemDefault",false)?
                    .GetMethod(name,Instance|BindingFlags.DeclaredOnly);
                if(fallback!=null&&IntegratedBody(fallback))
                    return "R.run("+Id(fallback)+",["+self+(args.Length>0?","+string.Join(",",args):"")+"])";
            }
            if(type=="Rendering.SphericalHarmonicsL2"||type=="MaterialPropertyBlock"&&
                name is ("CopySHCoefficientArraysFrom" or "CopyProbeOcclusionArrayFrom"))UsesHarmonics=true;
            if(type is "LightmapData" or "LightmapSettings")UsesLightmaps=UsesAmbient=true;
            if(type=="LightProbes"||type=="LightmapSettings"&&name.EndsWith("_lightProbes",StringComparison.Ordinal))UsesLightProbes=UsesHarmonics=UsesAmbient=true;
            if(type=="Skybox")ReadsSkybox=UsesAmbient=true;
            if(type=="DynamicGI"&&name=="UpdateEnvironment")RefreshEnvironment=UsesAmbient=ReadsSkybox=true;
            if(type=="RenderSettings"){
                if(name.Contains("_halo")||name.Contains("_flare"))ReviewFlares=true;
                if(name.Contains("_fog"))UsesFog=true;
                else UsesAmbient=true;
                if(name.Contains("_skybox"))ReadsSkybox=true;
                if(name.Contains("Reflection")||name.Contains("_reflectionBounces")||name.Contains("_subtractiveShadowColor"))UsesReflectionOptions=true;
            }
            if(type=="Camera"&&name.Contains("Stereo")){
                UsesValues=CameraHints=true;
            }
            if(type=="Camera"&&(name is "RenderWithShader" or "SetReplacementShader" or "ResetReplacementShader")){
                UsesTargets=UsesCameraData=ReplacesShader=true;
                if(!UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline)UsesShaderInfo=true;
            }
            if(type=="Camera"&&(name=="Render"||name=="RenderWithShader")||type=="RenderTextureDescriptor"||
                type=="Rendering.CommandBuffer"&&name=="GetTemporaryRT"||
                type=="RenderTexture"&&(name=="GetTemporary"||name.StartsWith("set_",StringComparison.Ordinal)&&name!="set_active")||
                type=="Texture"&&(name=="set_width"||name=="set_height"||name=="set_dimension"))ReviewTargets=true;
            if(type=="Camera"&&(name is "set_focusDistance" or "set_iso" or "set_shutterSpeed" or "set_aperture" or
                "set_bladeCount" or "set_curvature" or "set_barrelClipping" or "set_anamorphism"))CameraHints=true;
            if(type=="Camera"&&(name=="set_renderingPath"||name=="set_depthTextureMode"||name=="set_useOcclusionCulling"||
                name.StartsWith("set_stereo",StringComparison.Ordinal)||name.StartsWith("set_allow",StringComparison.Ordinal)||
                name=="set_projectionMatrix"||name=="set_rect"||name=="set_pixelRect"||name=="set_cullingMatrix"||
                name=="set_lensShift"||name=="set_targetDisplay"||name.StartsWith("set_layerCull",StringComparison.Ordinal)))CameraHints=true;
            if(type=="GL"&&name=="GetGPUProjectionMatrix")UsesValues=true;
            if(type=="Graphics"&&name=="DrawTexture"||
                type=="GL"&&name is not ("Clear" or "GetGPUProjectionMatrix" or "get_invertCulling" or "set_invertCulling" or "SetRevertBackfacing" or "get_sRGBWrite" or "set_sRGBWrite"))
                UsesImmediateGL=UsesCommands=UsesTargets=UsesValues=UsesMeshes=RenderHooks=true;
            if(type=="CharacterController"||type=="ControllerColliderHit"||
                type=="GameObject"&&name=="AddComponent"&&m.IsGenericMethod&&m.GetGenericArguments()[0]==typeof(CharacterController))
                UsesCharacters=true;
            if(type.StartsWith("XR.Interaction.Toolkit.",StringComparison.Ordinal)&&
               (type.Contains(".Filtering.IXRFilterList")||name.EndsWith("Filters",StringComparison.Ordinal)||
                type.EndsWith(".XRPokeFilter",StringComparison.Ordinal)||type.EndsWith(".IXRPokeFilter",StringComparison.Ordinal)||
                type.EndsWith(".IXRHoverFilter",StringComparison.Ordinal)||type.EndsWith(".IXRSelectFilter",StringComparison.Ordinal)||
                type.EndsWith(".IXRInteractionStrengthFilter",StringComparison.Ordinal))){
                UsesFilterLists=true;UsesFeedback=true;UsesReactive=true;
            }
            if(type.StartsWith("XR.Interaction.Toolkit.",StringComparison.Ordinal)&&
               (type.Contains(".Filtering.")||type.EndsWith(".TrackedDeviceGraphicRaycaster",StringComparison.Ordinal)||
                name=="get_pokeStateData"||name=="get_selectionRegion"||name=="GetInteractionStrength"||
                name=="get_largestInteractionStrength"||name=="get_deviceModel")){
                UsesFeedback=true;UsesReactive=true;
            }
            if(type.StartsWith("XR.Interaction.Toolkit.Inputs.Readers.",StringComparison.Ordinal)){UsesInput=true;UsesReaders=true;}
            if(type=="XR.Interaction.Toolkit.Inputs.InputActionPropertyExtensions")UsesInput=true;
            if(type.StartsWith("Unity.XR.CoreUtils.Bindings.",StringComparison.Ordinal)||
               type.StartsWith("XR.Interaction.Toolkit.Utilities.Tweenables.",StringComparison.Ordinal))UsesReactive=true;
            if(type.StartsWith("XR.Interaction.Toolkit.Utilities.Tweenables.",StringComparison.Ordinal))UsesCurves=true;
            if(type=="Unity.XR.CoreUtils.XROrigin"||type=="Unity.XR.CoreUtils.ARTrackablesParentTransformChangedEventArgs"||
               type.StartsWith("XR.Interaction.Toolkit.Locomotion.",StringComparison.Ordinal)){
                UsesLocomotion=true;UsesHands=true;
            }
            if(type is "Animations.GenericBinding" or "Animations.GenericBindingUtility" or "Animations.BoundProperty"){
                UsesPropertyBindings=UsesAnimator=UsesResourceIndex=UsesFiles=UsesBuffers=true;
            }
            else if(type.StartsWith("Animations.",StringComparison.Ordinal)&&!type.EndsWith("Playable",StringComparison.Ordinal)&&type!="Animations.AnimationPlayableOutput"&&!StreamType(type))UsesConstraints=true;
            if(type=="Grid"||type=="GridLayout")UsesGrid=true;
            if(type.StartsWith("Tilemaps.",StringComparison.Ordinal)){
                UsesTiles=true;
                if(type.StartsWith("Tilemaps.Tilemap+",StringComparison.Ordinal)||
                   type=="Tilemaps.Tilemap"&&name is "GetTiles" or "GetUsedSprites" or "GetUsedTiles" or
                       "add_tilemapPositionsChanged" or "add_loopEndedForTileAnimation" or "GetTileEntityIdsFromOffsets" or "GetTileEntityIdsFromBlockOffset"||
                   type=="Tilemaps.ITilemap"&&name=="RefreshTiles"||
                   type=="Tilemaps.TileAnimationEntityIdData"&&name=="set_animatedSpritesEntityIds")UsesBuffers=true;
                if(type=="Tilemaps.TileData"&&name.EndsWith("EntityId",StringComparison.Ordinal))
                    UsesResourceIndex=UsesFiles=true;
            }
            bool handle=type=="TransformHandle"||type.StartsWith("TransformHandle+",StringComparison.Ordinal)||
                (type is "GameObject" or "Component")&&name=="get_transformHandle";
            bool entities=type=="GameObject"&&(name is "SetGameObjectsActive" or "InstantiateGameObjects" or "GetScene");
            if(handle||entities)UsesFiles=UsesResourceIndex=UsesHierarchy=true;
            if(type=="Object"&&(name is "FindFirstObjectByType" or "FindObjectsByType" or
                "FindObjectOfType" or "FindObjectsOfType"))UsesSortedQueries=true;
            if(type=="SceneManagement.SceneManager"&&name=="MoveGameObjectsToScene")UsesFiles=UsesResourceIndex=true;
            if(type=="Transform"||handle){
                if(name is "get_localToWorldMatrix" or "get_worldToLocalMatrix")UsesValues=true;
                if(name is "TransformPoints" or "TransformDirections" or "TransformVectors" or
                    "InverseTransformPoints" or "InverseTransformDirections" or "InverseTransformVectors")
                    UsesSpans=UsesHierarchy=true;
                if(name is "get_hierarchyCount" or "get_hierarchyCapacity" or "set_hierarchyCapacity")
                    QueriesHierarchyStorage=UsesHierarchy=true;
            }
            if((type is "GameObject" or "Component")&&name=="GetComponent"&&!m.IsGenericMethod&&
                m.GetParameters().FirstOrDefault()?.ParameterType==typeof(string))namedComponents=true;
            if((type is "GameObject" or "Component")&&(name is "GetComponentCount" or "GetComponentAtIndex" or "GetComponentIndex"))
                RequestQuery(typeof(Component));
            if(type=="GameObject"&&(name is "GetScene" or "InstantiateGameObjects")||type=="Unity.Loading.LoadableSceneId")
                UsesScenes=true;
            if(type=="GameObject"&&name=="SetGameObjectsActive"&&m.GetParameters()[0].ParameterType.IsByRefLike)UsesSpans=true;
            if(type=="GameObject"&&name=="get_sceneCullingMask")UsesInt64=true;
            if(type=="SceneManagement.Scene"&&name=="get_loadableSceneId"||type=="Unity.Loading.LoadableSceneId"||
                type=="SceneManagement.SceneManager"&&name=="GetSceneByLoadableSceneId")QueriesSceneIdentifier=true;
            bool web=type.StartsWith("Networking.",StringComparison.Ordinal)||t==typeof(WWWForm)||t==typeof(Uri)||
                t==typeof(Encoding)||t==typeof(Convert)&&name.Contains("Base64");
            if(web){
                UsesWeb=true;
                if(name=="SendWebRequest"||name=="Send"){
                    SendsRequests=true;
                    Storage??=new JObject();
                }
                if(name=="Head"||name=="set_redirectLimit"||name=="SetRequestHeader"||name=="ClearCookieCache")WantsRedirectControl=true;
                if(name=="set_httpForcedVersion")UsesHttpVersion=true;
                if(name=="GetResponseTrailer"||name=="GetResponseTrailers")ReadsResponseTrailers=true;
                if(name=="set_chunkedTransfer"||name=="set_useHttpContinue")WantsWireOptions=true;
                if(type=="Networking.DownloadHandlerScript"||name=="set_streamAudio"||name=="set_compressed")UsesDownloadScript=true;
                if(name=="GetResponseHeaders"||name=="GetResponseTrailers"||name=="SerializeSimpleForm"||type=="WWWForm"||name=="Post")UsesCollections=true;
                if(type=="Networking.UploadHandlerFile"||type=="Networking.DownloadHandlerFile")Storage??=new JObject();
                if(type=="Networking.DownloadHandlerTexture"||type=="Networking.UnityWebRequestTexture")WebDecoders=UsesPixels=true;
                if(type=="Networking.DownloadHandlerAudioClip"||type=="Networking.UnityWebRequestMultimedia")UsesWebAudio=WebDecoders=UsesVoices=true;
                if(name=="get_nativeData"||type=="Networking.UploadHandlerRaw"&&m.GetParameters().Any(p=>p.ParameterType.IsGenericType))
                    UsesBuffers=true;
                if(name=="set_certificateHandler")SetsCertificateHandler=true;
                if(type.StartsWith("Networking.",StringComparison.Ordinal)&&
                    WebLifetime(m,t,name,dispatch,self,args) is string lifetime)return lifetime;
                if(type=="Networking.CertificateHandler"&&name==".ctor")
                    throw new NotSupportedException("Lens verifies TLS certificates. It does not expose the peer certificate or a custom trust callback.");
                if(t==typeof(Convert)){
                    if(m.GetParameters().Any(p=>p.ParameterType.IsByRefLike))UsesSpans=true;
                }else if(t==typeof(Encoding)){
                    if(m.GetParameters().Any(p=>p.ParameterType.IsPointer||p.ParameterType.IsByRef||p.ParameterType.IsByRefLike)||
                        name=="GetEncoding"&&m.GetParameters().Length!=1)
                        throw new NotSupportedException("Use managed byte or character arrays, strings and the built-in encoding fallbacks.");
                }
                if(t==typeof(Uri)&&m.GetParameters().Any(p=>p.ParameterType==typeof(bool)||p.ParameterType.IsByRefLike))
                    throw new NotSupportedException("Use HTTP(S) strings, UriKind and optional base URIs.");
            }
            if(type=="PlayerPrefs")UsesPreferences=true;
            if(type=="TextAsset"||type=="ResourceRequest")UsesFiles=true;
            if(type=="TextAsset"){
                if(name=="GetDataPtr"){EnableAddresses();UsesFileBytes=true;}
                if(name=="GetDataSize")UsesInt64=true;
                if(m.IsConstructor&&m.GetParameters().Any(p=>p.ParameterType.IsByRefLike))UsesFileBytes=UsesSpans=true;
            }
            if(type=="Resources"&&name is not ("Load" or "LoadAll" or "LoadAsync" or "GetBuiltinResource")){
                UsesResourceIndex=UsesFiles=true;
                if(name=="UnloadUnusedAssets")UsesScenes=true;
                if(name is "InstanceIDsToValidArray" or "EntityIdsToValidArray" or "InstanceIDToObjectList" or "EntityIdsToObjectList")UsesBuffers=true;
            }
            if(type.StartsWith("LowLevelPhysics.",StringComparison.Ordinal)||
               type=="Collider"&&name is "GetGeometry" or "get_GeometryHolder")
                RequireGeometry(type=="LowLevelPhysics.ImmediatePhysics");
            if(type=="Collision"&&name is "get_relativeVelocity" or "get_linearVelocity" or "get_angularVelocity" or "get_thisLinearVelocity" or "get_thisAngularVelocity"){
                UsesCollisionMotion=true;
                RequireContactEvents();
            }
            if(ContactRecord(type)||type=="Physics"&&name is "add_ContactEvent" or "remove_ContactEvent"
                or "add_ContactModifyEvent" or "remove_ContactModifyEvent" or "add_ContactModifyEventCCD" or "remove_ContactModifyEventCCD")
                RequireContactEvents(type is "ModifiableContactPair" or "ModifiableMassProperties"||name.Contains("ContactModify"));
            if(PhysicsCommand(type))RequireCommands(type);
            if(TrackedAPI(type)){
                RequireDevices();
                if(type=="XR.InputDevice"&&name=="TryGetFeatureValue"&&m.GetParameters().Length==3)
                    UsesXRHistory=UsesCivilTime=UsesInt64=UsesScheduling=true;
            }
            if(type is "XR.Hands.XRHand" or "XR.Hands.XRHandSubsystem" or "XR.Hands.XRHandSubsystemDescriptor" or
                "XR.Hands.Processing.XRHandProcessingUtility"){
                UsesHands=UsesBuffers=true;
                types["$handProvider"]=true;
            }
            if(type=="XR.Hands.XRHandJoint"&&name is "TryGetLinearVelocity" or "TryGetAngularVelocity"){
                RequireDevices();UsesJointMotion=true;
            }
            if(type.StartsWith("PhysicsScene",StringComparison.Ordinal)||name=="get_defaultPhysicsScene"||
               type=="SceneManagement.CreateSceneParameters"||type=="SceneManagement.LoadSceneParameters"){
                UsesScenes=UsesLocalPhysics=true;
                UsesSpatialScene|=type=="PhysicsScene"||type=="PhysicsSceneExtensions"||type=="PhysicsSceneLoadScope"||type=="Physics";
            }
            if(type.StartsWith("SceneManagement.",StringComparison.Ordinal)||type=="UnityEditor.SceneManagement.EditorSceneManager"||
               type=="AsyncOperation"||type=="GameObject"&&name=="get_scene"||type=="Object"&&name=="DontDestroyOnLoad"){
                UsesScenes=true;
                if(name.StartsWith("LoadScene",StringComparison.Ordinal))LoadsScenes=true;
            }
            if(type is "Cloth" or "ClothSkinningCoefficient" or "ClothSphereColliderPair"||
                type=="Physics"&&(name.EndsWith("_clothGravity",StringComparison.Ordinal)||name.Contains("_interCollision")))
                UsesCloth=true;
            if(type.StartsWith("InputForUI.",StringComparison.Ordinal)||
               (type is "UIElements.WorldSpaceInput" or "UIElements.PointerDeviceState" or "UIElements.PanelInputConfiguration"))
                UsesPanelWorld=true;
            if(type.StartsWith("UIElements.",StringComparison.Ordinal)){
                UsesToolkit=true;
                if(name is "GetPooled" or ".ctor"){
                    var eventName=type=="UIElements.EventBase`1"?TypeKey(t.GetGenericArguments()[0]):type;
                    if(eventName.StartsWith("UIElements.Navigation",StringComparison.Ordinal))
                        UsesPanelNavigation=true;
                    if(eventName=="UIElements.WheelEvent"||
                        (eventName.StartsWith("UIElements.Pointer",StringComparison.Ordinal)||
                         eventName.StartsWith("UIElements.Mouse",StringComparison.Ordinal))&&
                        (eventName.EndsWith("Event",StringComparison.Ordinal)||eventName.EndsWith("EventBase`1",StringComparison.Ordinal)))
                        UsesPanelPointers=true;
                }
                if(type=="UIElements.EventBase"&&name=="get_imguiEvent")UsesIMGUI=true;
            }
            if(type=="UIElements.EnumField")UsesValueContracts=panelEnums=true;
            if((type is "UIElements.IStyle" or "UIElements.IResolvedStyle")&&
                name is ("get_filter" or "get_backdropFilter" or "set_filter" or "set_backdropFilter"))
                UsesPanelFilters=true;
            if((type is "UIElements.IStyle" or "UIElements.IResolvedStyle")&&name.Length>4&&
                name.Substring(4) is "aspectRatio" or "backgroundPositionX" or "backgroundPositionY" or
                    "backgroundSize" or "backgroundRepeat" or "unitySliceType")
                UsesPanelBackgrounds=true;
            if(type is "UIElements.GridLine" or "UIElements.GridTrackSize" or "UIElements.StyleGridLine" ||
                (type is "UIElements.IStyle" or "UIElements.IResolvedStyle")&&
                (name.StartsWith("get_grid",StringComparison.Ordinal)||name.StartsWith("set_grid",StringComparison.Ordinal)||
                 name is "set_display" or "get_justifyItems" or "get_justifySelf" or "set_justifyItems" or "set_justifySelf"))
                UsesPanelGrid=true;
            if(type=="UIElements.IStyle"&&name is ("set_textShadow" or "set_unityTextOutlineWidth" or "set_unityTextOutlineColor"))
                StylesPanelText=true;
            if(type is "UIElements.BackgroundGradient" or "UIElements.BackgroundGradientStop" or
                "UIElements.BoxShadow" or "UIElements.StyleBoxShadow" or
                "UIElements.StyleFontDefinition" or "UIElements.FontDefinition" or "UIElements.Background" or
                "UIElements.StyleBackground" or "UIElements.StyleFont" ||
                (type is "UIElements.IStyle" or "UIElements.IResolvedStyle")&&
                name is ("get_boxShadow" or "set_boxShadow" or "get_unityFontDefinition" or "set_unityFontDefinition" or
                    "get_zIndex" or "set_zIndex" or "get_unityFont" or "set_unityFont" or
                    "get_letterSpacing" or "set_letterSpacing"))
                UsesPanelSurfaces=true;
            if((type is "UIElements.IStyle" or "UIElements.IResolvedStyle")&&name is ("get_unityMaterial" or "set_unityMaterial"))
                UsesPanelMaterials=UsesPanelSurfaces=true;
            if(type is "UIElements.ITextSelection" or "UIElements.ITextElementExperimentalFeatures" ||
               type=="UIElements.TextElement"&&name is "MarkDirtyText" or "get_parsedText" or "get_selection" or
                   "get_enableRichText" or "set_enableRichText" or "get_parseEscapeSequences" or "set_parseEscapeSequences" or
                   "get_displayTooltipWhenElided" or "set_displayTooltipWhenElided" or "get_emojiFallbackSupport" or "set_emojiFallbackSupport" ||
               type=="UIElements.TextInputBaseField`1"&&name is "SelectRange" or "SelectAll" or "SelectNone" or
                   "get_cursorIndex" or "get_selectIndex" or "set_cursorIndex" or "set_selectIndex")
                UsesPanelSelection=categories=supplementary=true;
            if(type is "UIElements.ITextEdition" or "UIElements.TextInputBaseField`1"&&name=="get_touchScreenKeyboard")
                UsesSoftInput=true;
            if(type=="UIElements.TextElement"&&name=="SetTextUtf8")UsesTextConversion=UsesValueContracts=UsesSpans=true;
            if(type=="UIElements.TextElement"&&name=="SetText"){
                var sourceType=m.GetParameters()[0].ParameterType;
                if(sourceType==typeof(int)||sourceType==typeof(float))
                    UsesNumbers=UsesCivilTime=UsesInt64=UsesScheduling=needsDatePatterns=true;
                if(sourceType.IsByRefLike)UsesSpans=true;
                if(sourceType==typeof(StringBuilder))UsesManagedText=true;
            }
            if(type=="UIElements.TextInputBaseField`1"&&name is "get_cursorPosition" or "MeasureTextSize" or
                    "get_verticalScrollerVisibility" or "set_verticalScrollerVisibility" or "SetVerticalScrollerVisibility" ||
                type=="UIElements.TextElement"&&name is "get_isElided" or "MeasureTextSize" ||
                type=="UIElements.ITextSelection"&&name is "GetCursorPositionFromStringIndex" or "get_cursorPosition" ||
                (type is "UIElements.IStyle" or "UIElements.IResolvedStyle")&&
                    name is "get_wordSpacing" or "set_wordSpacing" or "get_unityParagraphSpacing" or "set_unityParagraphSpacing" or
                        "set_unityFont" or "set_unityFontDefinition" or "set_letterSpacing" or
                        "set_unityTextAutoSize" or "get_unityTextAutoSize")
                UsesPanelMetrics=UsesPanelSurfaces=UsesPanelSelection=UsesTypography=UsesWorldText=UsesPainter=categories=supplementary=true;
            if(type=="UIElements.Button"&&
                (name is "get_iconImage" or "set_iconImage" || name==".ctor"&&m.GetParameters().Length==2))
                UsesPanelIcons=UsesPanelSurfaces=ReadsStyleSheets=UsesStyleSheets=true;
            if((type is "UIElements.IStyle" or "UIElements.IResolvedStyle")&&name is "get_unityCurvature" or "set_unityCurvature")
                UsesPanelCurves=UsesPanelMeshes=UsesPainter=UsesToolkit=UsesBuffers=UsesTypography=UsesWorldText=true;
            if(type=="UIElements.IStyle"&&name=="Clear")
                ClearsPanelStyles=UsesPanelSurfaces=ReadsStyleSheets=UsesStyleSheets=true;
            if(type is "UIElements.StylePropertyName" or "UIElements.StylePropertyNameCollection" ||
                (type is "UIElements.IStyle" or "UIElements.IResolvedStyle")&&name.EndsWith("_transitionProperty",StringComparison.Ordinal))
                UsesStyleNames=true;
            if(type is "UIElements.VisualElementStyleSheetSet" or "UIElements.ICustomStyle" or "UIElements.CustomStyleProperty`1" or "UIElements.CustomStyleResolvedEvent"||
                type=="UIElements.VisualElement"&&name is "get_styleSheets" or "get_customStyle"||
                (type=="UIElements.CallbackEventHandler"||type=="UIElements.EventCallback")&&m.IsGenericMethod&&TypeKey(m.GetGenericArguments()[0])=="UIElements.CustomStyleResolvedEvent")
                ReadsStyleSheets=UsesStyleSheets=true;
            if(type=="UIElements.VisualElement"){
                if(name.Contains("ClassList"))UsesStyleSheets=true;
                if(name.EndsWith("PseudoState",StringComparison.Ordinal))ReadsStyleSheets=UsesStyleSheets=true;
                if(name=="get_worldTransform")UsesValues=true;
                if(name=="get_scaledPixelsPerPoint")UsesPanelViews=true;
            }
            if(type=="UIElements.UQueryBuilder`1"&&name is "Hovered" or "NotHovered" or "Active" or "NotActive")
                UsesStyleSheets=true;
            if(type is "UIElements.Tab" or "UIElements.TabView" or "UIElements.ToggleButtonGroup")UsesPanelTabs=true;
            if(type=="UIElements.ToggleButtonGroup")UsesInt64=true;
            if(type is "UIElements.TwoPaneSplitView" or "UIElements.HelpBox")UsesPanelPanes=true;
            if(type is "UIElements.Foldout" or "UIElements.GroupBox" or "UIElements.RadioButton" or "UIElements.RadioButtonGroup"||
                type=="UIElements.BaseBoolField"&&name.EndsWith("_toggleOnLabelClick",StringComparison.Ordinal)){
                UsesPanelGroups=true;
                UsesPanelNavigation=true;
            }
            if(type=="UIElements.HelpBox"&&name=="set_linkHref")HostCall("Application","OpenURL");
            if(type.StartsWith("UIElements.Experimental.",StringComparison.Ordinal)||type=="UIElements.IExperimentalFeatures"||
                (type=="UIElements.VisualElement"||type=="UIElements.TextElement")&&name=="get_experimental")UsesPanelMotion=true;
            if(AudioProcessorAPI(type)||type=="AudioSource"&&name.Contains("generator",StringComparison.Ordinal)){
                GeneratorSupport();
                if(type=="Audio.ControlContext"&&name is "Destroy" or "Update"&&
                    TypeKey(m.GetParameters()[0].ParameterType)!="Audio.GeneratorInstance")
                    throw new NotSupportedException("Only generator processors can be processed here.");
            }
            if(type=="Microphone"){
                UsesMicrophone=UsesVoices=true;
                if(name=="Start")CreatesAudioClips=true;
            }
            if((type is "Application" or "Device.Application")&&(name is "HasUserAuthorization" or "RequestUserAuthorization")){
                UsesMediaAccess=true;
                if(name=="RequestUserAuthorization")UsesScenes=true;
            }
            if(AudioFilters.Contains(type))UseFilter();
            if(type is "AudioSource" or "AudioClip" or "AudioSettings" or "AudioListener" or "Audio.AudioMixerGroup" or "Audio.AudioMixer" or "Audio.AudioMixerSnapshot")UsesVoices=true;
            if(type=="AudioSource"&&name is "GetCustomCurve" or "SetCustomCurve")UsesCurves=true;
            if(type=="AudioSource"&&name is "GetSpatializerFloat" or "SetSpatializerFloat" or "GetAmbisonicDecoderFloat" or "SetAmbisonicDecoderFloat")
                UsesAudioPlugins=true;
            if(type=="AudioClip"){
                if(!generatedClip&&(name is "GetData" or "SetData"))ReadsAudioData=true;
                if(name=="Create")CreatesAudioClips=true;
            }
            if((type=="AudioSource"||type=="AudioListener")&&(name=="GetOutputData"||name=="GetSpectrumData"))
                UsesVoiceEffects=AnalyzesAudio=true;
            if(type=="AudioSource"&&name=="PlayOneShot")PlaysOneShots=true;
            if(type=="AudioSource"&&(name is "set_pitch" or "set_panStereo" or "set_dopplerLevel" or "set_spatialBlend" or "SetCustomCurve" or "PlayClipAtPoint"))UsesVoiceEffects=true;
            if(type is "UIElements.Slider" or "UIElements.SliderInt" or "UIElements.BaseSlider`1" or "UIElements.MinMaxSlider"){
                UsesPanelRanges=true;
                if(name=="set_showInputField")UsesTextFields=true;
            }
            if(type is "UIElements.ScrollView" or "UIElements.Scroller" ||
                type=="UIElements.TextInputBaseField`1"&&name is "get_verticalScrollerVisibility" or
                    "set_verticalScrollerVisibility" or "SetVerticalScrollerVisibility")UsesScrollers=true;
            if(type is "UIElements.Columns" or "UIElements.Column" or "UIElements.SortColumnDescription" or "UIElements.SortColumnDescriptions"||
                type.StartsWith("UIElements.MultiColumn",StringComparison.Ordinal))
                UsesColumns=UsesLists=UsesToolkit=true;
            if(type is "UIElements.BaseTreeView" or "UIElements.TreeView" or "UIElements.MultiColumnTreeView" or "UIElements.MultiColumnTreeViewController" or "UIElements.TreeViewItemData`1" or
                "UIElements.BaseTreeViewController" or "UIElements.TreeViewExpansionChangedArgs")
                UsesTrees=UsesLists=UsesToolkit=true;
            if(type is "UIElements.StartDragArgs" or "UIElements.HandleDragAndDropArgs" or "UIElements.DragAndDropData" or "UIElements.IDragAndDropData"||
                type is "UIElements.BaseListView" or "UIElements.BaseVerticalCollectionView"&&
                name is "get_reorderable" or "set_reorderable" or "get_reorderMode" or "set_reorderMode" or
                    "add_canStartDrag" or "remove_canStartDrag" or "add_setupDragAndDrop" or "remove_setupDragAndDrop" or
                    "add_dragAndDropUpdate" or "remove_dragAndDropUpdate" or "add_handleDrop" or "remove_handleDrop")
                UsesListDrag=UsesLists=UsesToolkit=true;
            if(type is "UIElements.IDragAndDropData" or "UIElements.DragAndDropData"&&name=="get_unityObjectReferences")
                UsesResourceIndex=UsesFiles=true;
            if(type is "UIElements.ListView" or "UIElements.BaseListView" or "UIElements.BaseVerticalCollectionView" or
                "UIElements.CollectionViewController" or "UIElements.BaseListViewController" or "UIElements.ListViewController"){
                UsesLists=true;
                if(name is "set_showFoldoutHeader" or "set_showBoundCollectionSize")UsesTextFields=true;
            }
            if(type is "UIElements.TextInputBaseField`1" or "UIElements.TextField" or "UIElements.TextValueField`1" or
                "UIElements.IntegerField" or "UIElements.UnsignedIntegerField" or "UIElements.LongField" or
                "UIElements.UnsignedLongField" or "UIElements.FloatField" or "UIElements.DoubleField"){
                UsesTextFields=true;
                if(type=="UIElements.LongField"||type=="UIElements.UnsignedLongField")UsesInt64=true;
            }
            if(type=="UIElements.VectorImage"&&name==".ctor")FactoryType(t,true);
            if(type=="UIElements.Image"&&name is "get_vectorImage" or "set_vectorImage"||
                type=="UIElements.Background"&&name is "FromVectorImage" or "get_vectorImage" or "set_vectorImage")
                UsesPainter=true;
            if(type=="UIElements.Painter2D"||type=="UIElements.VectorImage"||type=="UIElements.MeshGenerationContext"||type=="UIElements.MeshWriteData"||
                type=="UIElements.VisualElement"&&(name=="get_generateVisualContent"||name=="set_generateVisualContent"))
                UsesPainter=true;
            if(type is "UIElements.MeshModificationContext" or "UIElements.DrawData" or "UIElements.DrawDataEnumerable"
                or "UIElements.DrawDataEnumerator" or "UIElements.UIMesh" or "UIElements.TempMeshAllocator" or "UIElements.Vertex"||
                type=="UIElements.VisualElement"&&name is "AddMeshModifier" or "RemoveMeshModifier" or "ClearMeshModifiers"||
                type=="UIElements.MeshGenerationContext"&&name is "AllocateTempMesh" or "GetTempMeshAllocator" or "DrawMesh"){
                UsesPanelMeshes=UsesPainter=UsesToolkit=UsesBuffers=true;
                if(name=="AddMeshModifier")UsesWorldText=UsesTypography=true;
            }
            if(type=="UIElements.FillGradient"||type=="UIElements.Painter2D"&&name.EndsWith("Gradient",StringComparison.Ordinal))UsesCurves=UsesPainter=true;
            if(type is "System.Collections.IList" or "System.Collections.IEnumerable" or "System.Collections.ICollection")
                usesObjectLists=UsesValueContracts=true;
            bool collection=type.StartsWith("System.Collections.",StringComparison.Ordinal)||type=="System.Linq.Enumerable";
            if(collection||type.StartsWith("Pool.",StringComparison.Ordinal))UsesCollections=true;
            if(type=="AnimationCurve"||type=="Keyframe"||type=="Gradient"||type=="GradientColorKey"||type=="GradientAlphaKey")
                UsesCurves=true;
            if(type=="TrailRenderer")UsesTrails=UsesLines=true;
            if((type=="TrailRenderer"||type=="LineRenderer")&&name=="BakeMesh")BakesRibbons=UsesMeshes=true;
            if(type=="ParticleSystemRenderer"&&(name=="BakeTrailsMesh"||name=="BakeMesh"))UsesMeshes=true;
            if(type=="ParticleSystemRenderer"&&(name=="BakeTexture"||name=="BakeTrailsTexture"))UsesPixels=true;
            if(type=="LineRenderer"||(type=="GameObject"&&name=="AddComponent"&&m.IsGenericMethod&&TypeKey(m.GetGenericArguments()[0])=="LineRenderer"))
                UsesLines=true;
            if(type=="GameObject"&&name=="AddComponent"&&m.IsGenericMethod&&TypeKey(m.GetGenericArguments()[0]).StartsWith("XR.Hands.",StringComparison.Ordinal))
                UsesHands=true;
            if((type=="UIElements.IStyle"||type=="UIElements.IResolvedStyle")&&
                (name.Contains("_animation")||name.Contains("_unityAnimationClip"))||type=="UIElements.UIAnimationClip")
                UsesPanelClips=true;
            if(type=="Animator"&&name is "StartRecording" or "StopRecording" or "StartPlayback" or "StopPlayback" or
                "get_playbackTime" or "set_playbackTime" or "get_recorderMode" or "get_recorderStartTime" or "set_recorderStartTime" or "get_recorderStopTime" or "set_recorderStopTime")UsesAnimator=UsesAnimationHistory=true;
            if(type=="Animator"&&(HumanMethods.Contains(name)||name is "set_rootPosition" or "set_rootRotation"))UsesHumanMotion=true;
            if(type=="Animator"&&name is "Play" or "PlayInFixedTime" or "CrossFade" or "CrossFadeInFixedTime")SeeksMotion=true;
            if(type=="Animator"&&name is "MatchTarget" or "InterruptMatchTarget" or "get_isMatchingTarget" or "SetTarget" or "get_targetPosition" or "get_targetRotation")UsesHumanMotion=UsesMotionTargets=true;
            if(type=="Animator"&&IkMethods.Contains(name))UsesHumanMotion=UsesHumanoidIK=true;
            if(type=="Animator"&&name=="SetLookAtWeight")UsesGaze=true;
            if(type=="Animator"&&(name=="SetIKPosition"||name=="SetIKPositionWeight"||name=="SetIKHintPositionWeight"))SetsLimbTargets=true;
            if(type=="Animator"&&(name=="get_pivotWeight"||name=="get_pivotPosition"||name=="get_feetPivotActive"||name=="set_feetPivotActive"))UsesFootPivot=true;
            if(type=="Animator"||type=="AnimatorControllerParameter"||type=="AnimatorClipInfo"||type=="Animation"||type=="AnimationState"||type=="AnimatorTransitionInfo"||type=="AnimatorStateInfo"||type=="AnimationClip"||type=="Motion"||type=="RuntimeAnimatorController")UsesAnimator=true;
            if(type.StartsWith("XR.Hands.Gestures.",StringComparison.Ordinal))UsesFingerShapes=true;
            if(type is "XR.Hands.XRHandDevice" or "XR.Hands.MetaAimHand"||type.StartsWith("InputSystem.",StringComparison.Ordinal))UsesInput=true;
            if(type=="XR.Hands.MetaAimHand"||type=="InputSystem.InputSystem"&&m.IsGenericMethod&&
                m.GetGenericArguments().Any(arg=>TypeKey(arg)=="XR.Hands.MetaAimHand"))
                UsesAimDevice=UsesHands=UsesInputPaths=UsesInputLayouts=UsesValueContracts=UsesCollections=true;
            ControlPathCall(type,name);
            InputEventCall(m,type,name);
            if(type=="InputSystem.InputSystem"&&name=="get_remoting")RequireInputRemoting((MethodInfo)m);
            if(type=="InputSystem.LowLevel.StateEvent"&&name=="GetEventSizeWithPayload"&&m.IsGenericMethod)
                return (24+ManagedSize(m.GetGenericArguments()[0])).ToString(CultureInfo.InvariantCulture);
            if(type=="InputSystem.InputSystem"&&name=="get_onAnyButtonPress"||
               type=="InputSystem.LowLevel.InputState"&&name=="AddChangeMonitor"&&
               typeof(Delegate).IsAssignableFrom(m.GetParameters()[1].ParameterType))
                return "R.run("+Id(m)+","+arguments+")";
            if(EventStream(t)&&name=="Subscribe"&&m is MethodInfo subscribe){
                // A boxed InputEventListener and a game's own event source
                // both implement IObservable<InputEventPtr>.
                var slot=VirtualSlot(subscribe);
                var source="R.receiver("+self+")";
                return "(R.overridden("+slot+","+self+")?R.run(R.method("+slot+","+self+"),["+source+","+args[0]+"]):"+
                    "R.call(\"InputSystem.LowLevel.InputEventListener\",\"Subscribe\","+source+","+arguments+"))";
            }
            if(type=="InputSystem.UI.InputSystemUIInputModule"){
                UsesUIInputModule=UsesBindingDetails=UsesCollections=true;
                if(name=="AssignDefaultActions"||name=="UnassignActions")UsesDefaultUIActions=true;
            }
            if(type.StartsWith("InputSystem.",StringComparison.Ordinal)&&name=="ReadValueAsObject")UsesValueContracts=true;
            // Serialized actions may be reached late through Resources. Their
            // pipeline is retained by ActionCatalog. Scripted bindings and JSON
            // can introduce an interaction without a RegisterInteraction call.
            if(type.StartsWith("InputSystem.InputAction",StringComparison.Ordinal)&&
                (name is "FromJson" or "LoadFromJson" or "LoadBindingOverridesFromJson" or
                        "WithInteraction" or "WithInteractions" or "ApplyBindingOverride" or "ApplyBindingOverrides" ||
                 m.GetParameters().Any(p=>p.Name=="interactions"))||
                type=="InputSystem.InputBinding"&&name is ".ctor" or "set_interactions" or "set_overrideInteractions")
                RequireInteractionContext();
            if(type=="InputSystem.InputSystem"&&name is "RegisterInteraction" or "TryGetInteraction" or "ListInteractions"||
                type=="InputSystem.InputActionSetupExtensions+BindingSyntax"&&name=="WithInteraction"&&m.IsGenericMethod||
                type=="InputSystem.InputInteractionContext"||type=="InputSystem.InputAction+CallbackContext"&&name=="get_interaction"){
                RequireInteractionContext();
                if(m.IsGenericMethod&&type!="InputSystem.InputInteractionContext")InputInteractionType(m.GetGenericArguments()[0]);
            }
            if(type=="InputSystem.InputSystem"&&name is "RegisterBindingComposite" or "TryGetBindingComposite"||
                type is "InputSystem.Utilities.Vector2MagnitudeComparer" or "InputSystem.Utilities.Vector3MagnitudeComparer"||
                type.StartsWith("InputSystem.InputBindingComposite",StringComparison.Ordinal)&&name!="GetExpectedControlLayoutName"){
                UsesInputComposites=true;
                if(type=="InputSystem.InputSystem"&&m.IsGenericMethod)InputCompositeType(m.GetGenericArguments()[0]);
            }
            if(type=="InputSystem.InputSystem"&&name is "RegisterProcessor" or "ListProcessors" or "TryGetProcessor"||
                type=="InputSystem.InputActionSetupExtensions+BindingSyntax"&&name=="WithProcessor"&&m.IsGenericMethod||
                type.StartsWith("InputSystem.InputProcessor",StringComparison.Ordinal)){
                UsesInputProcessors=true;
                if(m.IsGenericMethod)InputProcessorType(m.GetGenericArguments()[0]);
            }
            LayoutCall(m,type,name);
            if(type=="InputSystem.Utilities.PrimitiveValue"){
                UsesInputValues=UsesInt64=UsesValueContracts=true;
                if(name=="ToString")UsesNumbers=UsesCivilTime=UsesScheduling=needsDatePatterns=true;
                if(name=="ToDecimal")UsesDecimal=true;
            }
            if(type=="InputSystem.InputActionRebindingExtensions"&&name is "ApplyParameterOverride" or "GetParameterValue"){
                if(m.IsGenericMethod)UsesExpressions=UsesNumbers=UsesValueContracts=true;
                UsesActionParameters=UsesInputValues=UsesInt64=true;
            }
            if(type=="InputSystem.InputSystem"&&name is "IsFirstLayoutBasedOnSecond" or "ListLayouts" or "ListLayoutsBasedOn" or "GetNameOfBaseLayout"||
                type.StartsWith("InputSystem.DualShock.",StringComparison.Ordinal))UsesInputLayouts=true;
            if(type.StartsWith("InputSystem.DualShock.",StringComparison.Ordinal)&&name=="SetLightBarColor")UsesLightBar=true;
            if(type=="InputSystem.Keyboard"){
                if(name is "get_Item" or "get_allKeys" or "FindKeyOnCurrentKeyboardLayout")UsesKeyIndex=true;
                if(name is "add_onTextInput" or "remove_onTextInput" or "add_onIMECompositionChange" or "remove_onIMECompositionChange"
                    or "OnTextInput" or "OnIMECompositionChanged" or "SetIMEEnabled" or "SetIMECursorPosition" or "get_imeSelected")
                    UsesSoftInput=UsesTextEvents=true;
            }
            if(type=="InputSystem.LowLevel.ITextInputReceiver")UsesSoftInput=UsesTextEvents=true;
            if(type=="InputSystem.Controls.KeyControl"&&name=="get_keyCode")UsesKeyIndex=true;
            if((type=="InputSystem.InputControl"||type=="InputSystem.Controls.KeyControl")&&
                name is "get_name" or "get_displayName" or "get_shortDisplayName" or "get_path")UsesKeyLabels=true;
            if((type=="InputSystem.InputActionMap"||type=="InputSystem.InputActionAsset")&&
                (name=="FromJson"||name=="ToJson"||name=="LoadFromJson")){
                UsesActionJson=UsesActionSetup=true;
                if(name!="ToJson")UsesHands=UsesTouches=true;
                if(m.IsStatic&&name=="ToJson")UsesCollections=true;
            }
            if(type=="InputSystem.InputActionMap"&&name==".ctor"||
                (type=="InputSystem.InputActionMap"||type=="InputSystem.InputAction")&&name=="Clone"||
                type=="InputSystem.InputActionSetupExtensions"||
                type.StartsWith("InputSystem.InputActionSetupExtensions+",StringComparison.Ordinal))
                UsesActionSetup=true;
            if(type.StartsWith("InputSystem.PlayerInputManager",StringComparison.Ordinal))RequirePlayerManager();
            if(type=="InputSystem.Users.InputUser"&&name.Contains("UnpairedDevice"))RequireUnpairedEvents();
            if(type.StartsWith("InputSystem.PlayerInput",StringComparison.Ordinal))
                UsesPlayers=UsesInputUsers=UsesBindingDetails=UsesCollections=true;
            if(type=="InputSystem.InputSystem"&&name=="get_actions")UsesProjectActions=true;
            if(type.StartsWith("InputSystem.Users.InputUser",StringComparison.Ordinal)||
                type.StartsWith("InputSystem.InputControlList",StringComparison.Ordinal)||
                type.StartsWith("InputSystem.InputControlScheme",StringComparison.Ordinal)||
                type.StartsWith("InputSystem.IInputActionCollection",StringComparison.Ordinal)||type=="InputSystem.PlayerInput")
                UsesInputUsers=UsesBindingDetails=UsesCollections=true;
            if(type.StartsWith("InputSystem.InputActionRebindingExtensions",StringComparison.Ordinal)){
                UsesRebinding=true;
                // Remaps can select a hand even on keyboard-only assets.
                if(name is "PerformInteractiveRebinding" or "ApplyBindingOverride" or "LoadBindingOverridesFromJson" or "Start")UsesHands=true;
            }
            if(UsesRebinding||UsesActionSetup||type=="InputSystem.InputBinding"||type=="InputSystem.InputBindingComposite"||type.StartsWith("InputSystem.InputControlScheme",StringComparison.Ordinal)||
                type.StartsWith("InputSystem.",StringComparison.Ordinal)&&
                (name is "FindBinding" or "get_devices" or "set_devices" or "get_bindingMask" or "set_bindingMask" or "get_controlSchemes" or "FindControlScheme" or "FindControlSchemeIndex" or "IsUsableWithDevice")||
                type.StartsWith("InputSystem.",StringComparison.Ordinal)&&
                (name=="get_bindings"||name=="get_id"||name=="get_asset"||name=="get_actionMaps"||name=="get_actionReference"))
                UsesBindingDetails=true;
            if(t==typeof(TouchScreenKeyboard)||
                (t==typeof(Input)||type=="EventSystems.BaseInput")&&
                (name=="get_inputString"||name=="get_imeIsSelected"||name.EndsWith("compositionString",StringComparison.Ordinal)||
                 name.EndsWith("imeCompositionMode",StringComparison.Ordinal)||name.EndsWith("compositionCursorPos",StringComparison.Ordinal)))
                UsesSoftInput=true;
            if(type=="EventSystems.BaseInput"&&name.IndexOf("touch",StringComparison.OrdinalIgnoreCase)>=0)
                UsesTouches=UsesInput=UsesHands=true;
            if(type=="PolySpecs.SpatialInput"&&name=="TryGetSource")UsesTouches=UsesInput=UsesHands=true;
            if(type=="Touch"||type=="Input"&&name.IndexOf("touch",StringComparison.OrdinalIgnoreCase)>=0||
                type=="InputSystem.Touchscreen"||type=="InputSystem.Controls.TouchControl"||
                type.StartsWith("InputSystem.EnhancedTouch.",StringComparison.Ordinal)){
                UsesTouches=true;UsesInput=true;UsesHands=true;
            }
            if((type=="InputSystem.InputAction"&&name==".ctor")||type=="InputSystem.InputActionSetupExtensions")UsesHands=true;
            if(type=="PolySpecs.SpatialInput"||type=="PolySpecs.SpecsHands"||type=="PolySpecs.SpecsSurface"||
               type.StartsWith("XR.",StringComparison.Ordinal)&&!ARNamespace(t)&&!type.StartsWith("XR.Interaction.Toolkit.Utilities.Tweenables.",StringComparison.Ordinal)&&!scripts.Contains(t.Assembly)||type=="SubsystemManager")UsesHands=true;
            // The package's InputDevice hooks have empty base bodies. A
            // virtual call still dispatches to the retained managed override.
            if(!ctor&&!dispatch&&(type=="InputSystem.InputDevice"&&name is ".ctor" or "MakeCurrent" or "OnAdded" or "OnRemoved"||
                type=="InputSystem.InputControl"&&name=="FinishSetup"))return "void 0";
            // The native base callbacks are empty. A managed override may call base.
            if(t==typeof(StateMachineBehaviour)&&name.StartsWith("OnState",StringComparison.Ordinal)&&!dispatch)return "void 0";
            if(!ctor&&name==".ctor"&&(type=="Rendering.Universal.ScriptableRendererFeature"||type=="Rendering.ContextItem"))return "void 0";
            if(!ctor&&name==".ctor"&&(t==typeof(UnityEngine.Playables.PlayableAsset)||type=="Timeline.TrackAsset"||type=="Timeline.Marker"))return "void 0";
            if(!ctor&&name==".ctor"&&type=="XR.Interaction.Toolkit.Interactors.XRSocketInteractor")return "void 0";
            if(!ctor&&name==".ctor"&&type.StartsWith("XR.Interaction.Toolkit.Interactables.",StringComparison.Ordinal)&&
                (t.Name=="XRBaseInteractable"||t.Name=="XRSimpleInteractable"||t.Name=="XRGrabInteractable"))return "void 0";
            if(!ctor&&name==".ctor"&&(EditorType(t)==typeof(UnityEngine.UI.Selectable)||t==typeof(MonoBehaviour)||t==typeof(ScriptableObject)||t==typeof(StateMachineBehaviour)||t==typeof(UnityEngine.Tilemaps.TileBase)))return "void 0";
            if(t==typeof(IDisposable)&&name=="Dispose"){
                LinkDisposal();
                return "R.release("+self+")";
            }
            // The concrete layout of a closed type is known at export. Ask
            // the installed CLR before lowering the storage to script values.
            if(t==typeof(System.Runtime.CompilerServices.RuntimeHelpers)&&name=="IsReferenceOrContainsReferences"&&
                m.IsStatic&&m.IsGenericMethod&&!m.ContainsGenericParameters&&args.Length==0)
                return (bool)m.Invoke(null,null)?"1":"0";
            if(t==typeof(System.Runtime.CompilerServices.RuntimeHelpers)&&name=="GetHashCode"&&m.IsStatic&&args.Length==1){
                UsesValueContracts=true;
                return "R.boxes.identityHash("+args[0]+")";
            }
            if(t.FullName=="System.Runtime.CompilerServices.Unsafe"&&name=="AsRef"&&m.IsStatic&&
                m.IsGenericMethod&&args.Length==1&&m.GetParameters()[0].ParameterType.IsByRef&&
                m is MethodInfo refMethod&&refMethod.ReturnType==m.GetParameters()[0].ParameterType)
                return "("+args[0]+")";
            if(t==typeof(System.Runtime.CompilerServices.RuntimeHelpers)&&name=="InitializeArray")return "R.initializeArray("+string.Join(",",args)+")";
            // Every closed delegate carries a target and a method slot,
            // including delegates defined in another package or Unity module.
            // Resolve the actual method through Target, never a string name.
            if(type=="UI.InputField"&&name is "get_caretPositionInternal" or "get_caretSelectPositionInternal")
                return "R.ui.text.caret("+self+","+(name=="get_caretPositionInternal"?"true":"false")+")";
            if(CollectionsModule(t)&&t.Namespace=="Unity.Collections"){
                if(type=="Unity.Collections.AllocatorManager")return AllocatorCall(m,args);
                if(type is "Unity.Collections.RewindableAllocator" or "Unity.Collections.AllocatorHelper`1" or "Unity.Collections.AllocatorManager+Range"||
                    type=="Unity.Collections.AllocatorManager+AllocatorHandle"&&name is "TryAllocateBlock" or "AllocateBlock" or "Try" or "Dispose")
                    return ArenaCall(m,self,arguments);
                if(type=="Unity.Collections.AllocatorManager+AllocatorHandle"&&name=="Equals"&&m.GetParameters()[0].ParameterType==typeof(Unity.Collections.Allocator)){
                    UsesBuffers=true;
                    return "R.buffers.call("+Quote(type)+",\"EqualsAllocator\","+self+","+arguments+")";
                }
            }
            if(type=="Unity.Collections.Memory+Unmanaged"&&CollectionsModule(t))return KernelAllocation(m,arguments);
            if(OwnedSubstring(m,args) is string slice)return slice;
            // A retained managed constructor invoked via newobj needs a
            // real receiver even if its parent type has native methods.
            if(ctor&&EngineBody(m)){
                Observe(t);
                return "R.make("+Quote(type)+","+Id(m)+","+arguments+",-1)";
            }
            if(ctor&&providerBodies.Contains((t,name))){
                EnsureInitializer(t);
                Observe(t);
                return "R.make("+Quote(type)+","+Id(m)+","+arguments+",-1)";
            }
            // AssetBundleRequest has a native GetResult override, including
            // when accessed through a reference to its ResourceRequest base.
            // User overrides still get first refusal in NativeVirtual.
            if(dispatch&&t==typeof(ResourceRequest)&&name=="GetResult")
                return "("+self+".$type==='AssetBundleRequest'?R.files.call('get_asset',"+self+"):R.run("+Id(m)+",["+self+"]))";
            if(EngineBody(m)&&m.IsStatic)return "R.run("+Id(m)+","+arguments+")";
            if(EngineBody(m))return "R.run("+Id(m)+",["+self+(args.Length>0?","+string.Join(",",args):"")+"])";
            // The common base classes are shared with the platform-backed
            // providers. The registry routes their public methods by owner.
            if(!m.IsStatic&&m.IsPublic&&(
                t==typeof(UnityEngine.SubsystemsImplementation.SubsystemWithProvider)&&name is "Start" or "Stop" or "Destroy" or "get_running"||
                t==typeof(UnityEngine.SubsystemsImplementation.SubsystemDescriptorWithProvider)&&name=="get_id"))
                return "R.call("+Quote(type)+","+Quote(name)+","+self+","+arguments+")";
            if(Compiles(t)&&!NativeFaceCall(m)&&!(t==typeof(Attribute)&&m.IsStatic&&m.IsPublic)||typeof(MulticastDelegate).IsAssignableFrom(t))
            {
                if(typeof(MulticastDelegate).IsAssignableFrom(t)){
                    if(ctor&&args.Length==2){
                        runtimeSources.Add(t);
                        return "({id:"+args[1]+",receiver:"+args[0]+",args:"+t.GetMethod("Invoke").GetParameters().Length+",$type:"+Quote(RuntimeKey(t))+"})";
                    }
                    if(name=="Invoke")return "R.broadcast("+self+","+arguments+")";
                    throw new NotSupportedException("Asynchronous delegate invocation requires Play to Lens.");
                }
                EnsureInitializer(t);
                if(ctor)
                {
                    Observe(t);
                    var cursor="-1";
                    if(typeof(System.Collections.IEnumerator).IsAssignableFrom(t)){
                        var map=t.GetInterfaceMap(typeof(System.Collections.IEnumerator));
                        int Slot(string member)=>Id(map.TargetMethods[Array.FindIndex(map.InterfaceMethods,f=>f.Name==member)]);
                        cursor=Slot("MoveNext").ToString(CultureInfo.InvariantCulture);
                        // Roslyn's yield iterators store Current directly. User
                        // classes can compute it, implement it explicitly, or
                        // inherit the implementation from a base type.
                        if(!t.IsDefined(typeof(System.Runtime.CompilerServices.CompilerGeneratedAttribute),false)||
                            t.GetField("<>2__current",Instance)==null)
                            cursor+=","+Slot("get_Current")+","+Slot("Reset");
                    }
                    return "R.make("+Quote(type)+","+Id(m)+","+arguments+","+cursor+")";
                }
                var actual=dispatch&&t.IsInterface?"R.receiver("+self+")":self;
                var all=m.IsStatic?arguments:"["+actual+(args.Length>0?","+string.Join(",",args):"")+"]";
                var target=m is MethodInfo mi?Target(mi,self,dispatch):Id(m).ToString();
                // A managed provider and a platform service can expose
                // the same concrete class. Resolve by receiver at runtime.
                if(!m.IsStatic&&m.IsPublic&&
                   (typeof(ISubsystem).IsAssignableFrom(t)||typeof(ISubsystemDescriptor).IsAssignableFrom(t)))
                    return "R.subsystem("+target+","+Quote(name)+","+all+")";
                return "R.run("+target+","+all+")";
            }
            if(ModuleName(t.Assembly)=="UnityEngine.UIElementsModule"&&
                ((type is "UIElements.EventBase`1" or "UIElements.MouseEventBase`1")&&
                    TypeKey(t.GetGenericArguments()[0])=="UIElements.ContextualMenuPopulateEvent"&&
                    name is "SetCreateFunction" or "GetPooled" or "set_modifiers" or "set_mousePosition" or "set_localMousePosition" or
                        "set_mouseDelta" or "set_button" or "set_clickCount" or ".ctor" or "PostDispatch"||
                (type,name) is ("UIElements.EventBase","Acquire" or "set_elementTarget") or
                    ("UIElements.PointerDeviceState","ReleaseAllButtons"))){
                UsesPanelMenus=UsesStyleSheets=UsesPanelPointers=UsesToolkit=true;
                var kind=t.IsGenericType?t.GetGenericArguments()[0]:null;
                if(kind!=null&&name is "SetCreateFunction" or "GetPooled" or ".ctor"){
                    if(types["$eventEnd"]==null)types["$eventEnd"]=new JObject();
                    var end=kind.GetMethod("PostDispatch",BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.DeclaredOnly);
                    if(end!=null)types["$eventEnd"][TypeKey(kind)]=Id(end);
                }
                return "R.toolkit.menuHost("+Quote(name)+","+self+","+arguments+","+
                    (kind==null?"null":Quote(TypeKey(kind)))+")";
            }
            // The public menu API runs as player IL. These internal panel
            // operations supply only the host state read by those methods.
            if(type.StartsWith("UIElements.",StringComparison.Ordinal)&&ModuleName(t.Assembly)=="UnityEngine.UIElementsModule"&&
                (type,name) is ("UIElements.VisualElement","GetRoot" or "get_pseudoStates" or "set_pseudoStates" or "get_layoutSize" or "get_computedStyle") or
                    ("UIElements.VisualElementExtensions","FindRootPanelComponent") or
                    ("UIElements.IPanelComponent","get_panelSettings") or
                    ("UIElements.PointerCaptureHelper","PreventCompatibilityMouseEvents") or
                    ("UIElements.UITKAccessibilityBridge","OnDropdownMenuOpened" or "OnDropdownMenuClosed") or
                    ("UIElements.ScrollView","get_isVerticalScrollDisplayed") or
                    ("UIElements.EventBase","get_elementTarget") or
                    ("UIElements.VisualElement","get_elementPanel") or
                    ("UIElements.BaseVisualElementPanel","get_contextualMenuManager") or
                    ("UIElements.UIElementsUtility","get_isOSXContextualMenuPlatform") or
                    ("UIElements.PointerMoveEvent","get_isPointerUp" or "get_isPointerDown") or
                    ("UIElements.FontDefinition","From") or
                    ("UIElements.ComputedStyle","get_width" or "get_unityFont" or "get_unityFontDefinition" or "get_fontSize")){
                UsesPanelMenus=UsesStyleSheets=UsesPanelSurfaces=UsesPanelNavigation=UsesToolkit=true;
                UsesFiles=UsesResourceIndex=true;
                return "R.toolkit.menuHost("+Quote(name)+","+self+","+arguments+")";
            }
            // Internal tracker calls are reachable from the installed
            // player struct. Keep these out of the public API inventory.
            if(t==typeof(RectTransform)&&!m.IsPublic&&name is "set_drivenByObject" or "get_drivenProperties" or "set_drivenProperties")
                return "R.layout.call(\"RectTransform\","+Quote(name)+","+self+","+arguments+")";
            if(t==typeof(SubsystemManager)&&!m.IsPublic&&name is
                "FindStandaloneSubsystemByDescriptor" or "AddStandaloneSubsystem" or "RemoveStandaloneSubsystem")
                return "R.call("+Quote(type)+","+Quote(name)+",null,"+arguments+")";
            if(!bindings.TryGetValue(type,out string members)||!members.Split(' ').Contains(name)){
                // A standard framework exception can use the common constructor
                // path even if it has no additional exposed properties.
                if(name==".ctor"&&typeof(Exception).IsAssignableFrom(t)&&type.EndsWith("Exception",StringComparison.Ordinal)&&
                   ((t.Assembly==typeof(Exception).Assembly||t.Assembly==typeof(System.IO.InvalidDataException).Assembly)&&
                    type.StartsWith("System.",StringComparison.Ordinal)||
                    t.Assembly==typeof(UnityException).Assembly&&t.Namespace=="UnityEngine")){
                    var signature=m.GetParameters().Select(p=>p.ParameterType).ToArray();
                    if(signature.Length==0||signature.SequenceEqual(new[]{typeof(string)})||
                        signature.SequenceEqual(new[]{typeof(string),typeof(Exception)})){
                        var bases=new JArray();
                        for(Type parent=t.BaseType;parent!=null&&parent!=typeof(object);parent=parent.BaseType)
                            bases.Add(TypeKey(parent));
                        types["$bases"]??=new JObject();
                        types["$bases"][type]=bases;
                        return "R.call("+Quote(type)+",\".ctor\","+(ctor?"null":self)+","+arguments+")";
                    }
                }
                // The CLR interface has no body of its own. For managed
                // implementations use the same closed dispatch table as a
                // player-defined interface, including explicit methods.
                if(dispatch&&t.IsInterface&&m is MethodInfo contract&&contract.IsAbstract&&
                    (t.Assembly==typeof(object).Assembly||t.Namespace?.StartsWith("System.",StringComparison.Ordinal)==true||
                     callbackContracts.Contains(type))&&
                    !m.ContainsGenericParameters&&!m.IsStatic){
                    managedInterfaces.Add(contract);
                    var all="[R.receiver("+self+")"+(args.Length>0?","+string.Join(",",args):"")+"]";
                    return "R.run(R.method("+VirtualSlot(contract)+","+self+"),"+all+")";
                }
                throw new NotSupportedException("No standalone binding for "+type+"."+name+". Use Play to Lens or a supported equivalent.");
            }
            var pars=m.GetParameters();
            // Reflection, Unity component factories and conversion services
            // consume metadata keys. Keep Type as a first-class object in
            // managed code and generic containers (including List<Type>).
            if(!m.IsGenericMethod&&!t.IsGenericType){
                if(!m.IsStatic&&(t==typeof(Type)||t==typeof(MemberInfo)||t==typeof(ICustomAttributeProvider)||t==typeof(IReflect))){
                    UsesValueContracts=true;
                    self="R.boxes.typeKey("+self+")";
                }
                for(int j=0;j<pars.Length;j++){
                    var input=pars[j].ParameterType;
                    if(input!=typeof(Type)&&input!=typeof(Type[])&&input!=typeof(MemberInfo)&&input!=typeof(ICustomAttributeProvider))continue;
                    UsesValueContracts=true;
                    args[j]=(input==typeof(Type[])?"R.boxes.typeKeys(":"R.boxes.typeKey(")+args[j]+")";
                    arguments="["+string.Join(",",args)+"]";
                }
            }
            // An in parameter reaches a native binding as a readonly managed
            // address. Read its value once, just as the by-value overload
            // would. Managed calls above keep the address. ref/out parameters,
            // span views and methods returning a reference also keep theirs.
            if(t.Assembly==typeof(Vector3).Assembly&&!(m is MethodInfo alias&&alias.ReturnType.IsByRef)){
                for(int i=0;i<pars.Length;i++){
                    var p=pars[i];
                    if(!p.ParameterType.IsByRef||!p.IsIn||p.IsOut)continue;
                    var element=p.ParameterType.GetElementType();
                    if(!element.IsValueType||element.IsByRefLike||
                       !p.IsDefined(typeof(System.Runtime.CompilerServices.IsReadOnlyAttribute),false))continue;
                    args[i]="R.get("+args[i]+")";
                }
                arguments="["+string.Join(",",args)+"]";
            }
            if(t==typeof(Math)){
                if(pars.Any(p=>p.ParameterType==typeof(decimal)))UsesDecimal=UsesInt64=true;
                if(name=="BigMul"||pars.Any(p=>p.ParameterType==typeof(long)||p.ParameterType==typeof(ulong)))UsesInt64=true;
            }
            if(MemoryCall(m,t,type,name,ctor,pars,self,arguments) is string memoryCode)return memoryCode;
            // Fold Unity's named palette in the editor. Each property must
            // produce a fresh value type, even for repeated reads in a frame.
            if(t==typeof(Color)&&name.StartsWith("get_",StringComparison.Ordinal)&&m.IsStatic&&
                m is MethodInfo swatch&&swatch.ReturnType==typeof(Color)&&pars.Length==0){
                var color=(Color)swatch.Invoke(null,null);
                return "R.color("+Constant(color.r)+","+Constant(color.g)+","+Constant(color.b)+","+Constant(color.a)+")";
            }
            if(type is "UI.Mask" or "UI.RectMask2D" or "UI.ClipperRegistry" or "UI.Clipping" or "UI.MaskUtilities" or "UI.IMaskable" or "UI.IClipper" or "UI.IClippable"||
               type=="UI.MaskableGraphic"&&name is "Cull" or "SetClipRect" or "SetClipSoftness" or "get_isMaskingGraphic" or "set_isMaskingGraphic"||
               type=="CanvasRenderer"&&(name.EndsWith("RectClipping",StringComparison.Ordinal)||
                    name.EndsWith("_clippingSoftness",StringComparison.Ordinal)||name.EndsWith("_isMask",StringComparison.Ordinal)||name=="get_hasMoved"))
                UsesCanvasClipping=UsesGraphicMeshes=UsesMeshes=true;
            if((type=="UI.Graphic"||type=="UI.MaskableGraphic")&&(name=="Raycast"||name=="get_depth")||type=="EventSystems.EventSystem"&&name=="RaycastAll"||
               type is "UI.GraphicRaycaster" or "EventSystems.BaseRaycaster" or "EventSystems.PhysicsRaycaster" or "EventSystems.Physics2DRaycaster")
                UsesRaycasters=true;
            if(type=="XR.Interaction.Toolkit.UI.TrackedDeviceGraphicRaycaster"){
                UsesRaycasters=UsesHands=true;
                if(name=="set_checkFor2DOcclusion")UsesQueries2D=true;
            }
            if(type=="UI.GraphicRaycaster"&&name=="set_blockingObjects")RaycasterEditsBlocking=true;
            if(type=="TextGenerator"||type=="UI.Text"&&name is
               ("get_cachedTextGenerator" or "get_cachedTextGeneratorForLayout" or "GetGenerationSettings")){
                UsesGenerator=UsesWorldText=UsesTypography=MeasuresText=UsesGraphicMeshes=true;
                QueriesGlyphs=ResizesText=RestylesText=LegacyFont=true;
            }
            bool catalogOnly=type=="Font"&&name is ("GetOSInstalledFontNames" or "GetPathsToOSFonts");
            if(!catalogOnly&&type is ("UI.Text" or "Font" or "UI.Shadow"))UsesTypography=true;
            if(type=="TextMesh"||type=="Font"&&!catalogOnly&&name is not ("get_dynamic" or "get_ascent" or "get_fontSize" or "get_lineHeight")){
                UsesWorldText=UsesTypography=true;
                if(name=="set_fontSize")ResizesText=true;
                if(name is "set_fontStyle" or "set_richText")RestylesText=true;
                if(name=="set_text")ChangesLabels=true;
                if(name is "CreateDynamicFontFromOSFont" or "set_fontNames"||type=="Font"&&name==".ctor")UsesFontLookup=true;
                if(name is "GetCharacterInfo" or "get_characterInfo" or "RequestCharactersInTexture" or "CreateDynamicFontFromOSFont" or "set_fontNames"||type=="Font"&&name==".ctor")
                    QueriesGlyphs=ResizesText=RestylesText=true;
            }
            if(type=="UI.InputField"&&name is "OnUpdateSelected" or "ProcessEvent")
                UsesIMGUI=UsesKeyEvents=UsesCopyBuffer=true;
            if(type=="UI.Text"){
                if(name=="get_preferredWidth"||name=="get_preferredHeight")MeasuresText=true;
                if(name=="set_fontSize"||name=="set_resizeTextForBestFit"||name=="set_resizeTextMaxSize"||name=="set_resizeTextMinSize")ResizesText=true;
                if(name=="set_fontStyle"||name=="set_supportRichText")RestylesText=true;
                if(name=="set_resizeTextForBestFit")MeasuresText=true;
            }
            if(type=="UI.LayoutUtility"||type.StartsWith("UI.ILayout",StringComparison.Ordinal)){
                MeasuresLayout=true;
                LayoutQueries();
            }
            if(type=="UI.Graphic"&&name=="get_workerMesh")UsesGraphicMeshes=UsesMeshes=true;
            if(type=="UI.VertexHelper"){
                UsesGraphicMeshes=true;
                if(name=="FillMesh"||name==".ctor"&&pars.Length>0)UsesMeshes=true;
            }
            if(type=="UI.Graphic"&&(name=="get_defaultGraphicMaterial"||name.EndsWith("Callback",StringComparison.Ordinal)))UsesGraphicMeshes=true;
            if((type=="UI.Graphic"||type=="UI.MaskableGraphic")&&
                name is "OnBeforeTransformParentChanged" or "OnTransformParentChanged")UsesGraphicMeshes=true;
            if(type is "UI.ICanvasElement" or "UI.CanvasUpdateRegistry")usesCanvasElements=UsesGraphicMeshes=UsesMeshes=true;
            if(type=="CanvasRenderer"||type=="UI.GraphicRegistry"||
                type=="Canvas"&&(name.Contains("RenderCanvases")||name is "GetDefaultCanvasMaterial" or "GetDefaultCanvasTextMaterial" or "GetETC1SupportedCanvasMaterial"))
                UsesGraphicMeshes=UsesMeshes=true;
            if(type=="UI.Graphic"&&name=="OnPopulateMesh"){
                if(pars.Length!=1||!SameClosedType(pars[0].ParameterType,typeof(UnityEngine.UI.VertexHelper))&&pars[0].ParameterType!=typeof(UnityEngine.Mesh))
                    throw new NotSupportedException("Use OnPopulateMesh(VertexHelper) or the legacy OnPopulateMesh(Mesh) signature.");
                if(pars[0].ParameterType==typeof(UnityEngine.Mesh))UsesMeshes=true;
                UsesGraphicMeshes=true;
            }
            if(type is "Unity.Jobs.LowLevel.Unsafe.JobsUtility" or "Unity.Jobs.LowLevel.Unsafe.JobsUtility+JobScheduleParameters"||
               type=="Unity.Collections.CollectionHelper"&&name=="CheckReflectionDataCorrect")return JobUtilityCall(m,self,arguments);
            if(t.Namespace is "Unity.Jobs" or "UnityEngine.Jobs" or "UnityEngine.ParticleSystemJobs")return JobCall(m,self,arguments);
            if(NativeTextType(t))return NativeTextCall(m,self,arguments);
            if(BitStorageType(t))return BitStorageCall(m,self,arguments);
            if(t.Namespace=="Unity.Collections"&&FixedFamily(t))return InlineCall(m,self,arguments,args);
            if(t.Namespace=="Unity.Collections"||CollectionOperation(t)||TableType(t)||StreamType(t)||UnsafeContainer(t)||DataStreamType(t)){
                // A C# in/ref/out argument may be a dereferenced T*, not a
                // managed reference. Adapt it at the call boundary using
                // the declared parameter layout, preserving write-through.
                for(int i=0;i<pars.Length;i++){
                    var p=pars[i].ParameterType;
                    if(p.IsPointer){
                        // &local can arrive as a managed byref even without a
                        // conv.u instruction. Preserve its storage at the
                        // pointer boundary instead of unboxing its value.
                        EnableAddresses();
                        args[i]="R.pointers.convert("+args[i]+")";
                        continue;
                    }
                    if(!p.IsByRef||RawLayout(p.GetElementType(),false) is not string shape)continue;
                    EnableAddresses();
                    args[i]="R.pointers.argument("+args[i]+","+shape+")";
                }
                return BufferCall(m,self,"["+string.Join(",",args)+"]");
            }
            if(t.Namespace=="Unity.Mathematics"||EngineNumericConversion(m,pars))
                return NumericCall(m,self,arguments,args);
            if(pars.Any(p=>IsBuffer(p.ParameterType))){
                for(int i=0;i<pars.Length;i++)if(IsBuffer(pars[i].ParameterType))
                    args[i]=BufferParameter(m,pars[i],args[i]);
                arguments="["+string.Join(",",args)+"]";
            }
            if(type=="Event"||type.StartsWith("GUI",StringComparison.Ordinal)){
                UsesIMGUI=true;
                if(type=="Event")UsesKeyEvents=true;
                if(type=="GUIUtility"&&name.EndsWith("_systemCopyBuffer",StringComparison.Ordinal))UsesCopyBuffer=true;
                if((type=="GUI"||type=="GUILayout")&&(name=="TextField"||name=="TextArea"||name=="PasswordField"))UsesGUIText=true;
                if((type=="GUI"||type=="GUILayout")&&
                    (name=="BeginClip"||name=="BeginGroup"||name=="BeginArea"||name=="BeginScrollView"||name=="Window"||name=="ModalWindow"))
                    UsesCanvasClipping=true;
                if(typeof(GUI.Scope).IsAssignableFrom(t))UsesCanvasClipping=true;
            }
            if((type=="Rendering.LocalKeyword"||name.EndsWith("Keyword",StringComparison.Ordinal))&&
                pars.Any(p=>p.ParameterType.Name=="RayTracingShader"))
                throw new NotSupportedException("Ray tracing shader variants are unavailable on this target.");
            if(type=="Graphics"&&name is ("RenderMeshInstanced" or "RenderSpriteInstanced")){
                var item=m.GetGenericArguments().Single();
                var source=pars[3].ParameterType;
                bool buffer=ClosedFamily(source,typeof(Unity.Collections.NativeArray<>));
                bool span=ClosedFamily(source,typeof(ReadOnlySpan<>));
                if(!source.IsArray&&!buffer&&!span&&!ClosedFamily(source,typeof(List<>)))
                    throw new NotSupportedException("Unsupported instance collection "+source+".");
                if(item!=typeof(Matrix4x4)){
                    // Unity recognizes these fields by name. The rest of
                    // a record remains available to the application's C#.
                    var record=item.GetFields(BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance);
                    if(!record.Any(f=>f.Name=="objectToWorld"&&f.FieldType==typeof(Matrix4x4)))
                        throw new NotSupportedException("Instance data must include a Matrix4x4 objectToWorld field.");
                    foreach(var field in record){
                        var expected=field.Name switch{
                            "spriteColor" when name=="RenderSpriteInstanced"=>typeof(Color),
                            "renderingLayerMask"=>typeof(uint),
                            "prevObjectToWorld"=>typeof(Matrix4x4),
                            _=>null
                        };
                        if(expected!=null&&field.FieldType!=expected)
                            throw new NotSupportedException("Instance field "+field.Name+" must be "+expected.Name+".");
                    }
                }
                if(buffer){CheckNativeElement(item);UsesBuffers=true;}
                if(span)UsesSpans=true;
            }
            if(type=="Graphics"&&(
                name=="Blit"&&(pars.Length<2||pars[1].ParameterType!=typeof(RenderTexture)||pars.Length!=2&&
                    !(pars.Length==4&&pars[2].ParameterType==typeof(Vector2))&&
                    !((pars.Length==3||pars.Length==4)&&pars[2].ParameterType==typeof(Material)))||
                (name=="SetRenderTarget"||name=="CopyTexture"||name=="ConvertTexture")&&pars[0].ParameterType.Name=="GraphicsTexture"))
                throw new NotSupportedException("Use a Texture or RenderTexture with a two-dimensional Blit. Native GraphicsTexture resources are unavailable.");
            if(type=="GL"&&name=="Clear"&&(pars.Length<3||pars[2].ParameterType!=typeof(Color)))
                throw new NotSupportedException("Use GL.Clear with a single color.");
            if(type=="Shader"&&name.Contains("Global")&&name.EndsWith("Texture",StringComparison.Ordinal)&&pars.Length>2)
                throw new NotSupportedException("Use the whole texture for scene globals.");
            if(type=="Tilemaps.Tilemap"&&name=="SetTiles"&&pars[0].ParameterType!=typeof(Vector3Int[])&&
               pars[0].ParameterType!=typeof(UnityEngine.Tilemaps.TileChangeData[])&&
               pars[0].ParameterType!=typeof(Unity.Collections.NativeArray<Vector3Int>))
                throw new NotSupportedException("SetTiles requires cell positions and tiles or TileChangeData.");
            if(type=="XR.Hands.Gestures.XRFingerShapeMath"&&pars.Length!=3)
                throw new NotSupportedException("Only the provider's default finger calibration is exported.");
            if(type=="Animation"&&name=="Play"&&pars.Length>0&&pars[0].ParameterType!=typeof(string))
                throw new NotSupportedException("Use the Play() or Play(clipName) overload.");
            if(type=="ParticlePhysicsExtensions"&&name=="GetCollisionEvents"&&
               (pars.Length!=3||pars[2].ParameterType!=typeof(List<ParticleCollisionEvent>)))
                throw new NotSupportedException("Use a List<ParticleCollisionEvent> for collision events.");
            if(type=="ParticleSystem"&&(name=="GetParticles"||name=="SetParticles"||name=="SetParticlesAndTrails")&&
               pars[0].ParameterType!=typeof(ParticleSystem.Particle[])&&!IsBuffer(pars[0].ParameterType))
                throw new NotSupportedException("Use a managed ParticleSystem.Particle array for particle access.");
            if((type=="LineRenderer"||type=="TrailRenderer")&&(name=="SetPositions"||name=="GetPositions"||name=="GetVisiblePositions"||name=="AddPositions")&&(pars.Length!=1||pars[0].ParameterType!=typeof(Vector3[])&&!IsBuffer(pars[0].ParameterType)))
                throw new NotSupportedException("Use an array of Vector3 positions for line updates.");
            if(type=="Material"&&name==".ctor"&&pars.Length==1&&pars[0].ParameterType==typeof(Material))
                UsesShaderInfo=true;
            if(type=="Material"&&name==".ctor"&&(pars.Length!=1||pars[0].ParameterType!=typeof(Material)&&pars[0].ParameterType!=typeof(Shader)))
                throw new NotSupportedException("Construct a material from a material asset or supported Shader.Find result.");
            if((type=="Material"||type=="MaterialPropertyBlock")&&
                ((name=="SetTexture"&&pars.Length!=2)||(name=="GetTexture"&&pars.Length!=1)))
                throw new NotSupportedException("Use the Texture overload for a single map.");
            if(type=="Shader"&&name=="Find")
                report.Warn("PS167",m.ToString(),"Shader.Find retains literal shader names resolved by Unity, exported material shaders and built-in mappings. Check isSupported and preview custom rendering.");
            if(type=="SubsystemManager"){
                var requestedType=m.IsGenericMethod?m.GetGenericArguments()[0]:null;
                var key=requestedType==null?"":TypeKey(requestedType);
                var descriptor=name is "GetSubsystemDescriptors" or "GetAllSubsystemDescriptors";
                bool all=name=="GetAllSubsystemDescriptors"||key is "ISubsystem" or "ISubsystemDescriptor" or
                    "SubsystemsImplementation.SubsystemWithProvider" or "SubsystemsImplementation.SubsystemDescriptorWithProvider";
                UsesCollections=true;
                if(name=="GetAllSubsystemDescriptors"||key is "ISubsystem" or "ISubsystemDescriptor" or
                    "IntegratedSubsystem" or "IntegratedSubsystemDescriptor" or
                    "XR.XRInputSubsystem" or "XR.XRInputSubsystemDescriptor"||
                    requestedType?.IsGenericType==true&&requestedType.Name is ("IntegratedSubsystem`1" or "IntegratedSubsystemDescriptor`1")&&
                    requestedType.GetGenericArguments()[0].Name is ("XRInputSubsystem" or "XRInputSubsystemDescriptor"))
                    RequireIntegratedInput();
                if(all||key is "XR.Hands.XRHandSubsystem" or "XR.Hands.XRHandSubsystemDescriptor"){
                    UsesHands=UsesBuffers=true;
                    types["$handProvider"]=true;
                }
                if(requestedType?.IsGenericType==true&&requestedType.Name is ("IntegratedSubsystem`1" or "IntegratedSubsystemDescriptor`1"))
                    ARType(requestedType.GetGenericArguments()[0]);
                if(descriptor&&key.EndsWith("Descriptor",StringComparison.Ordinal))
                    key=key.Substring(0,key.Length-"Descriptor".Length);
                if(key is "XR.XRMeshSubsystem" or "XR.ARSubsystems.XRPointCloudSubsystem" or "XR.ARSubsystems.XRAnchorSubsystem" or "XR.ARSubsystems.XRPlaneSubsystem" or
                    "XR.ARSubsystems.XRRaycastSubsystem" or "XR.ARSubsystems.XRImageTrackingSubsystem" or "XR.ARSubsystems.XRSessionSubsystem"){
                    ARType(requestedType);
                    UsesCollections=true;
                }
                else if(!all&&key!="XR.Hands.XRHandSubsystem"){
                    if(requestedType==null||!(descriptor?typeof(ISubsystemDescriptor):typeof(ISubsystem)).IsAssignableFrom(requestedType))
                        throw new NotSupportedException("Expected a player subsystem or descriptor.");
                    if(!requestedType.IsInterface&&!requestedType.IsAbstract)Observe(requestedType);
                }
            }
            if(type.StartsWith("XR.Interaction.Toolkit.",StringComparison.Ordinal)&&name=="GetLinePoints"&&
                (pars.Length!=2||pars[0].ParameterType!=typeof(Vector3[]).MakeByRefType()))
                throw new NotSupportedException("Use the GetLinePoints overload with a Vector3 array.");
            if(t==typeof(Guid)){
                UsesGuid=true;
                if(pars.Any(p=>p.ParameterType.IsByRefLike))UsesSpans=true;
            }
            if(type=="InputSystem.InputActionSetupExtensions+BindingSyntax"&&m.IsGenericMethod&&name!="WithProcessor"&&name!="WithInteraction")
                throw new NotSupportedException("Describe the interaction or processor by name.");
            if(type=="InputSystem.InputActionSetupExtensions"&&name=="AddBinding"&&TypeKey(pars[0].ParameterType)!="InputSystem.InputAction")
                throw new NotSupportedException("Add the binding to an action, so it has an unambiguous owner.");
            if(type.StartsWith("InputSystem.",StringComparison.Ordinal)&&name=="ReadValue"&&pars.Length!=0&&
                !(type=="InputSystem.InputBindingCompositeContext"&&m.IsGenericMethod)&&
                !(type=="InputSystem.InputBindingComposite`1"&&pars.Length==1&&pars[0].ParameterType.IsByRef))
                throw new NotSupportedException("Use ReadValue<T>() without an unsafe buffer.");
            if(type=="ParticleSystem+ShapeModule"&&(name.EndsWith("_shapeType",StringComparison.Ordinal)||
                name.IndexOf("mesh",StringComparison.OrdinalIgnoreCase)>=0||name.IndexOf("sprite",StringComparison.OrdinalIgnoreCase)>=0||
                name.Contains("texture")||name.Contains("normalOffset"))){
                UsesEmitterSources=true;
                if(name.Contains("meshRenderer"))ReadsFilters=UsesMeshes=true;
                if(name.EndsWith("_mesh",StringComparison.Ordinal))UsesMeshes=true;
                if(name.EndsWith("_texture",StringComparison.Ordinal))UsesPixels=true;
            }
            if(type is "Mesh+MeshData" or "Mesh+MeshDataArray" or "MeshLodRange" or "Mesh+LodSelectionCurve"||
               type=="Mesh"&&(name.Contains("MeshData")&&name!="UploadMeshData"||name.Contains("Lod")||
                  name.Contains("_lod")||pars.Any(p=>p.Name=="meshLod")))
                UsesMeshData=UsesBuffers=UsesValues=UsesMeshBuffers=UsesMeshes=true;
            if(type=="Mesh"&&name is "GetVertexBuffer" or "GetIndexBuffer" or "get_vertexBufferTarget" or "set_vertexBufferTarget" or "get_indexBufferTarget" or "set_indexBufferTarget")
                UsesCompute=UsesBuffers=UsesValues=UsesMeshBuffers=UsesMeshes=true;
            if(type=="CombineInstance"||type=="Mesh"&&(name=="CombineMeshes"||name.StartsWith("Optimize",StringComparison.Ordinal)||
                name.Contains("UVDistributionMetric")))
                UsesMeshAssembly=UsesValues=UsesMeshBuffers=UsesMeshes=true;
            if(type=="Rendering.VertexAttributeDescriptor"||type=="Rendering.SubMeshDescriptor"||
               type=="Mesh"&&(name.StartsWith("GetVertex",StringComparison.Ordinal)||name.StartsWith("SetVertex",StringComparison.Ordinal)||
                name is "SetIndexBufferData" or "SetIndexBufferParams" or "SetSubMesh" or "SetSubMeshes" or "GetSubMesh" or "get_vertexBufferCount" or "get_vertexAttributeCount")){
                UsesMeshBuffers=UsesMeshes=true;
                if(type=="Mesh"&&name=="SetSubMeshes"&&m.IsGenericMethod&&m.GetGenericArguments()[0]!=typeof(UnityEngine.Rendering.SubMeshDescriptor))
                    throw new NotSupportedException("Use SubMeshDescriptor elements for native submesh ranges.");
            }
            if(type=="MeshRenderer"&&name.EndsWith("_additionalVertexStreams",StringComparison.Ordinal))
                ReadsFilters=UsesMeshes=true;
            if(type=="Mesh"||type=="MeshFilter"||type=="Collider2D"&&name=="CreateMesh"||
               type=="GameObject"&&name=="AddComponent"&&m.IsGenericMethod&&(m.GetGenericArguments()[0]==typeof(MeshFilter)||m.GetGenericArguments()[0]==typeof(MeshRenderer))){
                UsesMeshes=true;
                if(type=="Collider2D")UsesColliderMeshes=true;
                if(type=="MeshFilter"&&name.StartsWith("get_",StringComparison.Ordinal))ReadsFilters=true;
            }
            if(type=="PhysicsShapeGroup2D"||type=="PhysicsShape2D"||type=="CustomCollider2D"||
               type=="Rigidbody2D"&&(name=="GetShapes"||name=="get_localToWorldMatrix")||
               type=="Collider2D"&&(name=="GetShapes"||name=="get_localToWorldMatrix"||name=="GetShapeBounds"||name=="GetShapeHash"||name=="CreateMesh")){
                if(pars.Any(p=>p.ParameterType.Name.StartsWith("NativeArray",StringComparison.Ordinal)))
                    UsesBuffers=true;
                UsesShapes2D=true;
            }
            if(type=="Physics2D"&&name is ("get_jobOptions" or "set_jobOptions"))UsesJobOptions2D=true;
            bool planar=type=="PhysicsScene2D"||type=="Physics2D"||type=="Collider2D"||type=="Rigidbody2D";
            bool queryBuffer=planar&&pars.Any(p=>p.ParameterType.IsArray||p.ParameterType.IsGenericType);
            if(type=="PhysicsScene2D"||type=="PhysicsSceneExtensions2D"||type=="Physics2D"&&
               (name=="get_defaultPhysicsScene"||name.StartsWith("GetRayIntersection",StringComparison.Ordinal))||
               type=="ContactFilter2D"||type=="ColliderDistance2D"||type.StartsWith("Rigidbody2D+Slide",StringComparison.Ordinal)||
               queryBuffer||planar&&(name=="Cast"||name=="Slide"||name=="Distance"||name.StartsWith("IsTouching",StringComparison.Ordinal)||
               name.StartsWith("BoxCast",StringComparison.Ordinal)||name.StartsWith("CircleCast",StringComparison.Ordinal)||
               name.StartsWith("CapsuleCast",StringComparison.Ordinal)||name.StartsWith("OverlapCapsule",StringComparison.Ordinal)||name.StartsWith("OverlapArea",StringComparison.Ordinal)||
               type!="Collider2D"&&(name=="ClosestPoint"||name=="OverlapPoint"&&type=="Rigidbody2D")))
                UsesQueries2D=true;
            // Subscription delegates such as Action<PhysicsScene, NativeArray<T>>
            // are not query result buffers.
            if(type=="Physics"&&pars.Any(p=>p.ParameterType.IsGenericType&&!typeof(Delegate).IsAssignableFrom(p.ParameterType)))
                throw new NotSupportedException("Unsupported query buffer.");
            if(type=="GameObject"&&name=="AddComponent"&&m.IsGenericMethod)FactoryType(m.GetGenericArguments()[0]);
            if(type=="ScriptableObject"&&name=="CreateInstance"&&m.IsGenericMethod)FactoryType(m.GetGenericArguments()[0],true);
            if((type=="Object"||type=="InputSystem.PlayerInput")&&(name=="Instantiate"||name=="InstantiateAsync")||
                type=="GameObject"&&name=="InstantiateGameObjects")
                RecordCopy(type=="Object"&&m.IsGenericMethod?m.GetGenericArguments()[0]:null);
            if(type.StartsWith("AsyncInstantiateOperation",StringComparison.Ordinal)||
               type=="Object"&&(name=="InstantiateAsync"||name=="Instantiate"&&pars.Any(p=>
                   p.ParameterType.Name=="InstantiateParameters"||p.ParameterType==typeof(UnityEngine.SceneManagement.Scene))))
                UsesSpawn=UsesScenes=true;
            if(type.StartsWith("AsyncInstantiateOperation",StringComparison.Ordinal)&&
               (name=="GetAwaiter"||type.EndsWith("+Awaiter",StringComparison.Ordinal)))
                UsesAwaitables=UsesScheduling=true;
            if(type=="GameObject"&&name=="CreatePrimitive" && !types.ContainsKey("$primitive"))types["$primitive"]=true;
            if(type=="Vector4"&&name=="op_Implicit"&&((MethodInfo)m).ReturnType==typeof(Vector2))arguments="["+args[0]+",\"Vector2\"]";
            if(m.IsGenericMethod){
                var requested=m.GetGenericArguments()[0];
                if(name.StartsWith("GetComponent",StringComparison.Ordinal)||name=="TryGetComponent")RequestQuery(requested);
                else RequestContract(requested);
                if((type=="GameObject"&&name=="AddComponent")||(type=="ScriptableObject"&&name=="CreateInstance"))
                    SceneType(requested);
            }
            string generic=m.IsGenericMethod?TypeKey(m.GetGenericArguments()[0]):"";
            if(type=="SubsystemManager"&&generic is ("IntegratedSubsystem`1" or "IntegratedSubsystemDescriptor`1")&&
                m.GetGenericArguments()[0].IsGenericType)
                generic+="<"+TypeKey(m.GetGenericArguments()[0].GetGenericArguments()[0])+">";
            string typeArgument=AudioProcessorAPI(type)?AudioPlan(m):Quote(generic);
            if(type=="Unity.Properties.ReflectedMemberProperty`2"&&name==".ctor")typeArgument=ReflectedProperty(m);
            if(type=="Unity.Properties.PropertyBag")typeArgument=PropertyRequest(m);
            if(type=="UIElements.BaseTreeView"&&m.IsGenericMethod){
                var payload=m.GetGenericArguments()[0];
                typeArgument="{key:"+Quote(TypeKey(payload))+",shape:"+ValueShape(payload).ToString(Formatting.None)+",initial:"+Default(payload)+"}";
            }
            if(type=="XR.InputFeatureUsage`1")typeArgument=Quote(TypeKey(t.GetGenericArguments()[0]));
            if(t.Namespace=="System.Linq.Expressions"&&name=="Lambda")
                typeArgument=LambdaSignature(m);
            if(m.IsGenericMethod&&type=="InputSystem.InputActionRebindingExtensions"&&name is "ApplyParameterOverride" or "GetParameterValue")
                typeArgument=ParameterSignature(m);
            if(type=="InputSystem.InputBindingCompositeContext"&&name=="ReadValue")
                typeArgument=CompositeReadSignature(m);
            if(type=="Screen"&&name=="SetResolution"&&pars.Length>=3)
                typeArgument=Quote(TypeKey(pars[2].ParameterType));
            if(type=="InputSystem.Utilities.PrimitiveValue"&&name=="From"&&m.IsGenericMethod){
                var value=m.GetGenericArguments()[0];
                typeArgument=Quote(TypeKey(value.IsEnum?Enum.GetUnderlyingType(value):value));
            }
            if(type=="XR.ARSubsystems.TrackableChanges`1")typeArgument=Quote(TypeKey(t.GetGenericArguments()[0]));
            if(type=="XR.ARSubsystems.BoundedPlane"&&name==".ctor"&&pars.Length>=9)
                typeArgument=Quote(TypeKey(pars[8].ParameterType));
            if(t==typeof(decimal)&&m is MethodInfo dc)typeArgument=Quote(TypeKey(dc.ReturnType));
            if(type=="AddressableAssets.AssetReferenceT`1"||type=="ResourceManagement.AsyncOperations.AsyncOperationHandle`1")
                typeArgument=Quote(AddressResult(t.GetGenericArguments()[0]));
            if((name=="LoadAssetAsync"&&type.StartsWith("AddressableAssets.",StringComparison.Ordinal)||
                name=="Convert"&&type=="ResourceManagement.AsyncOperations.AsyncOperationHandle")&&m.IsGenericMethod)
                typeArgument=Quote(AddressResult(m.GetGenericArguments()[0]));
            if(playableType!=null)typeArgument=Quote(playableType);
            if(type=="UIElements.MeshGenerationContext"&&name=="DrawMesh")
                typeArgument=Quote(TypeKey(pars[pars.Length-1].ParameterType));
            if((type=="UIElements.BindingId"||type=="RenderingLayerMask")&&name=="op_Implicit")typeArgument=Quote(TypeKey(((MethodInfo)m).ReturnType));
            if(type=="Unity.Properties.TypeConversion"&&m.IsGenericMethod)
                typeArgument=ConversionDescriptor(m);
            if(type=="Unity.Properties.PropertyContainer"&&m.IsGenericMethod)
                PathTypes(m.GetGenericArguments()[0]);
            if((type=="Unity.Properties.PropertyContainer"||
                type=="UIElements.ConverterGroup"||type=="UIElements.ConverterGroups")&&m.IsGenericMethod)
                typeArgument=type=="Unity.Properties.PropertyContainer"&&m.GetGenericArguments().Length==2&&
                    name is ("GetValue" or "TryGetValue" or "SetValue" or "TrySetValue")
                    ?ConversionDescriptor(m)
                    :Quote(string.Join("|",m.GetGenericArguments().Select(BindingType)));
            if(type.StartsWith("XR.Interaction.Toolkit.Inputs.Readers.",StringComparison.Ordinal)&&t.IsGenericType)
                typeArgument=Quote(TypeKey(t.GetGenericArguments()[0]));
            if(type=="XR.Interaction.Toolkit.Utilities.ComponentLocatorUtility`1")typeArgument=Quote(TypeKey(t.GetGenericArguments()[0]));
            if(type=="Pool.CollectionPool`2"){
                var container=t.GetGenericArguments()[0];
                var kind=TypeKey(container);
                if(!new[]{"System.Collections.Generic.HashSet`1","System.Collections.Generic.List`1","System.Collections.Generic.Dictionary`2",
                    "System.Collections.Generic.Queue`1","System.Collections.Generic.Stack`1"}.Contains(kind))
                    throw new NotSupportedException("No dynamic allocation for pooled collection "+kind+".");
                typeArgument=Quote(SignatureType(container));
            }
            if(type=="System.Nullable`1")typeArgument=Default(t.GetGenericArguments()[0]);
            if(collection){
                var elements=m.IsGenericMethod?m.GetGenericArguments():t.GetGenericArguments();
                var entry=elements.Length>0?elements[0]:typeof(object);
                if((name=="TryGetValue"||name=="TryRemove"||name=="Remove")&&elements.Length>1)entry=elements[1];
                typeArgument=name.StartsWith("Try",StringComparison.Ordinal)||name.EndsWith("OrDefault",StringComparison.Ordinal)||
                    name=="Find"||name=="FindLast"||name=="Remove"&&pars.Length>1?Default(entry):"null";
                if(name=="GetEnumerator"&&m is MethodInfo cursor&&t.Namespace=="System.Collections.Generic"){
                    // A generic iterator can escape through non-generic
                    // IEnumerator. Preserve the declared element type even
                    // when the next value is zero, null or an integer-valued float.
                    var result=cursor.ReturnType;
                    var contract=result.GetInterfaces().Prepend(result).FirstOrDefault(i=>
                        i.IsGenericType&&i.GetGenericTypeDefinition()==typeof(IEnumerator<>));
                    if(contract!=null){
                        var element=contract.GetGenericArguments()[0];
                        typeArgument="{shape:"+ValueShape(element).ToString(Formatting.None)+",initial:"+Default(element)+
                            ",valueType:"+(result.IsValueType?"true":"false")+"}";
                    }
                }
            }
            if(GraphicsSignature(type,name,pars) is string graphicsSignature)typeArgument=Quote(graphicsSignature);
            string param=pars.Length>0?TypeKey(pars[0].ParameterType):"";
            string second=pars.Length>1&&(type is "Transform" or "TransformHandle")&&name=="Rotate"?","+Quote(TypeKey(pars[1].ParameterType)):"";
            if(type=="UIElements.WorldSpaceInput"&&name=="Pick3D"&&pars.Length==3&&pars[2].IsOut)
                second=","+Quote(pars[2].ParameterType.GetElementType()?.Name??"");
            if(type=="Object"&&(name=="InstantiateAsync"||name=="Instantiate"&&pars.Any(p=>
                p.ParameterType.Name=="InstantiateParameters"||p.ParameterType==typeof(UnityEngine.SceneManagement.Scene))))
                second=","+Quote(string.Join("|",pars.Skip(1).Select(p=>p.ParameterType.Name)));
            // 4.x has both (mode, activate, priority, release) and
            // (mode, release, activate, priority). Both enums lower to int.
            if(type=="AddressableAssets.Addressables"&&name=="LoadSceneAsync"&&pars.Length>2)
                second=","+Quote(pars[2].ParameterType.Name);
            if(type=="AddressableAssets.Addressables"&&name=="LoadAssetsAsync"&&pars.Length>1)
                second=","+Quote(TypeKey(pars[1].ParameterType));
            if(type=="Texture2D"||type=="Cubemap"||type=="ImageConversion")second=PixelOverload(m,pars);
            if(type=="ScreenCapture"&&pars.Any(p=>p.ParameterType.Name=="StereoScreenCaptureMode"))second=",true";
            if(ComputeAPI(type,name))second=ComputeOverload(m,type,pars);
            if(collection&&name=="Sort")UsesOrdering=true;
            if(collection)second=CollectionComparison(m,t,name,pars)??second;
            if(t==typeof(TimeZoneInfo)&&name=="CreateCustomTimeZone"&&pars.Length!=4)
                throw new NotSupportedException("Use UTC, the local zone, or a fixed offset without custom adjustment rules.");
            if((t==typeof(string)||t==typeof(StringBuilder))&&pars.Any(p=>p.ParameterType.IsPointer)){
                EnableAddresses();
                if(t==typeof(string)&&name==".ctor"&&pars[0].ParameterType==typeof(sbyte).MakePointerType()){
                    UsesTextConversion=UsesValueContracts=true;
                    return "R.textConversion.readString("+string.Join(",",args)+")";
                }
                if(t==typeof(StringBuilder)&&name=="Append"&&pars.Length==2&&pars[0].ParameterType==typeof(char).MakePointerType())
                    return "R.call('System.Text.StringBuilder','Append',"+self+",[R.pointers.readString("+args[0]+",0,"+args[1]+")],null,'System.String')";
                throw new NotSupportedException("Unsupported pointer text operation "+m);
            }
            if((web||t==typeof(Math)||t==typeof(System.MathF)||ARNamespace(t)||t.Namespace=="System.Text.RegularExpressions"||DateApi(t)||NumericType(t)||ConvertValue(t,name)||t==typeof(TimeSpan)||t==typeof(decimal)||t==typeof(string)||t==typeof(StringBuilder)||t==typeof(char)||type.StartsWith("System.Threading.",StringComparison.Ordinal))&&pars.Length>0)second=","+Quote(string.Join("|",pars.Select(p=>TypeKey(p.ParameterType))));
            if(type=="XR.ARSubsystems.XRCpuImage+AsyncConversion"&&name=="GetData"&&m.IsGenericMethod)
                second=",{layout:"+StorageLayout(m.GetGenericArguments()[0])+"}";
            if((type=="System.Threading.AsyncLocal`1"||type=="System.Threading.ThreadLocal`1")&&name==".ctor")second=","+Default(t.GetGenericArguments()[0]);
            // callvirt should reach an authored uGUI event override. An
            // explicit base.OnSubmit/OnSelect is a direct call and must stop
            // at the native implementation to avoid recursing into the script.
            if(dispatch&&(type=="UI.Button"||type=="UI.Selectable")&&name.StartsWith("On",StringComparison.Ordinal))
                second=",true";
            if(name=="SendMessage"||name=="BroadcastMessage"||name=="SendMessageUpwards")
                second=pars.Length>1&&pars[1].ParameterType==typeof(SendMessageOptions)?",true":",false";
            if(type=="Mesh"||type=="Mesh+MeshData"){
                int flags=pars.Any(p=>p.Name=="trianglesStart"||p.Name=="indicesStart"||p.Name=="start")?1:0;
                foreach(var p in pars){
                    var entry=p.ParameterType;
                    if(entry.IsArray)entry=entry.GetElementType();
                    if(entry.IsGenericType)entry=entry.GetGenericArguments()[0];
                    if(entry==typeof(Color32))flags|=2;
                    if(entry==typeof(Vector3))flags|=4;
                    if(entry==typeof(Vector4))flags|=8;
                }
                if(pars.Any(p=>string.Equals(p.Name,"meshLod",StringComparison.OrdinalIgnoreCase)||p.Name=="meshLodIndex"))flags|=32;
                if(name=="GetIndices"&&pars.Any(p=>p.ParameterType.IsGenericType&&p.ParameterType.GetGenericArguments()[0]==typeof(ushort)))flags|=64;
                if(name=="GetVertexAttributes"&&pars.Length==1&&pars[0].ParameterType.IsArray)flags|=16;
                if(name=="SetVertexBufferData"||name=="SetIndexBufferData"||name=="GetVertexData"||name=="GetIndexData")
                    second=","+StorageLayout(m.GetGenericArguments()[0]);
                else if(flags!=0)second=","+flags;
            }
            // A final Allocator selects an owned result. Preserve this
            // distinction in the call site even when its value matches a
            // distance, mask or other integral parameter at runtime.
            if(type=="ColliderArray2D")UsesBuffers=true;
            if((planar||type=="PolygonCollider2D"||type=="CompositeCollider2D")&&
                pars.Length>0&&pars[pars.Length-1].ParameterType==typeof(Unity.Collections.Allocator)&&m is MethodInfo allocated)
            {
                var result=allocated.ReturnType;
                bool colliders=TypeKey(result)=="ColliderArray2D";
                if(!colliders&&(!result.IsGenericType||result.GetGenericTypeDefinition()!=typeof(Unity.Collections.NativeArray<>)))
                    throw new NotSupportedException("Unknown allocated 2D result type "+result);
                Type element=colliders?typeof(Collider2D):result.GetGenericArguments()[0];
                int stride=colliders?8:Unity.Collections.LowLevel.Unsafe.UnsafeUtility.SizeOf(element);
                second=",{result2D:"+Quote(TypeKey(element))+",stride:"+stride+"}";
                UsesQueries2D=UsesBuffers=true;
            }
            else if(queryBuffer)
            {
                int flags=pars.Any(p=>p.ParameterType.IsGenericType)?1:0;
                if(name=="GetContacts"&&pars.Any(p=>p.ParameterType==typeof(Collider2D[])||p.ParameterType==typeof(List<Collider2D>)))flags|=2;
                second=","+flags;
            }
            if((((type=="Collision2D"||type=="Collision")&&name=="GetContacts")||(type=="Rigidbody2D"&&name=="GetAttachedColliders"))&&pars[0].ParameterType.IsGenericType)second=",true";
            if(type=="CompositeCollider2D"&&name=="GetPath"&&pars.Length==2&&pars[1].ParameterType.IsArray)second=",true";
            if(t==typeof(Vector2Int)||t==typeof(Vector3Int)||t==typeof(RectInt)||t==typeof(BoundsInt)){
                UsesValues=true;
                if(name=="ToString"&&args.Length!=0)
                    UsesNumbers=UsesCivilTime=UsesInt64=UsesScheduling=needsDatePatterns=true;
            }
            if(GridValueCall(t,name,ctor,self,args) is string gridCall)return gridCall;
            if(t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(List<>)){
                if(ctor&&args.Length==0)return NewList(t);
                // Only a concrete List<T> bypasses the array, fixed-size
                // and read-only checks. IList still uses full dispatch.
                if(name=="Add"&&args.Length==1)return "R.collections.appendList("+self+","+args[0]+")";
                if(name=="get_Count")return self+".length";
                if(name=="GetEnumerator"&&typeArgument.StartsWith("{shape:",StringComparison.Ordinal))
                    return "R.collections.listCursor("+self+","+typeArgument+")";
            }
            if(t.IsGenericType&&(t.GetGenericTypeDefinition()==typeof(Queue<>)||t.GetGenericTypeDefinition()==typeof(Stack<>))){
                if(ctor&&args.Length==0)return TypeTag(t,"({stack:"+(t.GetGenericTypeDefinition()==typeof(Stack<>)?"true":"false")+",values:[],head:0,$capacity:0})");
                if(name=="get_Count")return "R.collections.countEnds("+self+")";
                if(name is "Push" or "Enqueue")return "R.collections.pushEnd("+self+","+args[0]+")";
                if(name is "Pop" or "Dequeue" or "Peek")return "R.collections.takeEnd("+self+(name=="Peek"?",true":"")+")";
                if(name is "TryPop" or "TryDequeue" or "TryPeek")
                    return "R.collections.takeEnd("+self+","+(name=="TryPeek"?"true":"false")+","+args[0]+","+typeArgument+")";
            }
            if(t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(Dictionary<,>)){
                if(name=="get_Item"&&args.Length==1)return "R.collections.readMap("+self+","+args[0]+")";
            }
            if((t==typeof(Mathf)||t==typeof(Math))&&name is "Min" or "Max"&&args.Length==2&&
                pars.All(p=>p.ParameterType==typeof(int)))
                return "Math."+(name=="Min"?"min":"max")+"(("+args[0]+"|0),("+args[1]+"|0))";
            // Emit the same scalar operations as math.js after signature
            // validation. Parameters and Single returns still cross their
            // normal rounding boundaries. Array, decimal and integer
            // overloads must keep their own conversion and overflow rules.
            if(m.IsStatic&&args.Length==1&&(t==typeof(float)||t==typeof(double))){
                if(name=="IsNaN")return "+Number.isNaN("+args[0]+")";
                if(name=="IsFinite")return "+Number.isFinite("+args[0]+")";
                if(name=="IsInfinity")return "+(Math.abs("+args[0]+")===Infinity)";
                if(name=="IsPositiveInfinity")return "+("+args[0]+"===Infinity)";
                if(name=="IsNegativeInfinity")return "+("+args[0]+"===-Infinity)";
            }
            if((t==typeof(Mathf)||t==typeof(Math)||t==typeof(System.MathF))&&
                pars.All(p=>p.ParameterType==typeof(float)||p.ParameterType==typeof(double))&&
                (args.Length==1&&name is "Sin" or "Cos" or "Tan" or "Asin" or "Acos" or "Atan" or "Sqrt" or "Exp" or
                    "Abs" or "Log" or "Log10" or "Floor" or "Ceil" or "Ceiling" or "Truncate"||
                 args.Length==2&&name is "Atan2" or "Pow" or "Min" or "Max")){
                var op=name=="Ceiling"?"ceil":name=="Truncate"?"trunc":name.ToLowerInvariant();
                return "Math."+op+"("+string.Join(",",args)+")";
            }
            // Inline the most common pure math and value-type access paths.
            // Everything else goes through the exact same allow-listed binding.
            if(ctor&&(t==typeof(Vector3)||t==typeof(Vector2)||t==typeof(Quaternion)||t==typeof(Color))){
                string fn=t==typeof(Vector3)?"v":t==typeof(Vector2)?"v2":t==typeof(Quaternion)?"q":"color";
                return "R.f"+fn+"("+string.Join(",",args)+")";
            }
            // Only lower statically bound value signatures. Keep ref receivers,
            // indexed writes and instance mutators on their managed paths.
            if(t==typeof(Quaternion)&&m.IsStatic&&!pars.Any(p=>p.ParameterType.IsByRef)){
                if(name=="get_identity"&&args.Length==0)return "R.q()";
                if(args.Length==2){
                    if(name=="op_Multiply")return "R.rotationProduct("+args[0]+","+args[1]+")";
                    if(name=="FromToRotation")return "R.rotationBetween("+args[0]+","+args[1]+")";
                }
                if(args.Length==1&&name is "Inverse" or "Normalize"||
                    args.Length==2&&name is "Dot" or "Angle" or "op_Equality" or "op_Inequality" or "AngleAxis"||
                    args.Length==3&&name is "Lerp" or "LerpUnclamped" or "Slerp" or "SlerpUnclamped" or "RotateTowards"||
                    name=="Euler"&&args.Length is 1 or 3||name=="LookRotation"&&args.Length is 1 or 2)
                    return "R.rotation."+name+"("+string.Join(",",args)+")";
            }
            if(t==typeof(Vector2)||t==typeof(Vector3)){
                if(!m.IsStatic&&args.Length==0&&name is "get_magnitude" or "get_sqrMagnitude" or "get_normalized")
                    return "R.vectorOps."+name+"(R.get("+self+"))";
                if(t==typeof(Vector3)&&name=="OrthoNormalize"&&m.IsStatic&&args.Length is 2 or 3&&
                    pars.All(p=>p.ParameterType==typeof(Vector3).MakeByRefType()))
                    return "R.writeAxes("+string.Join(",",args)+")";
                if(m.IsStatic&&!pars.Any(p=>p.ParameterType.IsByRef)){
                    if(args.Length==0){
                        string axis=name switch{
                            "get_left"=>"-1","get_right"=>"1","get_up"=>"0,1","get_down"=>"0,-1",
                            "get_forward" or "get_fwd" when t==typeof(Vector3)=>"0,0,1",
                            "get_back" when t==typeof(Vector3)=>"0,0,-1",_=>null
                        };
                        if(axis!=null)return (t==typeof(Vector3)?"R.v(":"R.v2(")+axis+")";
                    }
                    if(args.Length==1&&name=="Normalize"||
                        args.Length==2&&name is "Distance" or "Dot" or "Cross" or "op_Equality" or "op_Inequality"||
                        args.Length==3&&name is "Lerp" or "LerpUnclamped")
                        return "R.vectorOps."+name+"("+string.Join(",",args)+")";
                }
            }
            if((t==typeof(Vector2)||t==typeof(Vector3)||t==typeof(Vector4))&&
                FlatFloatCall(m,args) is string vectorCall)return vectorCall;
            if(t==typeof(Time)&&name is "get_deltaTime" or "get_fixedDeltaTime" or "get_time" or
                "get_frameCount" or "get_timeScale" or "get_unscaledDeltaTime")
                return "R.time."+name.Substring(4);
            if(t==typeof(Rigidbody)&&name is "get_mass" or "GetPointVelocity" or "GetRelativePointVelocity" or
                "AddForceAtPosition" or "AddForce" or "AddTorque")
                return "R.spatialBody("+self+".$node,"+Quote(name)+","+arguments+")";
            if(t==typeof(Mathf)&&(name=="Clamp"||name=="Clamp01"))return "R.clamp("+string.Join(",",args)+")";
            if(ctor&&t==typeof(Vector4))return "R.fq("+string.Join(",",args.Concat(Enumerable.Repeat("0",4-args.Length)))+")";
            if(t==typeof(Mathf)&&(name=="Min"||name=="Max")&&args.Length==2&&
                pars.All(p=>p.ParameterType==typeof(int)))
                return "Math."+(name=="Min"?"min":"max")+"("+args[0]+","+args[1]+")";
            if(t==typeof(Mathf)&&args.Length==3&&(name=="Lerp"||name=="LerpUnclamped"))
                return "R.mix("+args[0]+","+args[1]+","+(name=="Lerp"?"R.clamp("+args[2]+")":args[2])+")";
            // Preserve Unity's destroyed-object null semantics even in tight loops.
            if(t==typeof(UnityEngine.Object)){
                if(name=="GetEntityId")return "R.entityId("+self+")";
                if(name=="op_Implicit")return "+!!R.isAlive("+args[0]+")";
                if(name=="op_Equality"||name=="op_Inequality")
                    return (name=="op_Equality"?"+":"+!")+"R.sameObject("+args[0]+","+args[1]+")";
            }
            if(type=="System.Collections.Generic.Dictionary`2"&&name=="TryGetValue")
                return "R.collections.tryGetValue("+self+","+args[0]+","+args[1]+","+typeArgument+")";
            if(type=="System.Collections.Generic.List`1"&&name=="get_Item")return "R.collections.readList("+self+","+args[0]+")";
            if(type=="System.Collections.Generic.List`1+Enumerator"){
                if(name=="MoveNext")return "R.nextItem(R.get("+self+"))";
                if(name=="get_Current")return "R.currentItem(R.get("+self+"))";
            }
            if(type=="Behaviour"&&name=="set_enabled")return "R.enabled(\"Behaviour\","+self+","+args[0]+")";
            // Concrete XRI base properties read the same live collections
            // as selection dispatch. Avoid the general API switch and an
            // empty argument array for every hover check in LateUpdate.
            // Interface dispatch still resolves any managed overrides.
            if(type=="XR.Interaction.Toolkit.Interactables.XRBaseInteractable"){
                if(name=="get_isSelected")return "+!!"+self+".selectors.length";
                if(name=="get_isHovered")return "+!!"+self+".hovers.length";
                if(name=="get_firstInteractorSelecting")return "("+self+".firstSelector||null)";
            }
            if(type=="XR.Interaction.Toolkit.Interactors.XRBaseInteractor"){
                if(name=="get_hasSelection")return "+!!"+self+".selected";
                if(name=="get_hasHover")return "+!!"+self+".hovered";
                if(name=="get_firstInteractableSelected")return "("+self+".firstSelected||null)";
            }
            if(type=="Renderer"&&name=="set_enabled")return self+".$node.visible=!!"+args[0];
            if(type=="RectTransform")return "R.layout.call(\"RectTransform\","+Quote(name)+","+self+","+arguments+")";
            if(type=="UI.Graphic"&&name=="set_color")return "R.graphicColor("+self+","+args[0]+")";
            if(type=="UI.Text"&&name=="set_text")return "R.typography.label("+self+".$node,"+args[0]+")";
            if(type=="XR.Hands.XRHandJointIDUtility"){
                if(name=="ToIndex")return args[0]+"-1";
                if(name=="FromIndex")return args[0]+"+1";
            }
            if(t==typeof(LineRenderer)&&(name=="SetPositions"||name=="GetPositions"||name=="SetPosition"||name=="GetPosition"))
                return "R.lines.call("+self+".$node,"+Quote(name)+","+arguments+")";
            if(type=="XR.Hands.XRHandJoint"&&name=="get_id")return "R.get("+self+").index+1";
            if(type.StartsWith("XR.Hands.",StringComparison.Ordinal)&&type is not ("XR.Hands.XRHandDevice" or "XR.Hands.MetaAimHand")){
                var receiver=m.IsStatic?"null":t.IsValueType?"R.get("+self+")":self;
                var api=type.StartsWith("XR.Hands.Gestures.",StringComparison.Ordinal)?"handShapes":"spatial";
                return "R."+api+".call("+Quote(type)+","+Quote(name)+","+receiver+","+arguments+")";
            }
            if(name=="get_transform"&&(t==typeof(GameObject)||t==typeof(Component)))return self+".$node.components.Transform";
            if(name=="get_gameObject"&&t==typeof(Component))return self+".$node.components.GameObject";
            if(t==typeof(GameObject)&&name=="SetActive")return "R.enable("+self+".$node,"+args[0]+")";
            if(t==typeof(Transform)){
                string member=name.EndsWith("localScale",StringComparison.Ordinal)?"s":
                    name.EndsWith("localRotation",StringComparison.Ordinal)?"q":name.EndsWith("localPosition",StringComparison.Ordinal)?"p":null;
                if(member!=null&&name.StartsWith("get_",StringComparison.Ordinal))return "R.vectorValue(R.unityLocal("+self+".$node)."+member+","+(member=="q"?"4":"3")+")";
                if(name=="set_localRotation")return "R.localWrite("+self+".$node).q=R.qnorm("+args[0]+")";
                if(name=="set_localScale")return "R.setLocalScale("+self+".$node,"+args[0]+")";
                if(member!=null&&name.StartsWith("set_",StringComparison.Ordinal))return "R.localWrite("+self+".$node)."+member+"=R.val("+args[0]+")";
                string node=self+".$node";
                if(name=="get_position"||name=="get_rotation")
                    return "R.vectorValue(R.unityWorld("+node+")."+(name=="get_position"?"p,3":"q,4")+")";
                if(name is "get_right" or "get_up" or "get_forward")
                    return "R.rotationProduct(R.unityWorld("+node+").q,R.v("+(name=="get_right"?"1":name=="get_up"?"0,1":"0,0,1")+"))";
                if(name=="set_position")return "R.writePosition("+node+","+args[0]+")";
                if(name=="set_rotation")return "R.writeRotation("+node+","+args[0]+")";
                if(name=="SetPositionAndRotation"&&args.Length==2&&!pars.Any(p=>p.ParameterType.IsByRef))
                    return "R.writePose("+node+","+args[0]+","+args[1]+")";
                if(name is "TransformPoint" or "TransformVector" or "TransformDirection" or
                    "InverseTransformPoint" or "InverseTransformVector" or "InverseTransformDirection"){
                    string value=args.Length==1&&pars[0].ParameterType==typeof(Vector3)?args[0]:
                        args.Length==3&&pars.All(p=>p.ParameterType==typeof(float))?"R.v("+string.Join(",",args)+")":null;
                    if(value!=null){
                        string mode=name.EndsWith("Direction",StringComparison.Ordinal)?",true,true":
                            name.EndsWith("Vector",StringComparison.Ordinal)?",true":"";
                        return "R.unityProject("+node+","+value+(name.StartsWith("Inverse",StringComparison.Ordinal)?",true":",false")+mode+")";
                    }
                }
            }
            if(type=="UIElements.CustomStyleProperty`1"||type=="UIElements.ICustomStyle"&&name=="TryGetValue"){
                // Preserve the closed property type, including for a missing key.
                // The out parameter must be initialized with this exact default.
                var property=type=="UIElements.ICustomStyle"?pars[0].ParameterType:t;
                var item=property.GetGenericArguments().Single();
                string kind=TypeKey(item);
                if(item.IsGenericType&&kind=="UIElements.StyleEnum`1"){
                    var value=item.GetGenericArguments().Single();
                    kind+="<"+TypeKey(value)+">";
                    if(type=="UIElements.ICustomStyle"){
                        var entries=new JObject();
                        foreach(string key in Enum.GetNames(value))
                            entries[key.ToLowerInvariant()]=Convert.ToInt32(Enum.Parse(value,key));
                        second=","+entries.ToString(Newtonsoft.Json.Formatting.None);
                    }
                }
                typeArgument=Quote(kind);
                if(name=="GetHashCode")UsesValueContracts=true;
            }
            if(type=="UIElements.BaseField`1"&&name==".ctor")
                typeArgument=FieldContract(t);
            if(type=="UIElements.ChangeEvent`1"||type=="UIElements.EventBase`1"||
                type=="UIElements.NavigationEventBase`1"||type=="UIElements.KeyboardEventBase`1"||
                type=="UIElements.PointerEventBase`1"||type=="UIElements.MouseEventBase`1"){
                var eventType=t.GetGenericArguments()[0];
                typeArgument=Quote(TypeKey(eventType));
                if(eventType.IsGenericType&&TypeKey(eventType)=="UIElements.ChangeEvent`1")
                    second=","+Quote(TypeKey(eventType.GetGenericArguments()[0]));
            }
            if((type=="UIElements.CallbackEventHandler"||type=="UIElements.EventCallback")&&m.IsGenericMethod){
                var eventType=m.GetGenericArguments()[0];
                if(eventType.IsGenericType&&TypeKey(eventType)=="UIElements.ChangeEvent`1")
                    second=","+Quote(TypeKey(eventType.GetGenericArguments()[0]));
            }
            if(FeatureBinding(type)||GraphBinding(type)){
                if(type=="Rendering.RTHandles"||type=="Rendering.RTHandleSystem"||type=="Rendering.Universal.RenderingUtils"||
                   type=="Rendering.CoreUtils"||type=="Rendering.Blitter"||type.Contains("RenderGraphUtils"))
                    second=","+Quote(string.Join(" ",pars.Select(p=>p.Name)));
                else if(m is MethodInfo getRef&&getRef.ReturnType.IsByRef)second=",true";
                if(name=="op_Implicit"&&m is MethodInfo conversion)typeArgument=Quote(TypeKey(conversion.ReturnType));
                if(type=="Rendering.ContextContainer"&&(name=="Create"||name=="GetOrCreate")&&m.IsGenericMethod){
                    var item=m.GetGenericArguments()[0];
                    var reset=item.GetMethod("Reset",Instance,null,Type.EmptyTypes,null);
                    if(reset==null||item.IsAbstract||!scripts.Contains(item.Assembly)||!scripts.Contains(reset.DeclaringType.Assembly)||!Serialized(item))
                        throw new NotSupportedException("Use a concrete authored ContextItem with a Reset method.");
                    types["$data"][TypeKey(item)]["$reset"]=Id(reset);
                }
                if(type=="Rendering.RenderGraphModule.RenderGraph"&&name=="CreateRendererList"){
                    var description=pars[0].ParameterType;
                    if(description.IsByRef)description=description.GetElementType();
                    if(description.FullName=="UnityEngine.Rendering.RendererUtils.RendererListDesc"){
                        var convert=description.GetMethod("ConvertToParameters",BindingFlags.Static|BindingFlags.Public|BindingFlags.NonPublic);
                        var release=convert?.ReturnType.GetMethod("Dispose",BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic);
                        if(convert==null||release==null)throw new NotSupportedException("Missing the player renderer list conversion.");
                        Observe(description);
                        second=",["+Id(convert)+","+Id(release)+"]";
                    }else if(description.FullName!="UnityEngine.Rendering.RendererListParams")
                        throw new NotSupportedException("Use RendererListParams or RendererListDesc.");
                }
                if(type=="Rendering.RenderGraphModule.RenderGraph"&&name.StartsWith("Add",StringComparison.Ordinal)&&m.IsGenericMethod){
                    var payload=m.GetGenericArguments()[0];
                    if(!Serialized(payload))throw new NotSupportedException("Use a concrete authored render pass data class.");
                }
            }
            if(dispatch&&type.StartsWith("XR.Interaction.Toolkit.",StringComparison.Ordinal)&&
                (name=="GetAttachTransform"||name=="CanHover"||name=="CanSelect"||name=="IsHoverableBy"||
                 name=="IsSelectableBy"||name=="ProcessInteractable"||name=="ProcessInteractor"))
                return "R.interaction.dispatch("+Quote(type)+","+Quote(name)+","+self+","+arguments+")";
            if(collection||t==typeof(string)||t==typeof(StringBuilder)||t==typeof(System.Threading.Tasks.Task)||
               t==typeof(UnityEngine.UIElements.ListView)||t==typeof(UnityEngine.UIElements.BaseTreeView)||
               t==typeof(UnityEngine.UIElements.BaseVerticalCollectionView)){
                for(int i=0;i<pars.Length;i++){
                    var input=pars[i].ParameterType;
                    if(input.IsGenericType&&input.GetGenericTypeDefinition()==typeof(IList<>)&&
                       t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(System.Collections.ObjectModel.ReadOnlyCollection<>)&&name==".ctor"){
                        args[i]=BoundListView(input,args[i]);
                        arguments="["+string.Join(",",args)+"]";
                        continue;
                    }
                    if(!input.IsGenericType||input.GetGenericTypeDefinition()!=typeof(IEnumerable<>))continue;
                    args[i]=BoundSequence(input,args[i]);
                    arguments="["+string.Join(",",args)+"]";
                }
            }
            var invoke="R.call("+Quote(type)+","+Quote(name)+","+self+","+arguments+","+typeArgument+","+Quote(param)+second+")";
            if(name=="AsReadOnly"&&(t==typeof(Array)||type=="System.Collections.Generic.List`1"))return TypeTag(((MethodInfo)m).ReturnType,invoke);
            if(t==typeof(Array)&&name=="Empty"&&m.IsGenericMethod)return TypeTag(m.GetGenericArguments()[0].MakeArrayType(),invoke);
            if(ctor&&t.IsGenericType&&!t.IsValueType&&t.Namespace?.StartsWith("System.Collections",StringComparison.Ordinal)==true)
                return TypeTag(t,invoke);
            return invoke;
        }
    }
}
