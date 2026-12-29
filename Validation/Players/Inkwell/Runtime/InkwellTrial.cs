using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using UnityEngine.XR.Interaction.Toolkit.UI;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class InkwellTrial : MonoBehaviour, IUIHoverInteractor, IUIInteractorRegistrationHandler
{
    public XRUIInputModule input;
    public Button button;
    public Toggle flag;
    public Slider level;

    public UIHoverEnterEvent uiHoverEntered { get; } = new UIHoverEnterEvent();
    public UIHoverExitEvent uiHoverExited { get; } = new UIHoverExitEvent();
    readonly List<IUIInteractor> registered=new List<IUIInteractor>();
    int added, removed, entered, exited, downs, ups, clicks, changes, slides, pressed, released;
    int first, frame=-1;
    GameObject hover;
    public int count, stage, checks;
    public int[] sections = new int[29];
    public float[] samples = new float[1100];
    public string failure;
    public bool complete;

    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;

    public void OnRegistered(UIInteractorRegisteredEventArgs args)
    {
        added++;
        Check(args.inputModule==input&&args.interactor==this,"registration");
    }

    public void OnUnregistered(UIInteractorUnregisteredEventArgs args)
    {
        if(complete)return;
        removed++;
        Check(args.inputModule==input&&args.interactor==this&&!args.inputModuleDestroyed,"removal");
    }

    public void OnUIHoverEntered(UIHoverEventArgs args)
    {
        if(complete)return;
        hover=args.uiObject;
        Check(args.interactorObject==this&&hover!=null&&args.deviceModel.currentRaycast.gameObject==hover,"entered graphic");
        uiHoverEntered.Invoke(args);
    }

    public void OnUIHoverExited(UIHoverEventArgs args)
    {
        if(complete)return;
        Check(args.interactorObject==this&&hover==args.uiObject,"left graphic");
        hover=null;
        uiHoverExited.Invoke(args);
    }

    public bool TryGetUIModel(out TrackedDeviceModel model)=>input.GetTrackedDeviceModel(this,out model);

    public void UpdateUIModel(ref TrackedDeviceModel model)
    {
        if(complete)return;
        frame=stage;
        var point=new Vector3(-.6f,0,0);
        if(stage==0||stage==10||stage==11||stage==28)point.x=2;
        if(stage>=5&&stage<=7)point.x=.6f;
        if(stage>=12&&stage<=16){
            point.y=-.75f;
            point.x=stage<=13?-.5f:stage==14?0:.5f;
        }
        model.position=point;
        model.orientation=Quaternion.identity;
        model.raycastLayerMask=stage==20?0:-1;
        model.raycastPoints.Clear();
        model.raycastPoints.Add(point);
        model.raycastPoints.Add(point+Vector3.forward*3);
        model.select=stage==2||stage==3||stage==6||stage==9||stage==10||
            stage>=13&&stage<=15||stage==18||stage==22||stage==26;
    }

    void Start()
    {
        button.onClick.AddListener(()=>clicks++);
        flag.onValueChanged.AddListener(b=>changes++);
        level.onValueChanged.AddListener(x=>slides++);
        uiHoverEntered.AddListener(args=>entered++);
        uiHoverExited.AddListener(args=>exited++);
        input.pointerDown+=(obj,d)=>{downs++;if(obj==button.gameObject)pressed++;};
        input.pointerUp+=(obj,d)=>{ups++;if(obj==button.gameObject)released++;};
        input.RegisterInteractor(this);
        input.RegisterInteractor(this);
        Check(added==1&&removed==0,"single registration");
    }

    int Identity(GameObject g)=>!g?0:g==button.gameObject?1:g==flag.gameObject?2:g==level.gameObject?3:4;

    void Update()
    {
        if(complete)return;
        bool detached=stage==23||stage==24;
        if(!detached&&frame!=stage)return;
        Check(TryGetUIModel(out var m),"retained pointer model");
        if(stage==0)first=m.pointerId;
        Check(first>=0&&m.pointerId==first,"stable pointer id");
        input.GetRegisteredInteractors(registered);
        Check(registered.Count==(detached?0:1),"registered list");
        Check(input.GetInteractor(m.pointerId)==(detached?null:this),"reverse lookup");
        Note(added); Note(removed); Note(entered); Note(exited);
        Note(downs); Note(ups); Note(pressed); Note(released);
        Note(clicks); Note(changes); Note(slides);
        Note(flag.isOn); Note(level.value); Note(button.interactable);
        Note(Identity(hover)); Note(Identity(m.currentRaycast.gameObject));
        Note(Identity(m.selectableObject)); Note(m.isScrollable);
        Note(m.currentRaycastEndpointIndex); Note(m.currentRaycast.worldPosition);
        Note(m.currentRaycast.distance); Note(m.select);
        Note(Identity(EventSystem.current.currentSelectedGameObject));
        Note(m.raycastPoints.Count); Note(m.position);
        switch(stage)
        {
            case 1: Check(hover==button.gameObject,"button focus"); break;
            case 3: Check(clicks==0&&pressed==1,"hold"); break;
            case 4: Check(clicks==1&&released==1,"button click"); break;
            case 7: Check(flag.isOn&&changes==1,"toggle"); break;
            case 11: Check(!hover&&clicks==1&&released==2,"cancel away"); break;
            case 13: Check(Mathf.Abs(level.value-.25f)<.002f,"track press"); break;
            case 16:
                Check(Mathf.Abs(level.value-.75f)<.002f&&slides>=3,"track drag");
                button.interactable=false;
                break;
            case 19: Check(clicks==1,"disabled button");button.interactable=true; break;
            case 20: Check(!hover&&!m.currentRaycast.isValid,"layer mask"); break;
            case 21: Check(hover==button.gameObject,"mask restored"); break;
            case 22: input.UnregisterInteractor(this);break;
            case 24:
                Check(!hover&&removed==1&&clicks==1,"cancel on detach");
                input.RegisterInteractor(this);
                break;
            case 25: Check(added==2&&hover==button.gameObject,"return"); break;
            case 28:
                Check(clicks==2&&changes==1,"second activation");
                Check(!hover&&entered==exited,"balanced hover");
                complete=true;
                break;
        }
        End();
    }
}
