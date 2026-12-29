using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using UnityEngine.XR.Interaction.Toolkit.UI;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class KeystoneTrial : MonoBehaviour
{
    public XRUIInputModule input;
    public XRRayInteractor pen;
    public XRPokeInteractor tip;
    public TrackedDeviceGraphicRaycaster caster;
    public Button button;
    public Toggle flag;
    public Slider level;
    public BoxCollider blocker;
    int entered,exited,downs,ups,pressed,released,clicks,changes,slides,contacts,retreats;
    readonly List<IUIInteractor> registered=new List<IUIInteractor>();
    public int count, stage, checks;
    public int[] sections = new int[75];
    public float[] samples = new float[12288];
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

    void Start()
    {
        pen.uiPressInput.inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue;
        button.onClick.AddListener(()=>clicks++);
        flag.onValueChanged.AddListener(b=>changes++);
        level.onValueChanged.AddListener(x=>slides++);
        pen.uiHoverEntered.AddListener(e=>entered++);
        pen.uiHoverExited.AddListener(e=>exited++);
        tip.uiHoverEntered.AddListener(e=>contacts++);
        tip.uiHoverExited.AddListener(e=>retreats++);
        input.pointerDown+=(obj,d)=>{downs++;if(obj==button.gameObject)pressed++;};
        input.pointerUp+=(obj,d)=>{ups++;if(obj==button.gameObject)released++;};
    }
    void Ray(float x,float y=0)=>pen.transform.position=new Vector3(x,y,0);
    void Press(bool down)=>pen.uiPressInput.QueueManualState(down,down?1f:0f);
    void Poke(float x,float z,float y=0)=>tip.transform.position=new Vector3(x,y,z);
    int Id(GameObject node)=>!node?0:node==button.gameObject?1:node==flag.gameObject?2:node==level.gameObject?3:4;
    void Sample(IUIInteractor item)
    {
        var retained=item.TryGetUIModel(out var m);
        Note(retained);
        Note(retained&&input.GetInteractor(m.pointerId)==item);
        Note((int)m.interactionType);Note(m.select);Note(m.isScrollable);
        Note(Id(m.currentRaycast.gameObject));Note(Id(m.selectableObject));
        Note(m.currentRaycastEndpointIndex);Note(m.currentRaycast.worldPosition);
        Note(m.currentRaycast.worldNormal);Note(m.currentRaycast.distance);
        Note(m.position);Note(m.orientation);Note(m.raycastPoints?.Count??0);
    }
    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        input.GetRegisteredInteractors(registered);
        Check(caster.eventCamera!=null,"event camera");
        Check(registered.Count<=2,"unique registrations");
        Check(clicks<=downs,"pointer edges");
        Check(level.value>=0&&level.value<=1,"slider limits");
        Note(registered.Count);Note(registered.Contains(tip));Note(registered.Contains(pen));
        Note(entered);Note(exited);Note(contacts);Note(retreats);
        Note(downs);Note(ups);Note(pressed);Note(released);Note(clicks);Note(changes);Note(slides);
        Note(Id(EventSystem.current.currentSelectedGameObject));
        Note(flag.isOn);Note(level.value);Note(button.interactable);
        Note(TrackedDeviceGraphicRaycaster.IsPokeInteractingWithUI(tip));
        Note(TrackedDeviceGraphicRaycaster.IsPokeSelectingWithUI(tip));
        Note(tip.clickUIOnDown);Note(caster.checkFor3DOcclusion);Note(caster.enabled);
        Note(pen.TryGetCurrentUIRaycastResult(out var hit,out var index));Note(Id(hit.gameObject));Note(index);
        Note(pen.TryGetHitInfo(out var position,out var normal,out var end,out var valid));
        Note(position);Note(normal);Note(end);Note(valid);
        Sample(pen);
        Sample(tip);
        switch(stage){
            case 0:break;
            case 1:break;
            case 2:Ray(-.6f);break;
            case 3:break;
            case 4:break;
            case 5:Press(true);break;
            case 6:break;
            case 7:Press(false);break;
            case 8:break;
            case 9:Ray(.6f);break;
            case 10:break;
            case 11:Press(true);break;
            case 12:break;
            case 13:Press(false);break;
            case 14:break;
            case 15:Ray(-.5f,-.75f);break;
            case 16:break;
            case 17:Press(true);break;
            case 18:break;
            case 19:Ray(.6f,-.75f);break;
            case 20:break;
            case 21:Press(false);break;
            case 22:break;
            case 23:Ray(-.6f);break;
            case 24:break;
            case 25:Press(true);break;
            case 26:Ray(2);break;
            case 27:break;
            case 28:Press(false);break;
            case 29:Ray(-.6f);break;
            case 30:break;
            case 31:caster.checkFor3DOcclusion=true;blocker.enabled=true;Ray(-.61f);break;
            case 32:break;
            case 33:blocker.enabled=false;Ray(-.6f);break;
            case 34:break;
            case 35:pen.enableUIInteraction=false;break;
            case 36:break;
            case 37:pen.enableUIInteraction=true;Ray(.6f);break;
            case 38:break;
            case 39:Poke(-.6f,.86f);break;
            case 40:Poke(-.6f,.94f);break;
            case 41:break;
            case 42:break;
            case 43:Poke(-.6f,.999f);break;
            case 44:break;
            case 45:break;
            case 46:Poke(-.6f,.96f);break;
            case 47:break;
            case 48:break;
            case 49:Poke(-.6f,.76f);break;
            case 50:break;
            case 51:tip.clickUIOnDown=true;Poke(-.6f,.94f);Ray(2);break;
            case 52:break;
            case 53:break;
            case 54:Poke(-.6f,.9995f);break;
            case 55:break;
            case 56:break;
            case 57:Poke(-.6f,.95f);break;
            case 58:break;
            case 59:Poke(-.6f,.8f);break;
            case 60:break;
            case 61:Ray(-.6f);Poke(.6f,.94f);break;
            case 62:break;
            case 63:Press(true);Poke(.6f,.999f);break;
            case 64:break;
            case 65:Press(false);Poke(.6f,.93f);break;
            case 66:break;
            case 67:caster.enabled=false;break;
            case 68:break;
            case 69:caster.enabled=true;break;
            case 70:break;
            case 71:Ray(2);Poke(2,.7f);break;
            case 72:break;
            case 73:break;
            case 74:complete=true;break;
        }
        Physics.SyncTransforms();
        End();
    }
}
