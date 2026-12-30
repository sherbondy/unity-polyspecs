using System;
using UnityEngine;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.ExceptionServices;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class LogbookTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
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

    void Info(StackFrame frame,string expected)
    {
        Note(frame!=null);
        if(frame==null)return;
        var m=frame.GetMethod();
        Note(m!=null);
        if(m!=null) {
            Note(m.Name==expected);
            Note(m.DeclaringType==typeof(LogbookTrial));
            Note(m.IsStatic);
            Note(m.MetadataToken==typeof(LogbookTrial).GetMethod(expected,BindingFlags.Static|BindingFlags.NonPublic|BindingFlags.Instance)?.MetadataToken);
        }
        Note(frame.GetILOffset()>=0); Note(frame.GetFileName()==null);
        Note(frame.GetFileLineNumber()); Note(frame.GetFileColumnNumber());
    }
    [MethodImpl(MethodImplOptions.NoInlining)]
    void Read(int n)
    {
        var trace=new StackTrace(true);
        var f=trace.GetFrames();
        Info(f[0],"Read");Info(f[1],"Relay");Info(f[2],"Start");
        Check(trace.FrameCount==f.Length,"count");
        Note(trace.GetFrame(-1)==null); Note(trace.GetFrame(f.Length)==null);
        Note(f[0]==trace.GetFrame(0));
        Note(trace.ToString().Contains("LogbookTrial.Read"));
        Note(Environment.StackTrace.Contains("LogbookTrial.Read"));
        Note(f[0].ToString().Contains("Read"));
        Note(f[0].GetMethod().GetParameters().Length);
        Note(f[0].GetMethod().GetParameters()[0].ParameterType==typeof(int));
        End();
        Info(new StackTrace(1,true).GetFrame(0),"Relay");
        Info(new StackTrace(2).GetFrame(0),"Start");
        Info(new StackFrame(),"Read"); Info(new StackFrame(true),"Read");
        Info(new StackFrame(1),"Relay"); Info(new StackFrame(2,true),"Start");
        var past=new StackTrace(1024);
        Note(past.FrameCount); Note(past.GetFrames()==null? -1:past.GetFrames().Length);
        Note(new StackFrame(1024).GetMethod()==null);
        End();
        var copy=new StackTrace(f[1]);
        Note(copy.FrameCount);Note(copy.GetFrame(0)==f[1]);Info(copy.GetFrame(0),"Relay");
        var one=new StackFrame("Cards.cs",7);
        var two=new StackFrame("Deal.cs",20,3);
        Note(one.GetFileName()=="Cards.cs");Note(one.GetFileLineNumber());Note(one.GetFileColumnNumber());
        Note(two.GetFileName()=="Deal.cs");Note(two.GetFileLineNumber());Note(two.GetFileColumnNumber());
        Note(one.GetMethod()?.Name=="Read");Note(two.GetMethod()?.Name=="Read");
        Check(two.GetFileLineNumber()==20,"provided line");
        End();
    }
    [MethodImpl(MethodImplOptions.NoInlining)]
    static int Relay(LogbookTrial trial) { trial.Read(4);return 5; }
    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Fail() => throw new InvalidOperationException("closed");
    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Chain() {try{ Fail(); } catch(InvalidOperationException) {throw;} }
    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Wrapped() {try{ Fail(); } catch(Exception e) {throw new Exception("outer",e);} }
    void Inspect(Exception e,string method)
    {
        var trace=new StackTrace(e,true);
        Note(trace.FrameCount);
        Note(e.StackTrace!=null); Note(e.StackTrace?.Contains(method)==true);
        Note(e.TargetSite?.Name==method); Note(e.TargetSite?.DeclaringType==typeof(LogbookTrial));
        Note(e.ToString().Contains(method));
        Info(trace.GetFrame(0),method);
        Check(trace.FrameCount>0,"thrown");
    }
    [MethodImpl(MethodImplOptions.NoInlining)]
    int Depth(int n)
    {
        if(n>0)return Depth(n-1)+1;
        var frames=new StackTrace().GetFrames();int count=0;
        foreach(var frame in frames) if(frame.GetMethod()?.Name=="Depth")count++;
        return count;
    }
    void Try(Action body)
    {
        try{body(); Note(0);}catch(ArgumentNullException){Note(1);}catch(ArgumentOutOfRangeException){Note(2);}
        catch(ArgumentException){Note(3);}catch(NullReferenceException){Note(4);}catch(Exception){Note(5);}
    }
    void Start()
    {
        Check(Relay(this)==5,"relay");
        var fresh=new Exception("fresh");
        Note(fresh.StackTrace==null); Note(fresh.TargetSite==null);
        Note(new StackTrace(fresh).FrameCount);
        try{ Fail(); }catch(Exception e){
            Inspect(e,"Fail");
            var trace=new StackTrace(e,1);
            Note(trace.FrameCount);Info(trace.GetFrame(0),"Start");
            var extra=new StackTrace(e,3,true);Note(extra.FrameCount);
        }
        End();
        try{Wrapped();}catch(Exception e){
            Inspect(e,"Wrapped");Inspect(e.InnerException,"Fail");
            Note(new StackTrace(e.InnerException).GetFrame(1).GetMethod().Name=="Wrapped");
        }
        End();
        try{Chain();}catch(Exception e){
            Inspect(e,"Fail");
            var stack=new StackTrace(e);
            Note(stack.GetFrame(1).GetMethod().Name=="Chain");
            Note(stack.GetFrame(2).GetMethod().Name=="Start");
        }
        End();
        ExceptionDispatchInfo edi=null;
        try{Fail();}catch(Exception ex){edi=ExceptionDispatchInfo.Capture(ex);}
        try{edi.Throw();}catch(Exception ex){
            Note(edi.SourceException==ex);
            Note(ex.StackTrace.Contains("Fail"));
            Note(ex.StackTrace.Contains("Start"));
            Note(ex.TargetSite?.Name=="Fail");
            Note(new StackTrace(ex).GetFrame(0)?.GetMethod().Name=="Fail");
        }
        End();
        Note(Depth(0));Note(Depth(4));Note(Depth(19));
        End();
        Try(()=>new StackTrace(-1));Try(()=>new StackTrace((Exception)null));
        Try(()=>new StackFrame(-1));Try(()=>new StackTrace((StackFrame)null));
        Try(()=>new StackTrace(fresh,-1)); Try(()=>new StackFrame(null,4));
        End(); complete=true;
    }
}
