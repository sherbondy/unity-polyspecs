using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

// Log the event data as the handler saw it. In particular a release can
// change pointerPress and dragging between successive handlers.
public sealed class PointerOwnersTrial : MonoBehaviour, IPointerEnterHandler, IPointerExitHandler,
    IPointerDownHandler, IPointerUpHandler, IPointerClickHandler, IInitializePotentialDragHandler,
    IBeginDragHandler, IDragHandler, IEndDragHandler, IDropHandler
{
    public PointerOwnersTrial owner;
    public GameObject left,right;
    public int target;
    [NonSerialized] public float[] samples;
    public int count,checks;

    void Awake(){samples=new float[1024];}
    void Add(int n){samples[count++]=n;}
    int Region(GameObject go){return go==null?0:go==left?1:go==right?2:3;}

    void Record(int code,PointerEventData e)
    {
        var t=owner;
        var p=(ExtendedPointerEventData)e;
        if(e.pointerId!=((p.device.deviceId<<24)+p.touchId))throw new InvalidOperationException("Pointer identity");
        t.checks++;
        t.Add(code);
        t.Add(target);
        t.Add(p.touchId);
        t.Add((int)p.pointerType);
        t.Add((int)e.button);
        t.Add(e.dragging?1:0);
        t.Add(e.eligibleForClick?1:0);
        t.Add(e.clickCount);
        t.Add(t.Region(e.pointerEnter));
        t.Add(t.Region(e.pointerPress));
        t.Add(t.Region(e.rawPointerPress));
        t.Add(t.Region(e.pointerDrag));
        t.Add(t.Region(e.pointerClick));
        t.Add(t.Region(e.pointerCurrentRaycast.gameObject));
        t.Add(t.Region(e.pointerPressRaycast.gameObject));
        t.Add(t.Region(e.lastPress));
        t.Add(p.uiToolkitPointerId);
    }
    public void OnPointerEnter(PointerEventData e)=>Record(1,e);
    public void OnPointerDown(PointerEventData e)=>Record(2,e);
    public void OnInitializePotentialDrag(PointerEventData e)=>Record(3,e);
    public void OnBeginDrag(PointerEventData e)=>Record(4,e);
    public void OnDrag(PointerEventData e)=>Record(5,e);
    public void OnPointerUp(PointerEventData e)=>Record(6,e);
    public void OnPointerClick(PointerEventData e)=>Record(7,e);
    public void OnDrop(PointerEventData e)=>Record(8,e);
    public void OnEndDrag(PointerEventData e)=>Record(9,e);
    public void OnPointerExit(PointerEventData e)=>Record(10,e);

#if UNITY_EDITOR
    public static PointerOwnersTrial SetUp(GameObject root)
    {
        var cam=new GameObject("Viewer",typeof(Camera)).GetComponent<Camera>();
        cam.transform.SetParent(root.transform,false);
        cam.transform.position=new Vector3(0,0,-10);
        cam.tag="MainCamera";
        cam.orthographic=true;
        cam.orthographicSize=3.6f;
        cam.aspect=16f/9f;
        var canvas=new GameObject("Board",typeof(RectTransform),typeof(Canvas),typeof(GraphicRaycaster)).GetComponent<Canvas>();
        canvas.transform.SetParent(root.transform,false);
        canvas.renderMode=RenderMode.WorldSpace;
        canvas.worldCamera=cam;
        ((RectTransform)canvas.transform).sizeDelta=new Vector2(1280,720);
        canvas.transform.localScale=Vector3.one*.01f;
        var events=new GameObject("Events",typeof(EventSystem),typeof(InputSystemUIInputModule));
        events.transform.SetParent(root.transform,false);
        var items=new PointerOwnersTrial[2];
        for(int i=0;i<2;i++)
        {
            var go=new GameObject(i==0?"Client":"Receiver",typeof(RectTransform),typeof(Image));
            var rect=(RectTransform)go.transform;
            rect.SetParent(canvas.transform,false);
            rect.sizeDelta=new Vector2(300,180);
            rect.anchoredPosition=new Vector2(i==0?-220:220,0);
            var client=go.AddComponent<PointerOwnersTrial>();
            client.target=i+1;
            items[i]=client;
        }
        foreach(var item in items){
            item.owner=items[0];item.left=items[0].gameObject;item.right=items[1].gameObject;
        }
        Canvas.ForceUpdateCanvases();
        return items[0];
    }
#endif
}
