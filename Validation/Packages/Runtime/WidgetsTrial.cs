using System;
using System.Threading;
using Cysharp.Threading.Tasks;
using UnityEngine;
using UnityEngine.UI;

// uGUI creates the hierarchy. Eight UniTask subscriptions observe edits,
// including repeated subscriptions, cancellation and non-notifying writes.
public sealed class WidgetsTrial : PackageTrial
{
    public RectTransform panel;
    public Sprite sprite;
    T Place<T>(GameObject go,int index) where T:Component{
        var rect=(RectTransform)go.transform;
        rect.SetParent(panel,false);
        rect.anchoredPosition=new Vector2(index<5?-112:112,120-60*(index%5));
        return go.GetComponent<T>();
    }
    async void Start(){
        try{
            var art=new DefaultControls.Resources{
                standard=sprite,background=sprite,inputField=sprite,knob=sprite,
                checkmark=sprite,dropdown=sprite,mask=sprite
            };
            var bg=Place<Image>(DefaultControls.CreatePanel(art),0);
            bg.rectTransform.anchoredPosition=Vector2.zero;
            var title=Place<Text>(DefaultControls.CreateText(art),0);
            var edit=Place<InputField>(DefaultControls.CreateInputField(art),1);
            var slider=Place<Slider>(DefaultControls.CreateSlider(art),2);
            var check=Place<Toggle>(DefaultControls.CreateToggle(art),3);
            var button=Place<Button>(DefaultControls.CreateButton(art),4);
            var menu=Place<Dropdown>(DefaultControls.CreateDropdown(art),5);
            var scroll=Place<ScrollRect>(DefaultControls.CreateScrollView(art),6);
            var bar=Place<Scrollbar>(DefaultControls.CreateScrollbar(art),7);
            var icon=Place<Image>(DefaultControls.CreateImage(art),8);
            var raw=Place<RawImage>(DefaultControls.CreateRawImage(art),9);
            scroll.GetComponent<RectTransform>().sizeDelta=new Vector2(160,42);
            icon.rectTransform.sizeDelta=raw.rectTransform.sizeDelta=new Vector2(32,32);
            Check(menu.options.Count==3&&edit.textComponent&&edit.placeholder,"labels");
            Check(scroll.content&&scroll.viewport&&scroll.verticalScrollbar,"scroll hierarchy");
            Check(button.GetComponentInChildren<Text>().font!=null&&title.font!=null,"default fonts");
            Check(bar.handleRect&&slider.handleRect&&slider.fillRect,"thumbs");
            var parent=button.GetComponentInParent<Canvas>();
            Check(parent!=null&&parent.renderMode==RenderMode.WorldSpace,"canvas");
            slider.maxValue=32;slider.wholeNumbers=true;
            title.text="Round";
            edit.characterLimit=8;
            using(var lifetime=new CancellationTokenSource()){
                var token=lifetime.Token;
                for(int i=0;i<8;i++){
                    await UniTask.NextFrame();
                    var press=button.OnClickAsync(token);
                    var change=edit.OnValueChangedAsync(token);
                    var done=edit.OnEndEditAsync(token);
                    var drag=slider.OnValueChangedAsync(token);
                    var flip=check.OnValueChangedAsync(token);
                    var select=menu.OnValueChangedAsync(token);
                    var slide=bar.OnValueChangedAsync(token);
                    var motion=scroll.OnValueChangedAsync(token);
                    edit.SetTextWithoutNotify("Reset");
                    slider.SetValueWithoutNotify(0);
                    Check(change.Status==UniTaskStatus.Pending&&drag.Status==UniTaskStatus.Pending,"silent writes");
                    button.onClick.Invoke();
                    edit.text="Planet"+i;
                    edit.onEndEdit.Invoke(edit.text);
                    slider.value=2.2f+3*i;
                    check.isOn=!check.isOn;
                    menu.value=(i+1)%3;
                    bar.value=(i+1)/8f;
                    scroll.content.sizeDelta=new Vector2(40,80+i*4);
                    scroll.verticalNormalizedPosition=(7-i)/8f;
                    scroll.onValueChanged.Invoke(scroll.normalizedPosition);
                    await press;
                    string changed=await change,ended=await done;
                    float value=await drag;
                    bool state=await flip;
                    int selected=await select;
                    float fraction=await slide;
                    Vector2 offset=await motion;
                    Check(changed==ended&&changed==edit.textComponent.text,"text");
                    Check(value==2+3*i&&state==check.isOn,"settings");
                    Check(selected==menu.value&&fraction==bar.value,"selection");
                    Check(Mathf.Abs(offset.y-(7-i)/8f)<.001f,"view");
                    Canvas.ForceUpdateCanvases();
                    Record(changed.Length);Record(ended[6]);Record(value);Record(state?1:0);
                    Record(selected);Record(fraction);Record(offset.x);Record(offset.y);
                    Record(menu.captionText.text.Length);Record(menu.captionText.text[menu.captionText.text.Length-1]);
                    Record(slider.handleRect.anchorMin.x);Record(slider.fillRect.anchorMax.x);
                    Record(bar.handleRect.anchorMin.x);Record(bar.handleRect.anchorMax.x);
                    Record(title.fontSize);Record(title.lineSpacing);Record(edit.placeholder.enabled?1:0);
                }
                var cancel=button.OnClickAsync(token);
                lifetime.Cancel();
                bool stopped=await cancel.SuppressCancellationThrow();
                Record(stopped?1:0);
                Check(stopped,"cancelled");
            }
            Finish();
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
    }
}
