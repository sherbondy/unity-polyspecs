using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using UnityEngine.XR.Interaction.Toolkit.UI;
using UnityEngine.EventSystems;
using UnityEngine.UIElements;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class KeycapTrial : MonoBehaviour
{
    public XRInteractionManager room;
    public XRPokeInteractor tip;
    public XRSimpleInteractable pad;
    public XRPokeFilter filter;
    public UIDocument panel;
    public PanelInputConfiguration routing;
    public XRUIToolkitManager manager;
    public BoxCollider blocker;
    Button first,second;
    int bubbled,enters,exits,downs,ups,left,right,hoverIn,hoverOut;
    int pointer=-1;
    VisualElement target;
    UIDocument owner;
    public int count, stage, checks;
    public int[] sections = new int[79];
    public float[] samples = new float[4096];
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

    Button Key(string title,float x)
    {
        var key=new Button{name=title};
        var style=key.style;
        style.position=Position.Absolute;
        style.left=x;
        style.top=40;
        style.width=120;
        style.height=120;
        style.marginTop=style.marginRight=style.marginBottom=style.marginLeft=0;
        style.backgroundColor=new Color(.2f,.5f,.8f,1);
        key.RegisterCallback<PointerDownEvent>(e=>{downs++;pointer=e.pointerId;},TrickleDown.TrickleDown);
        key.RegisterCallback<PointerDownEvent>(e=>bubbled++);
        key.RegisterCallback<PointerUpEvent>(e=>ups++);
        key.RegisterCallback<PointerEnterEvent>(e=>enters++);
        key.RegisterCallback<PointerLeaveEvent>(e=>exits++);
        panel.rootVisualElement.Add(key);
        return key;
    }

    void Start()
    {
        first=Key("First",140);
        second=Key("Second",270);
        first.clicked+=()=>left++;
        second.clicked+=()=>right++;
        tip.uiHoverEntered.AddListener(e=>{
            if(e.uiDocument==null)return;
            hoverIn++;
            owner=e.uiDocument;
            target=e.visualElement;
        });
        tip.uiHoverExited.AddListener(e=>{
            if(e.uiDocument==null)return;
            hoverOut++;
            owner=null;
            target=null;
        });
    }

    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        Check(routing.panelInputRedirection==PanelInputConfiguration.PanelInputRedirection.Never,"native panel events");
        Check(panel.panelSettings.renderMode==PanelRenderMode.WorldSpace,"world-space document");
        Check(bubbled==0,"button owns pointer down");
        Check(tip.IsHovering(pad)==pad.IsHovered(tip),"XRI hover symmetry");
        Check(tip.IsSelecting(pad)==pad.IsSelected(tip),"XRI select symmetry");
        Note(tip.transform.position);
        Note(tip.IsHovering(pad));Note(tip.IsSelecting(pad));
        Note(pad.colliders.Count);Note(panel.GetComponent<BoxCollider>()!=null);
        Note((int)routing.panelInputRedirection);Note(routing.processWorldSpaceInput);
        Note(routing.interactionLayers.value);Note(routing.maxInteractionDistance);
        Note(routing.autoCreatePanelComponents);Note(routing.defaultEventCameraIsMainCamera);
        Note(hoverIn);Note(hoverOut);Note(owner==panel);Note(target==first);Note(target==second);
        Note(enters);Note(exits);Note(downs);Note(ups);
        Note(left);Note(right);Note(pointer);
        Note(tip.enabled);Note(tip.enableUIInteraction);Note(filter.enabled);
        Note(bubbled);Note(panel.transform.position);Note(filter.pokeCollider!=null);
        switch(stage){
            case 0:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 1:filter.enabled=true;tip.transform.position=new Vector3(0f,0,0.75f);break;
            case 2:tip.transform.position=new Vector3(0f,0,0.8f);break;
            case 3:tip.transform.position=new Vector3(0f,0,0.87f);break;
            case 4:tip.transform.position=new Vector3(0f,0,0.92f);break;
            case 5:tip.transform.position=new Vector3(0f,0,0.945f);break;
            case 6:tip.transform.position=new Vector3(0f,0,0.965f);break;
            case 7:tip.transform.position=new Vector3(0f,0,0.98f);break;
            case 8:tip.transform.position=new Vector3(0f,0,0.989f);break;
            case 9:tip.transform.position=new Vector3(0f,0,0.998f);break;
            case 10:tip.transform.position=new Vector3(0f,0,1.01f);break;
            case 11:tip.transform.position=new Vector3(0f,0,1.017f);break;
            case 12:tip.transform.position=new Vector3(0f,0,0.99f);break;
            case 13:tip.transform.position=new Vector3(0f,0,0.96f);break;
            case 14:tip.transform.position=new Vector3(0f,0,0.94f);break;
            case 15:tip.transform.position=new Vector3(0f,0,0.83f);break;
            case 16:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 17:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 18:routing.interactionLayers=2;tip.transform.position=new Vector3(0f,0,0.95f);break;
            case 19:tip.transform.position=new Vector3(0f,0,0.95f);break;
            case 20:routing.interactionLayers=1;tip.transform.position=new Vector3(0f,0,0.95f);break;
            case 21:routing.maxInteractionDistance=.4f;tip.transform.position=new Vector3(0f,0,0.95f);break;
            case 22:tip.transform.position=new Vector3(0f,0,0.95f);break;
            case 23:routing.maxInteractionDistance=4f;tip.transform.position=new Vector3(0f,0,0.95f);break;
            case 24:blocker.enabled=true;tip.transform.position=new Vector3(0f,0,0.95f);break;
            case 25:tip.transform.position=new Vector3(0f,0,0.95f);break;
            case 26:blocker.enabled=false;tip.transform.position=new Vector3(0f,0,0.95f);break;
            case 27:routing.processWorldSpaceInput=false;tip.transform.position=new Vector3(0f,0,0.95f);break;
            case 28:tip.transform.position=new Vector3(0f,0,0.95f);break;
            case 29:routing.processWorldSpaceInput=true;tip.transform.position=new Vector3(0f,0,0.95f);break;
            case 30:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 31:filter.pokeConfiguration=new PokeThresholdDatumProperty(new PokeThresholdData{enablePokeAngleThreshold=false});tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 32:tip.transform.position=new Vector3(0.13f,0,0.8f);break;
            case 33:tip.transform.position=new Vector3(0.13f,0,0.86f);break;
            case 34:tip.transform.position=new Vector3(0.13f,0,0.92f);break;
            case 35:tip.transform.position=new Vector3(0.13f,0,0.96f);break;
            case 36:tip.transform.position=new Vector3(0.13f,0,0.98f);break;
            case 37:tip.transform.position=new Vector3(0.13f,0,1.01f);break;
            case 38:tip.transform.position=new Vector3(0.13f,0,1.01f);break;
            case 39:tip.transform.position=new Vector3(0.13f,0,0.95f);break;
            case 40:tip.transform.position=new Vector3(0.13f,0,0.94f);break;
            case 41:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 42:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 43:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 44:tip.transform.position=new Vector3(0f,0,0.92f);break;
            case 45:tip.transform.position=new Vector3(0f,0,0.999f);break;
            case 46:tip.transform.position=new Vector3(0f,0,1.01f);break;
            case 47:tip.transform.position=new Vector3(0.13f,0,1.01f);break;
            case 48:tip.transform.position=new Vector3(0.13f,0,0.95f);break;
            case 49:tip.transform.position=new Vector3(0.13f,0,0.94f);break;
            case 50:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 51:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 52:tip.transform.position=new Vector3(0f,0,0.91f);break;
            case 53:tip.enableUIInteraction=false;tip.transform.position=new Vector3(0f,0,0.94f);break;
            case 54:tip.transform.position=new Vector3(0f,0,0.998f);break;
            case 55:tip.transform.position=new Vector3(0f,0,0.991f);break;
            case 56:tip.transform.position=new Vector3(0f,0,0.94f);break;
            case 57:tip.enableUIInteraction=true;tip.transform.position=new Vector3(0f,0,0.94f);break;
            case 58:tip.transform.position=new Vector3(0f,0,0.96f);break;
            case 59:tip.enabled=false;tip.transform.position=new Vector3(0f,0,0.94f);break;
            case 60:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 61:tip.enabled=true;tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 62:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 63:tip.transform.position=new Vector3(0f,0,0.925f);break;
            case 64:tip.transform.position=new Vector3(0f,0,0.998f);break;
            case 65:tip.transform.position=new Vector3(0f,0,1.01f);break;
            case 66:panel.transform.position=new Vector3(.35f,0,1f);tip.transform.position=new Vector3(0f,0,1.01f);break;
            case 67:tip.transform.position=new Vector3(0f,0,0.94f);break;
            case 68:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 69:panel.transform.position=Vector3.forward;tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 70:tip.transform.position=new Vector3(0f,0,0.92f);break;
            case 71:tip.transform.position=new Vector3(0f,0,0.998f);break;
            case 72:tip.transform.position=new Vector3(0f,0,1.01f);break;
            case 73:tip.transform.position=new Vector3(0f,0,0.94f);break;
            case 74:tip.transform.position=new Vector3(0f,0,0.92f);break;
            case 75:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 76:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 77:tip.transform.position=new Vector3(0f,0,0.72f);break;
            case 78:complete=true;break;
        }
        End();
    }
}
