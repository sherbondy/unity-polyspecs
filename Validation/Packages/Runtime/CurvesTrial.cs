using System;
using System.Threading.Tasks;
using DG.Tweening;
using UnityEngine;
using UnityEngine.UI;

// Use public UI extensions and six asynchronous waits from a managed
// plug-in. Manual time lets the same sequence make the same moves in both
// players, independently of their rendering rates.
public sealed class CurvesTrial : PackageTrial
{
    public CanvasGroup panel;
    public Image tile;
    public LayoutElement layout;
    public Slider slider;
    int starts,updates,loops,finished,rewinds,kills;
    Sequence sequence;

    void Sample()
    {
        RectTransform item=tile.rectTransform;
        Record(item.anchoredPosition.x);Record(item.anchoredPosition.y);
        Record(item.sizeDelta.x);Record(item.sizeDelta.y);
        Record(item.pivot.x);Record(item.pivot.y);
        Record(item.anchorMin.x);Record(item.anchorMin.y);
        Record(item.anchorMax.x);Record(item.anchorMax.y);
        Record(panel.alpha);
        Record(layout.minWidth);Record(layout.minHeight);
        Record(layout.preferredWidth);Record(layout.preferredHeight);
        Record(layout.flexibleWidth);Record(layout.flexibleHeight);
        Record(slider.value);
        Color ink=tile.color;
        Record(ink.r);Record(ink.g);Record(ink.b);Record(ink.a);
        Record(tile.fillAmount);
        Record(sequence.Elapsed(true));
    }

    async void Start()
    {
        try{
            DOTween.Init(false,true,LogBehaviour.ErrorsOnly);
            const float duration=.6f;
            var rect=tile.rectTransform;
            sequence=DOTween.Sequence().SetAutoKill(false).SetUpdate(UpdateType.Manual).SetLoops(2,LoopType.Yoyo);
            sequence.Append(rect.DOAnchorPos(new Vector2(61,-33),duration).SetEase(Ease.InOutCubic));
            sequence.Join(rect.DOSizeDelta(new Vector2(145,70),duration).SetEase(Ease.OutQuad));
            sequence.Join(rect.DOPivot(new Vector2(.15f,.75f),duration).SetEase(Ease.Linear));
            sequence.Join(rect.DOAnchorMin(new Vector2(.35f,.25f),duration).SetEase(Ease.Linear));
            sequence.Join(rect.DOAnchorMax(new Vector2(.73f,.64f),duration).SetEase(Ease.Linear));
            sequence.Join(panel.DOFade(.35f,duration).SetEase(Ease.Linear));
            sequence.Join(layout.DOMinSize(new Vector2(71,44),duration).SetEase(Ease.InQuad));
            sequence.Join(layout.DOPreferredSize(new Vector2(160,100),duration).SetEase(Ease.InOutSine));
            sequence.Join(layout.DOFlexibleSize(new Vector2(2,3),duration).SetEase(Ease.Linear));
            sequence.Join(slider.DOValue(.93f,duration).SetEase(Ease.OutExpo));
            sequence.Join(tile.DOColor(new Color(.1f,.7f,.4f,.5f),duration).SetEase(Ease.Linear));
            sequence.Join(tile.DOFillAmount(.9f,duration).SetEase(Ease.Linear));
            sequence.OnStart(()=>++starts).OnUpdate(()=>++updates).OnStepComplete(()=>++loops)
                .OnComplete(()=>++finished).OnRewind(()=>++rewinds).OnKill(()=>++kills);
            var start=sequence.AsyncWaitForStart();
            var mark=sequence.AsyncWaitForPosition(.2f);
            var lap=sequence.AsyncWaitForElapsedLoops(1);
            var done=sequence.AsyncWaitForCompletion();
            var killed=sequence.AsyncWaitForKill();
            Check(!done.IsCompleted&&!killed.IsCompleted,"premature wait");
            for(int i=0;i<62;i++){
                DOTween.ManualUpdate(.02f,.02f);
                Sample();
                if(i==29){
                    Check(Mathf.Abs(slider.value-.93f)<.001f,"range");
                    Check(Vector2.Distance(rect.anchoredPosition,new Vector2(61,-33))<.002f,"position");
                    Check(Mathf.Abs(layout.preferredWidth-160)<.001f,"layout");
                    Check(Mathf.Abs(tile.color.a-.5f)<.001f,"alpha");
                }
                await Task.Yield();
            }
            await Task.WhenAll(start,mark,lap,done);
            Check(finished==1&&starts==1&&loops==2&&updates>=60,"sequence events");
            Check(!killed.IsCompleted&&sequence.IsComplete(),"retention");
            Check(Vector2.Distance(rect.anchoredPosition,new Vector2(-50,12))<.002f,"reverse leg");
            sequence.Goto(.23f,false);
            Sample();
            var rewind=sequence.AsyncWaitForRewind();
            Check(!rewind.IsCompleted,"early rewind");
            sequence.Rewind();
            await rewind;
            Check(rewinds==1,"rewind");
            sequence.Kill();
            await killed;
            Check(kills==1&&!sequence.IsActive(),"kill");
            Record(starts);Record(updates);Record(loops);Record(finished);Record(rewinds);Record(kills);
            Finish();
        }catch(Exception error){
            failure=error.GetType().Name+" "+error.Message;
            complete=true;
        }
    }
}
