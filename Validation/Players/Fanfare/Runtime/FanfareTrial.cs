using System;
using UnityEngine;
using TMPro;
using UnityEngine.UI;
using DamageNumbersPro;
using Cysharp.Threading.Tasks;
using System.Threading;
using DG.Tweening;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FanfareTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[5];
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

    public Font sourceFont;
    RectTransform area;
    DamageNumberGUI origin;
    DamageNumber badge;
    int returns,updates; CanvasGroup opacity;
    void Start() {
        var root=new GameObject("Battle",typeof(RectTransform));
        var canvas=root.AddComponent<Canvas>(); opacity=root.AddComponent<CanvasGroup>(); canvas.renderMode=RenderMode.WorldSpace;
        area=(RectTransform)root.transform;
        var face=TMP_FontAsset.CreateFontAsset(sourceFont,40,5,UnityEngine.TextCore.LowLevel.GlyphRenderMode.SDFAA,512,512);
        Check(face!=null,"missing font");
        var marker=new GameObject("Hit",typeof(RectTransform));marker.SetActive(false);
        marker.transform.SetParent(area,false);
        for(int i=0;i<2;++i){
            var cell=new GameObject(i==0?"TMPA":"TMPB",typeof(RectTransform));
            cell.transform.SetParent(marker.transform,false);
            var label=cell.AddComponent<TextMeshProUGUI>();
            label.font=face; label.fontSize=32;
            label.alignment=TextAlignmentOptions.Center;
            label.rectTransform.sizeDelta=new Vector2(220,64);
            label.text="";
        }
        origin=marker.AddComponent<DamageNumberGUI>();
        origin.permanent=true; origin.enablePooling=true; origin.enableLerp=false;
        origin.enableScaleFadeIn=false;origin.enableOffsetFadeIn=false;
        badge=origin.SpawnGUI(area,new Vector2(-60,30),125f);
        Note(badge.number);Note(badge.gameObject.activeSelf);Note(badge!=origin);Note(badge.transform.parent==area);End();
        Run().Forget();
    }
    async UniTask Run(){
        DOTween.Init(false,true,LogBehaviour.ErrorsOnly);
        await UniTask.NextFrame();
        await UniTask.NextFrame();
        var prev=badge;
        badge.OnDespawn+=()=>returns++;
        var seq=DOTween.Sequence().SetUpdate(UpdateType.Manual);
        seq.Append(DOTween.To(()=>badge.number,v=>{
            badge.number=v;badge.UpdateText();
        },325f,1f).SetEase(Ease.Linear));
        seq.Join(opacity.DOFade(.25f,1).SetEase(Ease.Linear));
        seq.AppendCallback(()=>updates+=2);
        seq.OnComplete(()=>updates++);
        var done=seq.AwaitForComplete();
        Note(done.Status==UniTaskStatus.Pending);
        for(int i=1;i<=4;i++){
            DOTween.ManualUpdate(.25f,.25f);
            await UniTask.NextFrame();
            var mesh=badge.GetTextMesh();mesh.ForceMeshUpdate();
            Note(badge.number); Note(mesh.text.Contains((125+50*i).ToString()));
            Note(mesh.textInfo.characterCount); Note(opacity.alpha);Note(updates);
            Check(badge.number==125+50*i,"count");
        }
        await done;
        Check(updates==3,"complete");
        Check(badge.GetTextMesh().text.Contains("325"),"score");
        End();
        badge.DestroyDNP();
        Note(returns);Note(badge.gameObject.activeSelf);
        badge=origin.SpawnGUI(area,new Vector2(-20,25),85f);
        Check(prev==badge,"recycled");
        await UniTask.NextFrame();
        await UniTask.NextFrame();
        var now=badge.GetTextMesh();now.ForceMeshUpdate();
        Note(prev==badge); Note(badge.number); Note(now.text.Length); Note(now.text.Contains("85")); End();
        var cancel=new CancellationTokenSource();
        var opacityTween=opacity.DOFade(1,1).SetEase(Ease.Linear).SetUpdate(UpdateType.Manual);
        var exit=opacityTween.ToUniTask(TweenCancelBehaviour.KillAndCancelAwait,cancel.Token);
        DOTween.ManualUpdate(.5f,.5f);Note(opacity.alpha);
        cancel.Cancel();
        bool stopped=await exit.SuppressCancellationThrow();
        DOTween.ManualUpdate(1,1);Note(opacity.alpha); Note(stopped);
        Check(stopped&&!opacityTween.IsActive(),"cancel");
        Check(opacity.alpha==.625f,"opacity");
        cancel.Dispose();End();
        badge.DestroyDNP(); Note(returns); Note(badge.gameObject.activeSelf);Note(origin.gameObject.activeSelf);
        Destroy(area.gameObject);await UniTask.NextFrame();Note(area==null);End(); complete=true;
    }
}
