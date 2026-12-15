using System;
using System.Threading;
using Cysharp.Threading.Tasks;
using UnityEngine;
using UnityEngine.Networking;

public sealed class AsyncTrial : PackageTrial
{
    int ticks;
    int cleaned;
    void Start() { PlayRound().Forget(); }
    void Update() { ++ticks; }

    async UniTask<int> Earn(int wait, int amount, CancellationToken token)
    {
        try
        {
            await UniTask.DelayFrame(wait, cancellationToken: token);
            Record(amount);
            return amount + 1;
        }
        finally { ++cleaned; }
    }

    async UniTask PlayRound()
    {
        int start = Time.frameCount;
        await UniTask.Yield(PlayerLoopTiming.LastPostLateUpdate);
        await UniTask.NextFrame();
        Check(Time.frameCount > start, "next frame");
        using (var owner = new CancellationTokenSource())
        {
            var first = Earn(3, 4, owner.Token);
            var second = Earn(1, 7, owner.Token);
            int[] prizes = await UniTask.WhenAll(new UniTask<int>[] { first, second });
            Check(prizes[0] == 5 && prizes[1] == 8, "WhenAll order");
            Record(prizes[0]); Record(prizes[1]);
            await UniTask.WaitUntil(() => ticks >= 7, cancellationToken: owner.Token);
            var canceled = Earn(60, 99, owner.Token).SuppressCancellationThrow();
            owner.Cancel();
            var result = await canceled;
            Check(result.IsCanceled, "cancellation");
            Record(result.IsCanceled ? 1 : 0);
        }
        Check(cleaned == 3, "finally");
        var once = new UniTaskCompletionSource<int>();
        var pending = once.Task;
        Check(once.TrySetResult(23) && !once.TrySetResult(87), "single completion");
        int value = await pending;
        Record(value);
        Check(value == 23, "precompleted task");
        await UniTask.Delay(TimeSpan.FromMilliseconds(35), ignoreTimeScale: true);
        Check(Time.frameCount > start + 3, "unscaled delay");
        var early = UniTask.DelayFrame(1);
        var late = UniTask.DelayFrame(4);
        int winner = await UniTask.WhenAny(early, late);
        Check(winner == 0, "WhenAny");
        Record(winner);
        try
        {
            await ReadScore();
            await MissingScore();
        }
        catch(Exception error)
        {
            Check(false,"request failure "+error.GetType().Name+" "+error.Message);
        }
        Finish();
    }

    async UniTask ReadScore()
    {
        using (var request = UnityWebRequest.Get("https://polyspecs.dev/icon.svg"))
        {
            request.SetRequestHeader("Accept","image/svg+xml");
            request.timeout = 10;
            var op = request.SendWebRequest();
            var response = await op;
            Check(ReferenceEquals(request,response) && op.isDone,"awaiter result");
            Check(response.result==UnityWebRequest.Result.Success && response.responseCode==200,"async status");
            Check(response.GetResponseHeader("content-type").Contains("image/svg+xml"),"async headers");
            Check(response.downloadHandler.text.Contains("<svg"),"async body");
            Record(response.responseCode);
            Record(op.isDone?1:0);
        }
    }

    async UniTask MissingScore()
    {
        using(var request=UnityWebRequest.Get("https://polyspecs.dev/validation/absent-resource.json"))
        {
            request.timeout=10;
            bool reported=false;
            try
            {
                var report=Cysharp.Threading.Tasks.Progress.Create<float>(value=>{
                    if(!(value>=0 && value<=1))failure="invalid progress";
                });
                await request.SendWebRequest().ToUniTask(progress:report,timing:PlayerLoopTiming.LastUpdate);
            }
            catch(UnityWebRequestException error)
            {
                Check(ReferenceEquals(error.UnityWebRequest,request),"request exception source");
                Check(error.Result==UnityWebRequest.Result.ProtocolError && error.ResponseCode==404,"request exception status");
                Check(error.ResponseHeaders!=null && error.ResponseHeaders.Count>0,"request exception headers");
                Check(!string.IsNullOrEmpty(error.Message),"request exception message");
                Record(error.ResponseCode);
                reported=true;
            }
            Check(reported,"protocol failure");
        }
    }
}
