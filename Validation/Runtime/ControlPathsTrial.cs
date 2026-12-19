using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Controls;
using UnityEngine.InputSystem.Utilities;
using Options=UnityEngine.InputSystem.InputControlPath.HumanReadableStringOptions;

// Device IDs differ across processes. Compare identities and relationships,
// plus the UTF-16 text of every path and label, without persisting IDs.
public sealed class ControlPathsTrial : MonoBehaviour
{
    public bool complete;
    public int checks,count;
    public string failure;
    [NonSerialized] public float[] samples;
    int changes;

    void Check(bool ok,string message)
    {
        if(!ok)throw new Exception(message);
        checks++;
    }
    void Add(int x){samples[count++]=x;}
    void Flag(bool b){Add(b?1:0);}
    void Label(string s)
    {
        Add(s==null?-1:s.Length);
        if(s!=null)for(int i=0;i<s.Length;i++)Add(s[i]);
    }
    void Record(InputControl c)
    {
        Label(c.name);Label(c.path);Label(c.layout);
        Label(c.displayName);Label(c.shortDisplayName);Label(c.variants);
        Flag(c.noisy);Flag(c.synthetic);
        Add(c.valueSizeInBytes);Add(c.children.Count);
        Add(c.aliases.Count);
        foreach(var item in c.aliases)Label(item.ToString());
        Add(c.usages.Count);
        foreach(var item in c.usages)Label(item.ToString());
        Check(c.device.added&&c.device==InputSystem.GetDeviceById(c.device.deviceId),"device identity "+c.path);
        Check(InputSystem.FindControl(c.path)==c,"canonical "+c.path);
    }
    void PathCase(InputControl root,InputControl target,string path)
    {
        var found=InputControlPath.TryFindControl(root,path);
        Label(found==null?null:found.path);
        var child=InputControlPath.TryFindChild(root,path);
        Label(child==null?null:child.path);
        Flag(InputControlPath.Matches(path,target));
        Flag(InputControlPath.MatchesPrefix(path,target));
        Label(InputControlPath.TryGetDeviceLayout(path));
        Label(InputControlPath.TryGetControlLayout(path));
        var usages=InputControlPath.TryGetDeviceUsages(path);
        Add(usages==null?-1:usages.Length);
        if(usages!=null)foreach(string u in usages)Label(u);
        Label(InputControlPath.ToHumanReadableString(path));
        Label(InputControlPath.ToHumanReadableString(path,out var layout,out var relative,Options.UseShortNames));
        Label(layout);Label(relative);
        Label(InputControlPath.ToHumanReadableString(path,out layout,out relative,Options.OmitDevice,root));
        Label(layout);Label(relative);
        int parts=0;
        foreach(var item in InputControlPath.Parse(path)){
            Label(item.name);Label(item.layout);Label(item.displayName);Flag(item.Matches(target));
            int u=0;
            foreach(var usage in item.usages){Label(usage);u++;}
            Add(u);parts++;
        }
        Check(parts>0,"parse "+path);
        var all=InputControlPath.TryFindControls(root,path);
        Add(all.Length);
        foreach(var c in all)Label(c.path);
        Check(found==(all.Length>0?all[0]:null),"first "+path);
    }
    void Changed(InputDevice device,InputDeviceChange change)
    {
        if(device==Gamepad.current&&change==InputDeviceChange.UsageChanged)changes++;
    }
    void TestUsages(Gamepad pad)
    {
        InputSystem.onDeviceChange+=Changed;
        try{
            InputSystem.SetDeviceUsage(pad,"Pilot");
            Check(InputSystem.GetDevice<Gamepad>("pilot")==pad,"usage");
            var second=new InternedString("Menu");
            InputSystem.AddDeviceUsage(pad,second);
            InputSystem.AddDeviceUsage(pad,"menu");
            Check(pad.usages.Count==2&&pad.usages[1]==second,"deduplicated");
            Check(InputSystem.GetDevice<Gamepad>(second)==pad,"token usage");
            Check(InputSystem.FindControl("<Gamepad>{Pilot}/a")==pad.buttonSouth,"usage and alias");
            Check(InputControlPath.Matches("<Gamepad>{Pilot}{Menu}/buttonSouth",pad.buttonSouth),"usage intersection");
            PathCase(pad,pad.buttonSouth,"<Gamepad>{Pilot}/buttonSouth");
            InputSystem.RemoveDeviceUsage(pad,"pilot");
            InputSystem.RemoveDeviceUsage(pad,"pilot");
            Check(InputSystem.GetDevice<Gamepad>("Pilot")==null,"usage removed");
            Check(InputSystem.FindControl("<Gamepad>{Pilot}/a")==null,"path removed");
            InputSystem.SetDeviceUsage(pad,string.Empty);
            Check(changes==4&&pad.usages.Count==0,"usage events");
            Add(changes);
        }finally{InputSystem.onDeviceChange-=Changed;}
    }
    void TestNames()
    {
        var a=new InternedString("Trigger");
        var b=new InternedString("TRIGGER");
        string display=a;
        Check(a.length==7&&display=="Trigger"&&a.ToLower()=="trigger"&&a.ToUpper()=="TRIGGER","spelling");
        Check(a==b&&a=="trigger"&&"trIgger"==b&&a.Equals("trigger")&&a.CompareTo(b)==0,"case");
        Check(a.GetHashCode()==b.GetHashCode()&&((object)a).Equals(b),"intern equality");
        Check(a!=new InternedString("Z")&&a<new InternedString("Z"),"order");
        InternedString empty=default;
        Check(empty.IsEmpty()&&empty.length==0&&empty.ToString()==""&&empty.ToUpper()==null,"empty");
        Label(display);
    }
    void TestFind(Gamepad pad,Touchscreen screen)
    {
        Check(pad["a"]==pad.buttonSouth&&pad.TryGetChildControl("cross")==pad.buttonSouth,"aliases");
        Check(pad.GetChildControl<AxisControl>("leftStick/x")==pad.leftStick.x,"typed get");
        Check(pad.TryGetChildControl("notHere")==null,"no child");
        Check(InputControlPath.TryFindChild<StickControl>(pad,"*")==pad.leftStick,"child");
        Check(InputControlPath.TryFindControl<ButtonControl>(pad,"xx<Gamepad>/a",2)==pad.buttonSouth,"index");
        Check(InputControlPath.TryFindControl<StickControl>(pad,"<Gamepad>/a")==null,"typed miss");
        Check(InputControlPath.Combine(pad.leftStick,"x")==pad.leftStick.x.path,"combine");
        Check(InputControlPath.Combine(null,"test")=="/test","no parent");
        Check(InputSystem.GetDevice("Gamepad")==pad&&InputSystem.GetDevice(typeof(Gamepad))==pad,"device type");
        Check(InputSystem.GetDevice<Touchscreen>()==screen,"touch device");
        Check(InputSystem.FindControl("<Gamepad>/a")==pad.buttonSouth,"system alias");
        Check(screen["touch1/position/x"].parent==screen.touches[1].position,"parent");
        var selected=InputSystem.FindControls<StickControl>("<Gamepad>/*");
        try{
            Check(selected.Count==2&&selected[0]==pad.leftStick&&selected[1]==pad.rightStick,"sticks");
            int added=InputSystem.FindControls("<Gamepad>/leftStick",ref selected);
            Check(added==1&&selected.Count==3&&selected[2]==pad.leftStick,"append");
            added=InputControlPath.TryFindControls(pad,"<Gamepad>/rightStick",0,ref selected);
            Check(added==1&&selected.Count==4&&selected[3]==pad.rightStick,"local append");
            Add(selected.Count);
        }finally{selected.Dispose();}
        var raw=InputSystem.FindControls("<Touchscreen>/touch*/position");
        try{
            Check(raw.Count==10&&raw[1]==screen.touches[1].position,"touch positions");
            int added=InputControlPath.TryFindControls(pad,"<Gamepad>/leftStick/*",ref raw);
            Check(added==6&&raw.Count==16,"six axes and directions");
            Add(raw.Count);
        }finally{raw.Dispose();}
    }
    void TestActions(Gamepad pad)
    {
        var shoot=new InputAction("Shoot",InputActionType.Button,"<Gamepad>{Pilot}/a");
        try{
            shoot.Enable();
            Check(shoot.controls.Count==0,"unassigned");
            InputSystem.SetDeviceUsage(pad,"Pilot");
            Check(shoot.controls.Count==1&&shoot.controls[0]==pad.buttonSouth,"role assigned");
            Check(shoot.GetBindingIndexForControl(pad.buttonSouth)==0,"lookup by alias");
            Check(shoot.GetBindingIndexForControl(pad.buttonEast)==-1,"lookup missing");
            Label(shoot.GetBindingDisplayString(0,out string layout,out string control));
            Label(layout);Label(control);
            shoot.ApplyBindingOverride(0,"<Gamepad>/b*");
            Check(shoot.controls.Count==4,"expanded override");
            foreach(var c in shoot.controls)Label(c.path);
            Check(shoot.GetBindingIndexForControl(pad.buttonWest)==0,"lookup wildcard");
            shoot.ApplyBindingOverride(0,"<Gamepad>/{Submit}");
            Check(shoot.controls.Count==1&&shoot.controls[0]==pad.buttonSouth,"usage override");
            Label(shoot.GetBindingDisplayString(0,out layout,out control));
            Label(layout);Label(control);
            shoot.RemoveBindingOverride(0);
            InputSystem.RemoveDeviceUsage(pad,"Pilot");
            Check(shoot.controls.Count==0,"usage removed while enabled");
        }finally{
            shoot.Disable();
            shoot.Dispose();
            InputSystem.SetDeviceUsage(pad,"");
        }
    }
    void Start()
    {
        try{
            samples=new float[24576];
            var screen=Touchscreen.current;
            var pad=Gamepad.current;
            Check(pad!=null&&screen!=null,"input sources");
            Add(pad.allControls.Count);Add(screen.allControls.Count);
            Record(pad);
            foreach(var control in pad.allControls)Record(control);
            Record(screen);Record(screen.primaryTouch);Record(screen.touches[1]);
            Record(screen.touches[1].press);Record(screen.touches[1].position);Record(screen.touches[1].position.x);
            TestNames();TestFind(pad,screen);TestUsages(pad);
            foreach(string path in new[]{"<Gamepad>","<Gamepad>/b*","<Gamepad>/*","<Gamepad>/<Button>",
                "<Gamepad>/{PrimaryAction}","<Gamepad>/#(Button South)","<Gamepad>/a","<Gamepad>/cross",
                "<Gamepad>/leftStick/x","<Gamepad>/leftStick/<Button>","<Gamepad>/leftStick/*","<Gamepad>/missing",
                "/Gamepad/buttonSouth","buttonSouth","<Gamepad>/buttonSouth","<Gamepad>/dpad/x"})
                PathCase(pad,pad.buttonSouth,path);
            foreach(string path in new[]{"<Pointer>/press","<Touchscreen>/primaryTouch","<Touchscreen>/touch1/position/x",
                "<Touchscreen>/touch1/<Button>","<Touchscreen>/touch*/position","<Touchscreen>/{Primary2DMotion}"})
                PathCase(screen,screen.touches[1].position.x,path);
            TestActions(pad);
            complete=true;
        }catch(Exception ex){failure=ex.Message;}
    }
}
