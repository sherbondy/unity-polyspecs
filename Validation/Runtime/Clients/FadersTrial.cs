using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;

// Exercise both dispatched input and the programmatic path used by
// tutorials and accessibility controls. The cursor is on a world Canvas.
public sealed class FadersTrial : HallTrial
{
    public Canvas board;
    public Camera lens;
    public EventSystem events;
    public Slider mix;
    public Scrollbar loop;
    public Button confirm;
    PointerEventData pointer;
    int wait,changes,scrolls,commits;
    bool listening;

#if UNITY_EDITOR
    static RectTransform Area(string name,Transform parent,int y,int width,int height,Color color){
        var item=new GameObject(name,typeof(RectTransform),typeof(CanvasRenderer),typeof(Image));
        var r=(RectTransform)item.transform;
        r.SetParent(parent,false);
        r.sizeDelta=new Vector2(width,height);
        r.anchoredPosition=new Vector2(0,y);
        item.GetComponent<Image>().color=color;
        return r;
    }
    public override void Prepare(string assets,Camera camera){
        lens=camera;
        var output=new RenderTexture(256,128,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        UnityEditor.AssetDatabase.CreateAsset(output,assets+"/Desk.renderTexture");
        camera.targetTexture=output;
        events=new GameObject("Events",typeof(EventSystem)).GetComponent<EventSystem>();
        board=new GameObject("Mix",typeof(RectTransform),typeof(Canvas),typeof(GraphicRaycaster)).GetComponent<Canvas>();
        board.renderMode=RenderMode.WorldSpace;
        board.worldCamera=lens;
        board.transform.localScale=Vector3.one/16;
        ((RectTransform)board.transform).sizeDelta=new Vector2(256,128);
        var rail=Area("Level",board.transform,38,160,24,Color.gray);
        var thumb=Area("Thumb",rail,0,20,0,Color.cyan);
        mix=rail.gameObject.AddComponent<Slider>();
        mix.transition=Selectable.Transition.None;
        mix.handleRect=thumb;
        mix.targetGraphic=thumb.GetComponent<Image>();
        mix.value=.5f;
        rail=Area("Loop",board.transform,0,160,24,Color.gray);
        thumb=Area("Window",rail,0,0,0,Color.green);
        loop=rail.gameObject.AddComponent<Scrollbar>();
        loop.transition=Selectable.Transition.None;
        loop.handleRect=thumb;
        loop.targetGraphic=thumb.GetComponent<Image>();
        loop.size=.25f;
        loop.value=.5f;
        var pad=Area("Apply",board.transform,-38,90,24,Color.yellow);
        confirm=pad.gameObject.AddComponent<Button>();
        confirm.transition=Selectable.Transition.None;
        confirm.targetGraphic=pad.GetComponent<Image>();
    }
#endif
    void Level(float _) {changes++;}
    void Position(float _) {scrolls++;}
    void Commit(){commits++;}
    void Aim(Selectable c,float x){
        var center=c.transform.TransformPoint(new Vector3(x,0,0));
        var hit=lens.WorldToScreenPoint(center);
        pointer=new PointerEventData(events){position=new Vector2(hit.x,hit.y),pointerId=4};
        var results=new List<RaycastResult>();
        events.RaycastAll(pointer,results);
        Add(results.Count);
        Check(results.Count>0);
        var chosen=results[0];
        pointer.pointerCurrentRaycast=chosen;
        pointer.pointerPressRaycast=chosen;
        pointer.pressPosition=pointer.position;
        Add(pointer.position);
        Add(chosen.gameObject==c.gameObject);Add(chosen.isValid);
        Add(pointer.pressEventCamera==lens);Add(pointer.enterEventCamera==lens);
        Check(pointer.pressEventCamera==lens&&chosen.isValid);
        Check(chosen.gameObject.GetComponentInParent<Selectable>()==c);
    }
    void Observe(){
        Add(mix.minValue);Add(mix.maxValue);Add(mix.wholeNumbers);
        Add(mix.value);Add(mix.normalizedValue);Add(changes);
        Add(loop.value);Add(loop.size);Add(loop.handleRect.rect.width);Add(scrolls);
        Add(commits);Add(confirm.interactable);
        Add(events.currentSelectedGameObject==mix.gameObject);
        Add(events.currentSelectedGameObject==loop.gameObject);
        Add(events.currentSelectedGameObject==confirm.gameObject);
        Add(mix.handleRect.anchoredPosition);Add(mix.handleRect.anchorMin);
        Add(loop.handleRect.anchorMin);Add(loop.handleRect.anchorMax);
        Check(!mix.IsDestroyed()&&mix.IsActive());
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(++wait<4)return;
            wait=0;
            if(!listening){
                listening=true;
                mix.onValueChanged.AddListener(Level);
                loop.onValueChanged.AddListener(Position);
                confirm.onClick.AddListener(Commit);
            }
            Canvas.ForceUpdateCanvases();
            switch(phase){
                case 0:
                    board.renderMode=RenderMode.WorldSpace;
                    board.worldCamera=lens;
                    mix.minValue=-4;mix.maxValue=4;mix.wholeNumbers=true;
                    mix.SetValueWithoutNotify(0);
                    Check(mix.value==0&&loop.value==.5f);
                    changes=0;
                    break;
                case 1:
                    Aim(mix,8);
                    mix.OnPointerDown(pointer);mix.OnInitializePotentialDrag(pointer);
                    Check(!pointer.useDragThreshold&&mix.value==0);
                    pointer.dragging=true;
                    pointer.position+=new Vector2(40,0);
                    mix.OnDrag(pointer);
                    Check(mix.value==2&&changes==1);
                    mix.OnPointerUp(pointer);
                    break;
                case 2:
                    mix.direction=Slider.Direction.RightToLeft;
                    Aim(mix,79);mix.OnPointerDown(pointer);mix.OnPointerUp(pointer);
                    Check(mix.value==-4);
                    mix.OnMove(new AxisEventData(events){moveDir=MoveDirection.Left});
                    Check(mix.value==-3);
                    break;
                case 3:
                    Aim(loop,16);
                    loop.OnPointerDown(pointer);loop.OnInitializePotentialDrag(pointer);
                    loop.OnBeginDrag(pointer);
                    pointer.position+=new Vector2(30,0);
                    loop.OnDrag(pointer);
                    Check(!pointer.useDragThreshold&&Mathf.Approximately(loop.value,.75f));
                    loop.OnPointerUp(pointer);
                    break;
                case 4:
                    loop.numberOfSteps=5;
                    loop.SetValueWithoutNotify(.5f);
                    loop.OnMove(new AxisEventData(events){moveDir=MoveDirection.Left});
                    Check(loop.value==.25f);
                    var path=new Navigation{mode=Navigation.Mode.Explicit,selectOnLeft=mix,selectOnRight=confirm};
                    loop.navigation=path;
                    Check(loop.navigation.selectOnLeft==mix&&loop.navigation.selectOnRight==confirm);
                    loop.OnMove(new AxisEventData(events){moveDir=MoveDirection.Right});
                    Check(events.currentSelectedGameObject==confirm.gameObject&&loop.value==.25f);
                    break;
                case 5:
                    Aim(confirm,0);confirm.OnPointerDown(pointer);confirm.OnPointerUp(pointer);
                    confirm.OnPointerClick(pointer);
                    confirm.interactable=false;
                    confirm.OnPointerClick(pointer);
                    Check(commits==1);
                    break;
                default:
                    mix.onValueChanged.RemoveListener(Level);
                    loop.onValueChanged.RemoveListener(Position);
                    confirm.onClick.RemoveListener(Commit);
                    confirm.interactable=true;
                    mix.value=0;loop.value=.5f;
                    confirm.OnSubmit(new BaseEventData(events));
                    Check(commits==1);
                    Observe();Finish();return;
            }
            Observe();Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
