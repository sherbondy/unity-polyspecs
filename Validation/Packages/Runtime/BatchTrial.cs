using System;
using System.Threading;
using System.Threading.Tasks;
using Cysharp.Threading.Tasks;

public sealed class BatchTrial : PackageTrial
{
    int ended;
    sealed class Receipt:IAsyncResult
    {
        public object AsyncState{get;set;}
        public WaitHandle AsyncWaitHandle=>throw new NotSupportedException();
        public bool CompletedSynchronously{get;set;}
        public bool IsCompleted{get;set;}
        public int amount;
    }
    IAsyncResult Begin(int items,int rate,int fee,AsyncCallback done,object state)
    {
        var result=new Receipt{amount=items*rate+fee,AsyncState=state};
        Settle(result,done).Forget();
        return result;
    }
    async UniTask Settle(Receipt result,AsyncCallback notify)
    {
        await UniTask.NextFrame();
        result.IsCompleted=true;
        notify?.Invoke(result);
    }
    int End(IAsyncResult pending)
    {
        if(!pending.IsCompleted)throw new InvalidOperationException("too early");
        ++ended;
        return ((Receipt)pending).amount;
    }
    IAsyncResult Immediate(AsyncCallback done,object state)
    {
        var receipt=new Receipt{amount=41,AsyncState=state,CompletedSynchronously=true,IsCompleted=true};
        done(receipt);
        return receipt;
    }
    void Measure(int value,int expected,string label)
    {
        Record(value);Check(value==expected,label);
    }
    async void Start()
    {
        try{
            var context=TaskScheduler.FromCurrentSynchronizationContext();
            var f=new TaskFactory<int>(CancellationToken.None,TaskCreationOptions.None,
                TaskContinuationOptions.ExecuteSynchronously,context);
            Check(f.Scheduler==context&&Task.Factory==Task.Factory&&Task<int>.Factory==Task<int>.Factory,"factory identity");
            var a=new TaskCompletionSource<int>("first");
            var b=new TaskCompletionSource<int>("second");
            var items=new[]{a.Task,b.Task,a.Task};
            var one=f.ContinueWhenAny(items,x=>x.Result+1);
            var both=f.ContinueWhenAll(items,x=>x[0].Result+x[1].Result+x[2].Result);
            items[0]=Task.FromResult(900);
            b.SetResult(20);
            Check(!both.IsCompleted,"all waits");
            Measure(await one,21,"first result");
            a.SetResult(6);
            Measure(await both,32,"snapshot with duplicate");
            var c=new TaskCompletionSource<int>();
            c.SetException(new ArgumentException("missing"));
            var d=new TaskCompletionSource<int>();
            d.SetCanceled();
            int observed=0;
            var antecedents=new Task[]{a.Task,c.Task,d.Task};
            await Task.Factory.ContinueWhenAll(antecedents,t=>{
                foreach(var x in t)
                    observed+=x.IsFaulted&&x.Exception!=null?100:x.IsCanceled?10:1;
            },CancellationToken.None,TaskContinuationOptions.ExecuteSynchronously,context);
            Measure(observed,111,"all statuses");
            var picked=await f.ContinueWhenAny(new Task[]{d.Task,a.Task},t=>t.IsCanceled?1:0);
            Measure(picked,1,"completed winner order");
            int errors=0;
            try{f.ContinueWhenAll(Array.Empty<Task>(),n=>1).GetAwaiter().GetResult();}
            catch(ArgumentException){++errors;}
            try{f.ContinueWhenAny(antecedents,n=>1,TaskContinuationOptions.OnlyOnRanToCompletion).GetAwaiter().GetResult();}
            catch(ArgumentOutOfRangeException){++errors;}
            Measure(errors,2,"invalid options");
            var idle=new TaskCompletionSource<int>();
            using(var stop=new CancellationTokenSource()){
                var skipped=f.ContinueWhenAny(new[]{idle.Task},t=>99,stop.Token);
                var late=Task.Factory.ContinueWhenAll(new[]{idle.Task},t=>99,stop.Token,
                    TaskContinuationOptions.LazyCancellation,context);
                stop.Cancel();
                Check(skipped.IsCanceled&&!late.IsCompleted,"cancel scheduling");
                idle.SetResult(12);
                try{await late;}catch(OperationCanceledException){++errors;}
                Check(late.IsCanceled,"lazy cancellation");
            }
            Measure(errors,3,"canceled result");
            var operation=Task.Factory.FromAsync<int,int,int,int>(Begin,End,6,7,5,"receipt");
            Check((string)operation.AsyncState=="receipt"&&!operation.IsCompleted,"begin state");
            Measure(await operation,47,"begin and end");
            Measure(await Task<int>.Factory.FromAsync(Immediate,End,"same frame"),41,"synchronous callback");
            var poll=new TaskCompletionSource<int>();
            var existing=Task.Factory.FromAsync(poll.Task,q=>((Task<int>)q).Result);
            Check(!existing.IsCompleted,"existing pending");
            poll.SetResult(28);
            Measure(await existing,28,"existing result");
            IAsyncResult completed=b.Task;
            Check(completed.IsCompleted&&!completed.CompletedSynchronously&&(string)completed.AsyncState=="second","task as async result");
            Measure(await Task.Factory.FromAsync(completed,q=>((Task<int>)q).Result),20,"task callback");
            try{await Task.Factory.FromAsync<int>(Immediate,q=>throw new FormatException("end"),null);}
            catch(FormatException e){if(e.Message=="end")++errors;}
            Measure(errors,4,"throwing end method");
            Measure(ended,2,"end exactly once");
            var worker=await Task.Factory.StartNew(()=>TaskScheduler.Current==context?7:0,
                CancellationToken.None,TaskCreationOptions.None,context);
            Measure(worker,7,"current scheduler");
            var gate=new TaskCompletionSource<int>();
            Task parent=Task.Factory.StartNew(()=>{
                gate.Task.ContinueWith(t=>observed=t.Result,CancellationToken.None,
                    TaskContinuationOptions.AttachedToParent|TaskContinuationOptions.ExecuteSynchronously,context);
            },CancellationToken.None,TaskCreationOptions.None,context);
            for(int i=0;i<30&&parent.Status!=TaskStatus.WaitingForChildrenToComplete&&!parent.IsCompleted;++i)
                await UniTask.NextFrame();
            Check(parent.Status==TaskStatus.WaitingForChildrenToComplete,"attached child");
            gate.TrySetResult(31);
            await parent;
            Measure(observed,31,"parent exit");
            Finish();
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
    }
}
