using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.UI;
using UnityEngine.EventSystems;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class KioskTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[16];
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
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    // Each event is routed by Unity's own ExecuteEvents implementation.
    // Two listeners on one GameObject must each receive one callback.
    public sealed class Ticket : MonoBehaviour, IPointerClickHandler, ISubmitHandler,
        ICancelHandler, IMoveHandler, ISelectHandler, IDeselectHandler,
        ILayoutElement, ICanvasElement, IClipper
    {
        public int clicks, submits, cancels, moves, selections, deselections, lastId;
        public int horizontal, vertical, clips, rebuilds, layoutEnds, graphicEnds;
        public float width = 128;
        void IPointerClickHandler.OnPointerClick(PointerEventData e) { clicks++; lastId = e.pointerId; }
        void ISubmitHandler.OnSubmit(BaseEventData e) { submits++; e.Use(); }
        void ICancelHandler.OnCancel(BaseEventData e) { cancels++; }
        void IMoveHandler.OnMove(AxisEventData e) { moves += (int)e.moveDir; }
        void ISelectHandler.OnSelect(BaseEventData e) { selections++; }
        void IDeselectHandler.OnDeselect(BaseEventData e) { deselections++; }

        float ILayoutElement.maxWidth => 160;
        float ILayoutElement.maxHeight => 72;
        float ILayoutElement.minWidth => width - 10;
        float ILayoutElement.preferredWidth => width;
        float ILayoutElement.flexibleWidth => 0;
        float ILayoutElement.minHeight => 28;
        float ILayoutElement.preferredHeight => width * .5f;
        float ILayoutElement.flexibleHeight => 0;
        int ILayoutElement.layoutPriority => 9;
        void ILayoutElement.CalculateLayoutInputHorizontal() => horizontal++;
        void ILayoutElement.CalculateLayoutInputVertical() => vertical++;
        void ICanvasElement.Rebuild(CanvasUpdate step) => rebuilds |= 1 << (int)step;
        void ICanvasElement.LayoutComplete() => layoutEnds++;
        void ICanvasElement.GraphicUpdateComplete() => graphicEnds++;
        bool ICanvasElement.IsDestroyed() => !this;
        void IClipper.PerformClipping() => clips++;
    }

    public sealed class Seal : MaskableGraphic
    {
        public int paints;
        protected override void OnPopulateMesh(VertexHelper vh)
        {
            paints++;
            vh.Clear();
            vh.AddVert(new Vector3(-30, -16), color, Vector2.zero);
            vh.AddVert(new Vector3(-30,  16), color, Vector2.up);
            vh.AddVert(new Vector3( 30,   0), color, Vector2.right);
            vh.AddTriangle(0, 1, 2);
        }
    }

    public sealed class KioskButton : Button
    {
        public int hits;
        public override void OnPointerClick(PointerEventData data)
        {
            hits++;
            base.OnPointerClick(data);
        }
    }

    public sealed class ScreenCaster : BaseRaycaster
    {
        public GameObject destination;
        public override Camera eventCamera => null;
        public override int sortOrderPriority => 34;
        public override void Raycast(PointerEventData data, List<RaycastResult> output)
        {
            if (data.position.x < 100 || !destination) return;
            output.Add(new RaycastResult {
                gameObject = destination, module = this, distance = 1,
                index = output.Count, screenPosition = data.position
            });
        }
    }

    EventSystem events;
    RectTransform counter, icon;
    Ticket ticket;
    ScreenCaster caster;
    KioskButton button;
    Seal seal;
    int redeemed;
    void Redeem() => redeemed++;
    void Build()
    {
        events = new GameObject("Events").AddComponent<EventSystem>();
        var canvas = new GameObject("Canvas",typeof(RectTransform)).AddComponent<Canvas>();
        canvas.renderMode = RenderMode.ScreenSpaceOverlay;
        counter = new GameObject("Ticket", typeof(RectTransform)).GetComponent<RectTransform>();
        counter.SetParent(canvas.transform,false);
        counter.sizeDelta = new Vector2(192,96);
        icon = new GameObject("Icon", typeof(RectTransform)).GetComponent<RectTransform>();
        icon.SetParent(counter,false);
        icon.sizeDelta = new Vector2(64,40);
        ticket = counter.gameObject.AddComponent<Ticket>();
        button = counter.gameObject.AddComponent<KioskButton>();
        button.transition = Selectable.Transition.None;
        button.onClick.AddListener(Redeem);
        seal = icon.gameObject.AddComponent<Seal>();
        seal.color = new Color(.2f,.8f,1);
        caster = canvas.gameObject.AddComponent<ScreenCaster>();
        caster.destination = icon.gameObject;
    }
    void Layout()
    {
        int h=ticket.horizontal, v=ticket.vertical, paints=seal.paints;
        LayoutRebuilder.ForceRebuildLayoutImmediate(counter);
        Note(ticket.horizontal - h); Note(ticket.vertical - v);
        Note(LayoutUtility.GetMinWidth(counter)); Note(LayoutUtility.GetPreferredWidth(counter));
        Note(LayoutUtility.GetPreferredHeight(counter));
        Note(LayoutUtility.GetMaxWidth(counter));
        Note(LayoutUtility.GetLayoutProperty(counter,e=>e.maxHeight,(a,b)=>a<b,400,out var source));
        Note(source==ticket);
        ticket.rebuilds=ticket.clips=ticket.layoutEnds=ticket.graphicEnds=0;
        ClipperRegistry.Register(ticket);
        Note(CanvasUpdateRegistry.TryRegisterCanvasElementForLayoutRebuild(ticket));
        Note(CanvasUpdateRegistry.TryRegisterCanvasElementForGraphicRebuild(ticket));
        seal.SetVerticesDirty();
        Canvas.ForceUpdateCanvases();
        ClipperRegistry.Unregister(ticket);
        Note(ticket.rebuilds); Note(ticket.clips); Note(ticket.layoutEnds); Note(ticket.graphicEnds);
        Note(seal.paints>paints);
        var mesh = seal.canvasRenderer.GetMesh();
        Note(mesh ? mesh.vertexCount : -1);
        Check(ticket.layoutEnds>0 && ticket.graphicEnds>0,"Canvas dispatch");
    }

    void Hit(float x)
    {
        var data=new PointerEventData(events){position=new Vector2(x,175)};
        var results=new List<RaycastResult>();
        events.RaycastAll(data,results);
        Note(results.Count);
        if(results.Count>0){
            Note(results[0].module==caster);
            Note(results[0].gameObject==icon.gameObject);
            Note(results[0].screenPosition);
        }
        Note(caster.sortOrderPriority);
        Check(results.Count==(x>=100&&caster.isActiveAndEnabled?1:0),"Custom raycaster");
    }

    void Press(PointerEventData.InputButton b)
    {
        var data = new PointerEventData(events){pointerId=17,button=b};
        Note(ExecuteEvents.GetEventHandler<IPointerClickHandler>(icon.gameObject)==counter.gameObject);
        Note(ExecuteEvents.CanHandleEvent<IPointerClickHandler>(counter.gameObject));
        Note(ExecuteEvents.ExecuteHierarchy(icon.gameObject,data,ExecuteEvents.pointerClickHandler)==counter.gameObject);
        Note(ticket.lastId);
    }

    HorizontalLayoutGroup row;
    LayoutElement[] tabs;
    void MakeTabs()
    {
        var line = new GameObject("Tab row",typeof(RectTransform)).GetComponent<RectTransform>();
        line.SetParent(counter.parent,false);
        line.sizeDelta=new Vector2(370,140);
        row=line.gameObject.AddComponent<HorizontalLayoutGroup>();
        row.padding=new RectOffset(8,12,4,6);
        row.spacing=5;
        row.childControlWidth=row.childControlHeight=true;
        row.childForceExpandWidth=row.childForceExpandHeight=false;
        row.childAlignment=TextAnchor.MiddleCenter;
        row.childScaleWidth=true;
        tabs=new LayoutElement[3];
        for(int i=0;i<tabs.Length;i++){
            var rect=new GameObject("Tab "+i,typeof(RectTransform)).GetComponent<RectTransform>();
            rect.SetParent(line,false);
            var e=rect.gameObject.AddComponent<LayoutElement>();
            e.minWidth=20;
            e.minHeight=10;
            e.preferredWidth=40;
            e.preferredHeight=40;
            e.maxWidth=i==0?50:i==1?100:160;
            e.maxHeight=70+i*10;
            e.flexibleWidth=i==1?2:1;
            e.flexibleHeight=1;
            tabs[i]=e;
        }
    }

    void SizeTabs(float width)
    {
        var line=(RectTransform)row.transform;
        line.sizeDelta=new Vector2(width,140);
        LayoutRebuilder.ForceRebuildLayoutImmediate(line);
        Note(row.maxWidth); Note(row.maxHeight);
        Note(LayoutUtility.GetMaxSize(line,0)); Note(LayoutUtility.GetMaxHeight(line));
        Note(LayoutUtility.GetPreferredWidth(line)); Note(LayoutUtility.GetPreferredHeight(line));
        foreach(var e in tabs){
            var rect=(RectTransform)e.transform;
            Note(e.maxWidth); Note(e.maxHeight);
            Note(rect.rect); Note(rect.anchoredPosition);
        }
        Check(Mathf.Abs(((RectTransform)tabs[0].transform).rect.width-50)<.001f,"First cap");
    }

    void Update()
    {
        if (complete) return;
        switch(stage)
        {
            case 0:
                Build();
                Note(ticket.isActiveAndEnabled); Note(seal); Note(button); Note(caster);
                break;
            case 1:
                Layout();
                break;
            case 2:
                Hit(25); Hit(136);
                caster.enabled=false;
                Hit(136);
                caster.enabled=true;
                break;
            case 3:
                Press(PointerEventData.InputButton.Left);
                Check(ticket.clicks==1&&button.hits==1&&redeemed==1,"Two listeners");
                break;
            case 4:
                Press(PointerEventData.InputButton.Right);
                break;
            case 5:
                ticket.enabled=false;
                Press(PointerEventData.InputButton.Left);
                break;
            case 6:
                button.enabled=false;
                Press(PointerEventData.InputButton.Left);
                break;
            case 7:
                ticket.enabled=true;
                Press(PointerEventData.InputButton.Left);
                break;
            case 8:
                var axis=new AxisEventData(events){moveDir=MoveDirection.Right};
                Note(ExecuteEvents.Execute(counter.gameObject,axis,ExecuteEvents.moveHandler));
                var message=new BaseEventData(events);
                Note(ExecuteEvents.Execute(counter.gameObject,message,ExecuteEvents.submitHandler));
                Note(message.used);
                Note(ExecuteEvents.Execute(counter.gameObject,message,ExecuteEvents.cancelHandler));
                events.SetSelectedGameObject(counter.gameObject);
                Note(events.currentSelectedGameObject==counter.gameObject);
                break;
            case 9:
                events.SetSelectedGameObject(null);
                Note(!events.currentSelectedGameObject);
                ticket.width=168;
                Layout();
                break;
            case 10:
                button.enabled=true;
                button.interactable=false;
                Press(PointerEventData.InputButton.Left);
                break;
            case 11:
                button.interactable=true;
                Press(PointerEventData.InputButton.Left);
                button.onClick.RemoveListener(Redeem);
                Press(PointerEventData.InputButton.Left);
                Check(redeemed==3 && ticket.clicks==6 && button.hits==6,"Button listener and interactability");
                break;
            case 12:
                MakeTabs();
                SizeTabs(370);
                break;
            case 13:
                SizeTabs(290);
                break;
            case 14:
                tabs[0].transform.localScale=new Vector3(1.5f,1,1);
                row.reverseArrangement=true;
                SizeTabs(315);
                break;
            case 15:
                tabs[1].maxWidth=76;
                tabs[2].maxHeight=24;
                tabs[2].preferredHeight=140;
                SizeTabs(500);
                complete=true;
                break;
        }
        Note(ticket.clicks); Note(ticket.submits); Note(ticket.cancels); Note(ticket.moves);
        Note(ticket.selections); Note(ticket.deselections);
        Note(button.hits); Note(redeemed); Note(button.interactable);
        End();
    }
}
