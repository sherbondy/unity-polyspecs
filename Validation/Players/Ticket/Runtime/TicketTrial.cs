using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.Threading;
using UnityEngine.UI;
using Cysharp.Threading.Tasks.Triggers;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TicketTrial : MonoBehaviour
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

    void Start(){Trial().Forget();}
    async UniTask Trial(){
        var go=new GameObject("Gate",typeof(RectTransform));
        var button=go.AddComponent<Button>();
        var ready=new AsyncReactiveProperty<bool>(false);
        var token=new CancellationTokenSource();
        ready.BindTo(button,token.Token);
        Note(button.interactable);
        Check(!button.interactable,"disabled");
        ready.Value=true;Note(button.interactable);
        Check(button.interactable,"enabled");
        var presses=button.OnClickAsync(token.Token);
        Note(presses.Status==UniTaskStatus.Pending);End();
        await UniTask.NextFrame();
        button.onClick.Invoke();
        await presses;Note(true);End();
        using(var sub=button.GetAsyncClickEventHandler(token.Token)){
            for(int i=1;i<=5;i++){
                var press=sub.OnClickAsync();
                Note(press.Status==UniTaskStatus.Pending);
                ready.Value=false;
                Note(!button.interactable);
                await UniTask.Yield(PlayerLoopTiming.LastUpdate);
                ready.Value=true;
                button.onClick.Invoke();await press;
                Check(button.interactable,"clicked while active");
            }
        }
        End();
        var last=button.OnClickAsync(token.Token);
        token.Cancel();
        Note(await last.SuppressCancellationThrow());
        ready.Value=false;Note(button.interactable);End();
        var gone=go.OnDestroyAsync();
        Check(gone.Status==UniTaskStatus.Pending,"destroy operation");
        Destroy(go);
        await gone;Note(go==null);
        await UniTask.NextFrame();Note(button==null);
        ready.Dispose();token.Dispose();
        End(); complete=true;
    }
}
