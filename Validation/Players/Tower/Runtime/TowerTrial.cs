using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TowerTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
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

    string Format(StackTrace trace)
    {
        var t=typeof(UniTask).Assembly.GetType("Cysharp.Threading.Tasks.Internal.DiagnosticsExtensions",true);
        var method=t.GetMethod("CleanupAsyncStackTrace",BindingFlags.Public|BindingFlags.Static);
        Check(method!=null,"retained formatter");
        return (string)method.Invoke(null,new object[]{trace});
    }
    [MethodImpl(MethodImplOptions.NoInlining)]
    string Explain(Dictionary<string,int[]> values,int multiplier)
    {
        var method=MethodBase.GetCurrentMethod();
        Note(method.Name=="Explain");
        Note(method.GetParameters().Length);
        Note(method.IsStatic);
        Note(method==new StackFrame().GetMethod());
        Note(method.DeclaringType==typeof(TowerTrial));
        return Format(new StackTrace());
    }
    [MethodImpl(MethodImplOptions.NoInlining)]
    async UniTask<string> Locate(int n)
    {
        int count=await UniTask.FromResult(n);
        return count>0?Format(new StackTrace()):"";
    }
    IEnumerable<int> Set()
    {
        yield return 7;
        yield return 9;
    }
    void Start()
    {
        var report=Explain(new Dictionary<string,int[]>(),5);
        Note(!string.IsNullOrEmpty(report));
        Note(report.Contains("TowerTrial.Explain"));
        Note(report.Contains("TowerTrial.Start"));
        Note(report.Contains("Dictionary"));
        Note(report.Contains("int[]"));
        Note(report.Contains("multiplier"));
        End();
        var async=Locate(4).GetAwaiter().GetResult();
        Note(async.Contains("TowerTrial.Locate"));
        Note(async.Contains("TowerTrial.Start"));
        Note(async.Contains("MoveNext"));
        Note(async.Contains("async "));
        Check(async.Contains("TowerTrial.Locate"),"async name");
        End();
        var flags=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Static|BindingFlags.Instance|BindingFlags.DeclaredOnly;
        int callbacks=0;
        foreach(var method in GetType().GetMethods(flags)){
            if(method.Name=="Start"||method.Name=="Explain"||method.Name=="Locate"||method.Name=="Set")callbacks++;
        }
        Note(callbacks);
        Check(callbacks==4,"enumerated");
        foreach(var item in Set())Note(item);
        End();
        foreach(var name in new[]{"Locate","Set"}){
            var method=typeof(TowerTrial).GetMethod(name,flags);
            foreach(var attr in method.GetCustomAttributes<StateMachineAttribute>(false)){
                Note(attr.StateMachineType.IsNested);
                Note(attr.StateMachineType.DeclaringType==typeof(TowerTrial));
                Note(attr is AsyncStateMachineAttribute);Note(attr is IteratorStateMachineAttribute);
                Note(typeof(IAsyncStateMachine).IsAssignableFrom(attr.StateMachineType));
            }
        }
        End();
        Exception seen=null;
        try{
            try{throw new InvalidOperationException("old");}
            catch(InvalidOperationException err)when(err.TargetSite?.Name=="Start"){seen=err;throw;}
        }catch(Exception e){
            Note(e==seen); Note(new StackTrace(e).FrameCount);
            Note(e.TargetSite==MethodBase.GetCurrentMethod());
        }
        End();
        var file=new StackFrame(true); Note(file.GetFileName()?.EndsWith("TowerTrial.cs")==true);
        Note(file.GetFileLineNumber()>0); Note(file.GetILOffset()>=0); Note(file.GetMethod().Name=="Start");
        End(); complete=true;
    }
}
