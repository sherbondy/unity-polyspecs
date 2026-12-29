using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Controls;
using UnityEngine.InputSystem.Layouts;
using UnityEngine.InputSystem.Utilities;
using Gyroscope=UnityEngine.InputSystem.Gyroscope;

// A game can choose an input profile without a vendor SDK. All devices
// in this test are temporary. State events use the normal Input System path.
public sealed class DeviceLayoutTrial : MonoBehaviour
{
    public int count,phase,checks;
    public float[] samples=new float[2048];
    public int[] phaseChecks=new int[32],phaseValues=new int[32];
    public bool complete;
    [NonSerialized] public string failure;
    static readonly string Profile="OrbitMixer";
    const string Json="{\"name\":\"OrbitMixer\",\"format\":\"ORBT\",\"displayName\":\"Orbit Mixer\",\"controls\":["+
        "{\"name\":\"throttle\",\"layout\":\"Axis\",\"offset\":0,\"format\":\"FLT\",\"aliases\":[\"speed\"],\"usages\":[\"Drive\"]},"+
        "{\"name\":\"fire\",\"layout\":\"Button\",\"offset\":4,\"format\":\"FLT\"},"+
        "{\"name\":\"aim\",\"layout\":\"Vector2\",\"offset\":8,\"format\":\"VEC2\"}]}";
    InputDeviceDescription desc;
    InputDevice device;
    InputSettings.UpdateMode previous;
    int added,removed,replaced;
    bool listening;
    void Changed(string name,InputControlLayoutChange change){
        if(name!=Profile&&name!="OrbitMixerLabels")return;
        if(change==InputControlLayoutChange.Added)added++;
        if(change==InputControlLayoutChange.Removed)removed++;
        if(change==InputControlLayoutChange.Replaced)replaced++;
    }
    void Read(float n){samples[count++]=n;}
    void Check(bool ok){if(!ok)throw new Exception("Layout check "+checks+" at "+phase);checks++;}
    void Point(Vector2 p){Read(p.x);Read(p.y);}
    void Motion(Vector3 p){Read(p.x);Read(p.y);Read(p.z);}

    // Compare the unprocessed samples in device space. A desktop window
    // and a Lens panel can have different orientations. Check each processed
    // reading against the expected screen-space value on that platform.
    void Direction(Vector3Control control,Vector3 queued,Quaternion turn)
    {
        var raw=control.ReadUnprocessedValue();
        Check(raw.Equals(queued));
        Check((control.ReadValue()-turn*queued).sqrMagnitude<1e-10f);
        Motion(raw);
    }

    void Attitude(QuaternionControl control,Quaternion queued,float angle)
    {
        var raw=control.ReadUnprocessedValue();
        Check(raw.Equals(queued));
        // The rotation processor post-multiplies by the inverse screen
        // turn. Preserve the quaternion sign chosen by the Input System.
        float inverse=angle>0?360-angle:angle<0?-360-angle:0;
        var expected=queued*Quaternion.AngleAxis(inverse,Vector3.forward);
        var actual=control.ReadValue();
        Check(Mathf.Abs(actual.x-expected.x)<1e-6f&&Mathf.Abs(actual.y-expected.y)<1e-6f&&
            Mathf.Abs(actual.z-expected.z)<1e-6f&&Mathf.Abs(actual.w-expected.w)<1e-6f);
        Read(raw.x);Read(raw.y);Read(raw.z);Read(raw.w);
    }
    void Item(InputControlLayout.ControlItem c){
        Read(c.arraySize);Read(c.bit);Read(c.offset);Read(c.sizeInBits);
        Read(c.aliases.Count);Read(c.usages.Count);
        Read(c.isModifyingExistingControl?1:0);Read(c.isNoisy?1:0);
        Read(c.isFirstDefinedInThisLayout?1:0);Read(c.isSynthetic?1:0);
        Read(c.dontReset?1:0);Read(c.isArray?1:0);
        Read(c.parameters.Count);Read(c.processors.Count);
    }
    static InputControlLayout Preset(){
        var b=new InputControlLayout.Builder().WithType<InputDevice>().WithName("JoyCockpit").WithFormat("RIM1").WithSizeInBytes(4);
        b.AddControl("trim").WithLayout("Axis").WithByteOffset(0).WithFormat("FLT").WithParameters("scaleFactor=2,scale")
            .WithDefaultState(.125f).WithProcessors("scale(factor=3)");
        return b.Build();
    }
    // Custom C# device and state layout, with the application supplying
    // both the event bytes and its own device lifecycle.
    [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Explicit,Size=28)]
    public struct RailState : UnityEngine.InputSystem.LowLevel.IInputStateTypeInfo {
        public FourCC format=>new FourCC('R','A','I','L');
        [System.Runtime.InteropServices.FieldOffset(0)]
        [InputControl(name="speed",layout="Axis",processors="scale(factor=2)")]
        public float speed;
        [System.Runtime.InteropServices.FieldOffset(4)]
        [InputControl(name="lights",layout="Button",bit=0)]
        [InputControl(name="brake",layout="Button",bit=1)]
        public uint buttons;
        [System.Runtime.InteropServices.FieldOffset(8)]
        [InputControl(name="knob",layout="Vector2")]
        public Vector2 knob;
        [System.Runtime.InteropServices.FieldOffset(16)]
        [InputControl(name="fuel",layout="Axis",format="BIT",bit=0,sizeInBits=3)]
        [InputControl(name="range",layout="Integer",format="BIT",bit=3,sizeInBits=6)]
        [InputControl(name="steer",layout="Axis",format="SBIT",bit=9,sizeInBits=7)]
        public ushort levers;
        [System.Runtime.InteropServices.FieldOffset(18)]
        [InputControl(name="pressure",layout="Axis",format="BYTE")]
        public byte pressure;
        [System.Runtime.InteropServices.FieldOffset(19)]
        [InputControl(name="temperature",layout="Axis",format="SBYT")]
        public sbyte heat;
        [System.Runtime.InteropServices.FieldOffset(20)]
        [InputControl(name="pitch",layout="Axis",format="SHRT")]
        public short pitch;
        [System.Runtime.InteropServices.FieldOffset(22)]
        [InputControl(name="yaw",layout="Axis",format="USHT")]
        public ushort yaw;
        [System.Runtime.InteropServices.FieldOffset(24)]
        [InputControl(name="neutral",layout="Axis",defaultState=.25f,noisy=true)]
        public float neutral;
    }
    [InputControlLayout(stateType=typeof(RailState),displayName="Cab Rail",commonUsages=new[]{"Operator"})]
    public class RailCab : InputDevice {
        public AxisControl speed {get;private set;}
        public ButtonControl lights {get;private set;}
        public ButtonControl brake {get;private set;}
        public Vector2Control knob {get;private set;}
        public int setups,addedCount,removedCount,currentCount,stamp=23;
        protected override void FinishSetup(){
            base.FinishSetup();setups++;
            speed=GetChildControl<AxisControl>("speed");
            lights=GetChildControl<ButtonControl>("lights");
            brake=GetChildControl<ButtonControl>("brake");
            knob=GetChildControl<Vector2Control>("knob");
        }
        public override void MakeCurrent(){
            base.MakeCurrent();currentCount++;
        }
        protected override void OnAdded(){
            base.OnAdded();addedCount++;
        }
        protected override void OnRemoved(){
            base.OnRemoved();removedCount++;
        }
    }
    const string Desk="TrimDesk";
    const string First="{\"name\":\"TrimDesk\",\"format\":\"DSK1\",\"controls\":["+
        "{\"name\":\"axis\",\"layout\":\"Axis\",\"offset\":0,\"format\":\"FLT\",\"defaultState\":0.125}]}";
    const string Second="{\"name\":\"TrimDesk\",\"format\":\"DSK2\",\"controls\":["+
        "{\"name\":\"axis\",\"layout\":\"Axis\",\"offset\":0,\"format\":\"FLT\",\"defaultState\":0.25},"+
        "{\"name\":\"dial\",\"layout\":\"Axis\",\"offset\":4,\"format\":\"FLT\",\"defaultState\":0.75}]}";
    const string Variant="{\"name\":\"TrimShell\",\"extend\":\"TrimDesk\",\"controls\":["+
        "{\"name\":\"knob\",\"layout\":\"Axis\",\"offset\":8,\"format\":\"FLT\"}]}";
    int inputAdded,inputRemoved;
    void DeviceChanged(InputDevice d,InputDeviceChange action){
        if(d.layout!=Desk&&d.layout!="TrimShell"&&d.layout!="TourDesk")return;
        if(action==InputDeviceChange.Added)inputAdded++;
        if(action==InputDeviceChange.Removed)inputRemoved++;
    }
    void Exercise(){
        switch(phase){
            case 0:{
                previous=InputSystem.settings.updateMode;
                InputSystem.settings.updateMode=InputSettings.UpdateMode.ProcessEventsManually;
                desc=new InputDeviceDescription{
                    interfaceName="PolyController",deviceClass="GameController",manufacturer="North Shore",
                    product="Analog 4",version="3",serial="Unit",capabilities="{\"axes\":3,\"rev\":2}"};
                Check(!desc.empty&&desc.deviceClass=="GameController");
                Check(new InputDeviceDescription().empty);
                Check(desc.ToString()=="North Shore Analog 4 (PolyController)");
                var round=InputDeviceDescription.FromJson(desc.ToJson());
                Check(round==desc);Check(desc.Equals(round));Check(desc.GetHashCode()==round.GetHashCode());
                round.product="analog 4";Check(desc==round);
                round.serial="B";Check(round!=desc);
                var match=new InputDeviceMatcher().WithInterface("PolyController").WithManufacturerContains("Shore").WithProduct("Analog [0-9]");
                Check(!match.empty);
                Read(match.MatchPercentage(desc));
                Read(match.WithCapability("axes",3).MatchPercentage(desc));
                Read(match.WithCapability("rev",55).MatchPercentage(desc));
                Read(match.WithDeviceClass("GameController").WithVersion("3").MatchPercentage(desc));
                Read(InputDeviceMatcher.FromDeviceDescription(desc).MatchPercentage(desc));
                Check(match.WithProduct("No").MatchPercentage(desc)==0);
                Read(match.ToString().Length);
                break;
            }
            case 1:{
                var g=InputSystem.LoadLayout<Gamepad>();
                Check(g!=null&&g.isDeviceLayout&&!g.isControlLayout);
                Check(g.name.ToString()=="Gamepad");
                Check(InputSystem.LoadLayout("gamepad").controls.Count==g.controls.Count);
                var axis=InputSystem.LoadLayout("Axis");
                Check(axis.GetValueType()==typeof(float));
                Check(axis.isControlLayout&&!axis.isOverride);
                Check(InputSystem.LoadLayout("NoSuchControl")==null);
                Check(g.FindControl(new InternedString("buttonSouth")).HasValue);
                Check(!g.FindControl(new InternedString("absent")).HasValue);
                Read(g.controls.Count);Read(g.stateSizeInBytes);Read(g.commonUsages.Count);
                Read(g.isNoisy?1:0);Read(g.hideInUI?1:0);Read(g.isGenericTypeOfDevice?1:0);
                Item(g["buttonSouth"]);Item(g["leftStick"]);Item(g["rightTrigger"]);
                var screen=InputSystem.LoadLayout<Touchscreen>();
                var touch=screen.FindControlIncludingArrayElements("touch3",out int i);
                Check(touch.HasValue&&i==3);
                Item(touch.Value);
                break;
            }
            case 2:{
                var q=InputControlLayout.FromJson(Json);
                Check(q.name.ToString()==Profile&&q.controls.Count==3);
                Check(q.displayName=="Orbit Mixer");
                var c=q["throttle"];
                Check(c.aliases[0].ToString()=="speed");
                Check(c.usages[0].ToString()=="Drive");
                Item(c);Item(q["aim"]);
                var r=InputControlLayout.FromJson(q.ToJson());
                Check(r.controls.Count==3&&r.name==q.name);
                Check(r["aim"].layout.ToString()=="Vector2");
                InputSystem.onLayoutChange+=Changed;listening=true;
                var matcher=new InputDeviceMatcher().WithInterface("PolyController").WithCapability("axes",3);
                InputSystem.RegisterLayout(Json,Profile,matcher);
                Check(InputSystem.TryFindMatchingLayout(desc)==Profile);
                Read(added);Read(removed);Read(replaced);
                break;
            }
            case 3:{
                device=InputSystem.AddDevice(desc);
                Check(device.layout==Profile&&device.added);
                Check(device.description==desc&&!device.remote&&!device.native);
                var throttle=device.GetChildControl<AxisControl>("throttle");
                Check(throttle==device["speed"]);
                var fire=device.GetChildControl<ButtonControl>("fire");
                var aim=device.GetChildControl<Vector2Control>("aim");
                Read(device.allControls.Count);
                for(int i=0;i<6;i++){
                    var p=new Vector2(-.5f+i*.125f,i*.0625f);
                    InputSystem.QueueDeltaStateEvent(throttle,i*.125f);
                    InputSystem.QueueDeltaStateEvent(fire,(i&1)==0?1f:0f);
                    InputSystem.QueueDeltaStateEvent(aim,p);
                    InputSystem.Update();
                    Read(throttle.ReadValue());Read(fire.ReadValue());
                    Point(aim.ReadValue());Read(aim.x.ReadValue());Read(aim.y.ReadValue());
                    Check(aim.ReadValue()==p);
                    Check(fire.isPressed==(i%2==0));
                }
                InputSystem.RemoveDevice(device);
                Check(!device.added);
                break;
            }
            case 10:{
                // Remove the override last. Unity keeps the reference on the target layout.
                InputSystem.RegisterLayout(Json);
                const string patch="{\"name\":\"OrbitMixerLabels\",\"extend\":\"OrbitMixer\",\"controls\":[{\"name\":\"fire\",\"displayName\":\"Launch\"}]}";
                InputSystem.RegisterLayoutOverride(patch);
                var layout=InputSystem.LoadLayout(Profile);
                Check(layout["fire"].displayName=="Launch");
                Check(layout["throttle"].layout.ToString()=="Axis");
                Item(layout["fire"]);
                Read(added);Read(removed);Read(replaced);
                InputSystem.RemoveLayout("OrbitMixerLabels");
                Read(added);Read(removed);Read(replaced);
                InputSystem.RemoveLayout(Profile);
                Check(InputSystem.LoadLayout(Profile)==null);
                Read(added);Read(removed);Read(replaced);
                break;
            }
            case 4:{
                var builder=new InputControlLayout.Builder().WithName("OrbitMixerB").WithDisplayName("Seat").WithType<InputDevice>().WithFormat("ST20").WithSizeInBytes(20);
                builder.AddControl("trim").WithLayout("Axis").WithFormat("FLT").WithByteOffset(4).WithSizeInBits(32).WithDisplayName("Trim")
                    .WithUsages("Wheel").WithRange(-1,1).WithDefaultState(.25f).IsNoisy(true).DontReset(true);
                builder.AddControl("light").WithLayout("Integer").WithByteOffset(8).AsArrayOfControlsWithSize(3);
                var q=builder.Build();
                Check(q.name.ToString()=="OrbitMixerB");
                Check(q.displayName=="Seat"&&q.stateSizeInBytes==20);
                Check(q.stateFormat.ToString()=="ST20");
                Item(q["trim"]);Item(q["light"]);
                var c=q["trim"];
                Check(c.displayName=="Trim"&&c.usages.Count==1);
                Read(c.minValue.ToSingle(null));Read(c.maxValue.ToSingle(null));Read(c.defaultState.ToSingle(null));
                break;
            }
            case 5:{
                var accelerometer=InputSystem.AddDevice<Accelerometer>();
                var gyro=InputSystem.AddDevice<Gyroscope>();
                var gravity=InputSystem.AddDevice<GravitySensor>();
                var linear=InputSystem.AddDevice<LinearAccelerationSensor>();
                var attitude=InputSystem.AddDevice<AttitudeSensor>();
                Check(Accelerometer.current==accelerometer&&Gyroscope.current==gyro);
                Check(linear==LinearAccelerationSensor.current&&GravitySensor.current==gravity&&AttitudeSensor.current==attitude);
                InputSystem.EnableDevice(accelerometer);InputSystem.EnableDevice(gyro);InputSystem.EnableDevice(gravity);
                InputSystem.EnableDevice(linear);InputSystem.EnableDevice(attitude);
                Check(InputSystem.settings.compensateForScreenOrientation);
                var screen=Screen.orientation;
                float angle=screen==ScreenOrientation.LandscapeLeft?90:
                    screen==ScreenOrientation.LandscapeRight?-90:
                    screen==ScreenOrientation.PortraitUpsideDown?180:0;
                var turn=Quaternion.AngleAxis(angle,Vector3.forward);
                for(int i=0;i<4;i++){
                    var v=new Vector3(i,-i,i*.25f);
                    InputSystem.QueueDeltaStateEvent(accelerometer.acceleration,v);
                    InputSystem.QueueDeltaStateEvent(gyro.angularVelocity,v*2);
                    InputSystem.QueueDeltaStateEvent(gravity.gravity,v*3);
                    InputSystem.QueueDeltaStateEvent(linear.acceleration,v*4);
                    var rotation=new Quaternion(i*.25f,0,.125f,1);
                    InputSystem.QueueDeltaStateEvent(attitude.attitude,rotation);
                    InputSystem.Update();
                    Direction(accelerometer.acceleration,v,turn);
                    Direction(gyro.angularVelocity,v*2,turn);
                    Direction(gravity.gravity,v*3,turn);
                    Direction(linear.acceleration,v*4,turn);
                    Attitude(attitude.attitude,rotation,angle);
                }
                InputSystem.RemoveDevice(accelerometer);InputSystem.RemoveDevice(gravity);InputSystem.RemoveDevice(linear);
                InputSystem.RemoveDevice(gyro);InputSystem.RemoveDevice(attitude);
                break;
            }
            case 6:{
                InputSystem.RegisterLayout(Json);
                var m=new InputDeviceMatcher().WithInterface("PolyController",false);
                InputSystem.RegisterLayoutMatcher(Profile,m);
                device=InputSystem.AddDevice(desc);
                Check(InputSystem.GetDeviceById(device.deviceId)==device);
                var t=device.GetChildControl<AxisControl>("throttle");
                var f=device.GetChildControl<ButtonControl>("fire");
                using(var action=new InputAction("Launch",InputActionType.Button,"<OrbitMixer>/fire"))
                using(var drive=new InputAction("Power",InputActionType.Value,"<OrbitMixer>/throttle")){
                    action.Enable();drive.Enable();
                    Check(action.controls.Count==1&&action.controls[0]==f);
                    Check(drive.controls.Count==1&&drive.controls[0]==t);
                    for(int i=0;i<6;i++){
                        float power=.125f*i;
                        bool on=i==1||i==2||i==4;
                        InputSystem.QueueDeltaStateEvent(t,power);
                        InputSystem.QueueDeltaStateEvent(f,on?1f:0f);
                        InputSystem.Update();
                        Read(drive.ReadValue<float>());Read(action.ReadValue<float>());
                        Read((int)drive.phase);Read((int)action.phase);
                        Check(action.IsPressed()==on);
                    }
                    InputSystem.RemoveDevice(device);
                    Check(!device.added);
                    Read(drive.controls.Count);Read(action.controls.Count);
                }
                InputSystem.RemoveLayout(Profile);
                break;
            }
            case 7:{
                var joystick=InputSystem.AddDevice<Joystick>();
                Check(joystick==Joystick.current);
                Check(joystick.trigger!=null&&joystick.stick!=null);
                Read(joystick.twist!=null?1:0);Read(joystick.hatswitch!=null?1:0);
                var light=InputSystem.AddDevice<LightSensor>();
                var field=InputSystem.AddDevice<MagneticFieldSensor>();
                var humidity=InputSystem.AddDevice<HumiditySensor>();
                var pressure=InputSystem.AddDevice<PressureSensor>();
                var temperature=InputSystem.AddDevice<AmbientTemperatureSensor>();
                var count=InputSystem.AddDevice<StepCounter>();
                InputSystem.EnableDevice(light);InputSystem.EnableDevice(field);
                InputSystem.EnableDevice(humidity);InputSystem.EnableDevice(pressure);
                InputSystem.EnableDevice(temperature);InputSystem.EnableDevice(count);
                for(int i=0;i<4;i++){
                    InputSystem.QueueDeltaStateEvent(joystick.stick,new Vector2(i*.125f,.125f*i));
                    InputSystem.QueueDeltaStateEvent(light.lightLevel,11f+i);
                    InputSystem.QueueDeltaStateEvent(field.magneticField,new Vector3(-1,i,i+1));
                    InputSystem.QueueDeltaStateEvent(humidity.relativeHumidity,56f+i);
                    InputSystem.QueueDeltaStateEvent(pressure.atmosphericPressure,1000f+i);
                    InputSystem.QueueDeltaStateEvent(temperature.ambientTemperature,22f+i);
                    InputSystem.QueueDeltaStateEvent(count.stepCounter,448+i);
                    InputSystem.Update();
                    Point(joystick.stick.ReadValue());
                    Read(light.lightLevel.ReadValue());Motion(field.magneticField.ReadValue());
                    Read(humidity.relativeHumidity.ReadValue());Read(pressure.atmosphericPressure.ReadValue());
                    Read(temperature.ambientTemperature.ReadValue());Read(count.stepCounter.ReadValue());
                }
                InputSystem.RemoveDevice(joystick);
                InputSystem.RemoveDevice(light);InputSystem.RemoveDevice(field);
                InputSystem.RemoveDevice(humidity);InputSystem.RemoveDevice(pressure);
                InputSystem.RemoveDevice(temperature);InputSystem.RemoveDevice(count);
                break;
            }
            case 8:{
                InputSystem.RegisterLayoutBuilder(Preset,"JoyCockpit");
                var c=InputSystem.LoadLayout("JoyCockpit");
                Check(c!=null&&c.name.ToString()=="JoyCockpit");
                Read(c.stateSizeInBytes);
                var trim=c["trim"];
                Item(trim);
                Check(trim.parameters.Count==2&&trim.processors.Count==1);
                Read(trim.parameters[0].value.ToSingle(null));
                Check(trim.processors[0].name=="scale");
                Read(trim.processors[0].parameters[0].value.ToSingle(null));
                var d=InputSystem.AddDevice("JoyCockpit","Custom");
                Check(d.added&&d.name=="Custom");
                var ctl=d.GetChildControl<AxisControl>("trim");
                Read(ctl.ReadValue());
                for(int i=0;i<4;i++){
                    InputSystem.QueueDeltaStateEvent(ctl,.25f*i);
                    InputSystem.Update();Read(ctl.ReadUnprocessedValue());Read(ctl.ReadValue());
                }
                InputSystem.RemoveDevice(d);InputSystem.RemoveLayout("JoyCockpit");
                break;
            }
            case 9:{
                var g=InputSystem.LoadLayout<Gamepad>();
                var k=InputSystem.LoadLayout<Keyboard>();
                Check(g.type==typeof(Gamepad)&&k.type==typeof(Keyboard));
                Check(g.GetValueType()==null);
                var probe=new InputDeviceDescription{deviceClass="Gamepad"};
                Check(InputSystem.TryFindMatchingLayout(probe)=="Gamepad");
                var mystery=new InputDeviceDescription{product="No Such Controller"};
                Check(string.IsNullOrEmpty(InputSystem.TryFindMatchingLayout(mystery)));
                string child="{\"name\":\"OrbitMixerMini\",\"extend\":\"OrbitMixer\",\"controls\":[{\"name\":\"upgrade\",\"layout\":\"Axis\",\"offset\":16,\"format\":\"FLT\"}]}";
                InputSystem.RegisterLayout(Json);
                InputSystem.RegisterLayout(child);
                var layout=InputSystem.LoadLayout("OrbitMixerMini");
                Check(InputSystem.IsFirstLayoutBasedOnSecond("OrbitMixerMini",Profile));
                Check(layout.FindControl(new InternedString("fire")).HasValue&&layout.FindControl(new InternedString("upgrade")).HasValue);
                Read(layout.controls.Count);Item(layout["throttle"]);Item(layout["upgrade"]);
                var x=InputSystem.AddDevice("OrbitMixerMini");
                Check(x.GetChildControl<AxisControl>("upgrade")!=null);
                Check(x.GetChildControl<Vector2Control>("aim")!=null);
                InputSystem.RemoveDevice(x);
                InputSystem.RemoveLayout("OrbitMixerMini");InputSystem.RemoveLayout(Profile);
                break;
            }
            case 11:{
                InputSystem.RegisterLayout<RailCab>("CabPanel");
                var layout=InputSystem.LoadLayout("CabPanel");
                Check(layout.type==typeof(RailCab));
                Check(layout.displayName=="Cab Rail"&&layout.isDeviceLayout);
                Check(layout.stateFormat==new RailState().format);
                Read(layout.commonUsages.Count);Read(layout.controls.Count);
                Item(layout["speed"]);Item(layout["brake"]);Item(layout["knob"]);
                var cab=InputSystem.AddDevice<RailCab>("Driver");
                Check(cab.layout=="CabPanel"&&cab.name=="Driver"&&cab.stamp==23);
                Check(cab.setups==1&&cab.addedCount==1&&cab.removedCount==0);
                Check(InputSystem.GetDevice<RailCab>()==cab);
                Read(cab.currentCount);
                Read(cab.allControls.Count);
                for(int i=0;i<8;i++){
                    var p=new RailState{speed=i*.125f,buttons=(uint)i,knob=new Vector2(.25f*i,-.125f*i)};
                    InputSystem.QueueStateEvent(cab,p);
                    InputSystem.Update();
                    Check(cab.lights.isPressed==((i&1)!=0));
                    Check(cab.brake.isPressed==((i&2)!=0));
                    Check(cab.knob.ReadValue()==p.knob);
                    Read(cab.currentCount);
                    Read(cab.speed.ReadUnprocessedValue());Read(cab.speed.ReadValue());
                    Point(cab.knob.ReadValue());
                }
                InputSystem.RemoveDevice(cab);
                Check(cab.removedCount==1&&!cab.added);
                InputSystem.AddDevice(cab);
                Check(cab.setups==1&&cab.addedCount==2&&cab.removedCount==1);
                Read(cab.currentCount);
                InputSystem.RemoveLayout("CabPanel");
                Check(cab.removedCount==2&&!cab.added);
                break;
            }
            case 12:{
                InputSystem.RegisterLayout(typeof(RailCab),"Train");
                var d=(RailCab)InputSystem.AddDevice("Train");
                var fuel=d.GetChildControl<AxisControl>("fuel");
                var range=d.GetChildControl<IntegerControl>("range");
                var steer=d.GetChildControl<AxisControl>("steer");
                var pressure=d.GetChildControl<AxisControl>("pressure");
                var heat=d.GetChildControl<AxisControl>("temperature");
                var pitch=d.GetChildControl<AxisControl>("pitch");
                var yaw=d.GetChildControl<AxisControl>("yaw");
                var neutral=d.GetChildControl<AxisControl>("neutral");
                Check(d.CheckStateIsAtDefault());
                Check(neutral.CheckStateIsAtDefault()&&!neutral.IsActuated());
                Read(neutral.ReadValue());Read(neutral.ReadDefaultValue());Read((float)neutral.ReadDefaultValueAsObject());
                InputSystem.QueueDeltaStateEvent(neutral,.5f);
                InputSystem.Update();
                Check(!neutral.CheckStateIsAtDefault()&&neutral.CheckStateIsAtDefaultIgnoringNoise());
                Check(!d.CheckStateIsAtDefault()&&d.CheckStateIsAtDefaultIgnoringNoise());
                for(int i=0;i<10;i++){
                    var t=new RailState{
                        levers=(ushort)((i*7079)^0xE934),pressure=(byte)(i*28),heat=(sbyte)(-128+i*28),
                        pitch=(short)(-32768+i*7100),yaw=(ushort)(i*7000),neutral=i
                    };
                    InputSystem.QueueStateEvent(d,t);
                    InputSystem.Update();
                    Read(fuel.ReadValue());Read(range.ReadValue());Read(steer.ReadValue());Read(pressure.ReadValue());
                    Read(heat.ReadValue());Read(pitch.ReadValue());Read(yaw.ReadValue());
                    Check(neutral.ReadValue()==i);
                }
                using(UnityEngine.InputSystem.LowLevel.StateEvent.FromDefaultStateFor(d,out var e)){
                    Read(neutral.ReadValueFromEvent(e));Read(steer.ReadValueFromEvent(e));Read(heat.ReadValueFromEvent(e));
                    neutral.WriteValueIntoEvent(-.25f,e);
                    Read(neutral.ReadValueFromEvent(e));Check(neutral.ResetToDefaultStateInEvent(e));
                    Read(neutral.ReadValueFromEvent(e));
                    range.WriteValueIntoEvent(52,e);
                    pressure.WriteValueIntoEvent(.25f,e);heat.WriteValueIntoEvent(.25f,e);
                    pitch.WriteValueIntoEvent(-.75f,e);yaw.WriteValueIntoEvent(.75f,e);
                    Read(range.ReadValueFromEvent(e));
                    Read(pressure.ReadValueFromEvent(e));Read(heat.ReadValueFromEvent(e));
                    Read(pitch.ReadValueFromEvent(e));Read(yaw.ReadValueFromEvent(e));
                    InputSystem.QueueEvent(e);
                }
                InputSystem.Update();Read(range.ReadValue());Read(pressure.ReadValue());Read(neutral.ReadValue());
                InputSystem.ResetDevice(d,true);
                Check(d.CheckStateIsAtDefault());Read(neutral.ReadValue());
                InputSystem.RemoveDevice(d);InputSystem.RemoveLayout("Train");
                break;
            }
            case 13:{
                // Replace a profile while it and a derived device are active.
                var match=new InputDeviceMatcher().WithProduct("CabPilot");
                InputSystem.RegisterLayout(First,Desk,match);
                InputSystem.RegisterLayout(Variant);
                InputSystem.onDeviceChange+=DeviceChanged;
                try{
                    var a=InputSystem.AddDevice(new InputDeviceDescription{product="CabPilot",serial="Rail-310"});
                    var b=InputSystem.AddDevice("TrimShell");
                    var c=InputSystem.AddDevice("TrimShell");
                    var held=a.GetChildControl<AxisControl>("axis");
                    Read(held.ReadValue());
                    InputSystem.QueueDeltaStateEvent(held,.5f);
                    InputSystem.Update();Read(held.ReadValue());
                    InputSystem.DisableDevice(c);
                    int i=a.deviceId,j=b.deviceId,k=c.deviceId;
                    InputSystem.RegisterLayout(Second);
                    Check(!a.added&&!b.added&&!c.added);
                    var x=InputSystem.GetDeviceById(i);
                    var y=InputSystem.GetDeviceById(j);
                    var z=InputSystem.GetDeviceById(k);
                    Check(x.added&&x!=a&&x.deviceId==i&&x.description.serial=="Rail-310");
                    Check(y!=b&&y.layout=="TrimShell"&&z!=c&&!z.enabled);
                    Read(inputAdded);Read(inputRemoved);
                    Read(x.GetChildControl<AxisControl>("axis").ReadValue());
                    var dial=y.GetChildControl<AxisControl>("dial");
                    Check(dial.device==y&&held.device==a);
                    Read(dial.ReadValue());
                    InputSystem.QueueDeltaStateEvent(dial,-.25f);InputSystem.Update();
                    Read(dial.ReadValue());Read(x.GetChildControl<AxisControl>("dial").ReadValue());
                    InputSystem.RemoveLayout(Desk);
                    Check(!x.added&&!y.added&&!z.added);
                    Read(inputAdded);Read(inputRemoved);
                }finally{
                    InputSystem.onDeviceChange-=DeviceChanged;
                    InputSystem.RemoveLayout("TrimShell");InputSystem.RemoveLayout(Desk);
                }
                break;
            }
            case 14:{
                InputSystem.RegisterLayout(First);
                var d=InputSystem.AddDevice(Desk);
                int id=d.deviceId;
                InputSystem.RegisterLayoutOverride("{\"name\":\"Raised\",\"extend\":\"TrimDesk\",\"controls\":["+
                    "{\"name\":\"axis\",\"displayName\":\"Power\",\"defaultState\":0.625}]}");
                var a=InputSystem.GetDeviceById(id);
                Check(!d.added&&a!=d&&a.added);
                var control=a.GetChildControl<AxisControl>("axis");
                Check(control.displayName=="Power");
                Read(control.ReadValue());Read(control.ReadUnprocessedValue());
                InputSystem.RemoveLayout("Raised");
                Read(a.added?1:0);
                Read(InputSystem.GetDeviceById(id).GetChildControl<AxisControl>("axis").ReadValue());
                InputSystem.RemoveLayout(Desk);
                break;
            }
            case 15:{
                var desc=new InputDeviceDescription{interfaceName="BoardLink",product="Traveler",manufacturer="North"};
                InputSystem.RegisterLayout(First.Replace(Desk,"TourBase"),"TourBase",new InputDeviceMatcher().WithInterface("BoardLink"));
                var first=InputSystem.AddDevice(desc);
                int id=first.deviceId;
                var match=new InputDeviceMatcher().WithInterface("BoardLink").WithProduct("Traveler");
                InputSystem.RegisterLayout("{\"name\":\"TourDesk\",\"extend\":\"TourBase\"}");
                InputSystem.RegisterLayoutMatcher("TourDesk",match);
                var better=InputSystem.GetDeviceById(id);
                Check(!first.added&&better.added&&better.layout=="TourDesk"&&better.description.product=="Traveler");
                Read(better.GetChildControl<AxisControl>("axis").ReadValue());
                InputSystem.RemoveDevice(better);
                InputSystem.RemoveLayout("TourDesk");InputSystem.RemoveLayout("TourBase");
                break;
            }
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            Exercise();phaseChecks[phase]=checks;phaseValues[phase]=count;
            complete=++phase==16;
        }catch(Exception ex){failure="phase "+phase+" check "+checks+" "+ex.ToString();Debug.LogError(failure);}
        finally{
            if(complete||failure!=null){
                if(listening)InputSystem.onLayoutChange-=Changed;
                InputSystem.settings.updateMode=previous;
            }
        }
    }
}
