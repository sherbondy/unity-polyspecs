using System;
using UnityEngine;
using System.Diagnostics;
using System.Reflection;
using System.Threading;
using System.Runtime.CompilerServices;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class NocturneTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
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

    public class Cell<T>
    {
        public MethodBase method;
        [MethodImpl(MethodImplOptions.NoInlining)]
        public Cell(){method=new StackFrame().GetMethod();}
        [MethodImpl(MethodImplOptions.NoInlining)]
        public MethodBase[] Get<K>(K value)
        {
            return new[]{MethodBase.GetCurrentMethod(),new StackTrace().GetFrame(0).GetMethod()};
        }
    }
    void Inspect(MethodBase method)
    {
        Note(method!=null);if(method==null)return;
        Note(method.DeclaringType==typeof(Cell<>));
        Note(method.DeclaringType==typeof(Cell<int>));
        Note(method.IsConstructor);
        Note((int)method.MemberType);
        Note(method.Module==typeof(Cell<>).Module);
        Note(method.IsGenericMethod); Note(method.IsGenericMethodDefinition);
        Note(method.ContainsGenericParameters);
        Note(method.IsPublic);Note(method.IsStatic);
        Note(method is MethodInfo);Note(method is ConstructorInfo);
        Note(method.GetParameters().Length);
        if(method.IsGenericMethod){
            Note(method.GetGenericArguments()[0].IsGenericParameter);
            Note(method.GetGenericArguments()[0]==typeof(string));
            Note(method.GetParameters()[0].ParameterType==typeof(string));
            Note(method.GetParameters()[0].ParameterType.IsGenericParameter);
        }
    }
    void Attempt(Action body)
    {
        try{body();Note(0);}catch(ArgumentNullException){Note(1);}catch(ArgumentException){Note(2);}
        catch(NotImplementedException){Note(3);}catch(NotSupportedException){Note(4);}catch(Exception){Note(5);}
    }
    [MethodImpl(MethodImplOptions.NoInlining)]
    static void ThrowIt(Exception error) { throw error; }
    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Rewrite(Exception error)
    {
        try{ThrowIt(error);}catch(Exception ex){throw ex;}
    }
    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Divide(int n){_ = 15/n;}
    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Mistake(){Divide(0);}
    void Start()
    {
#pragma warning disable 0618
        var here=new StackTrace(Thread.CurrentThread,true);
        Note(here.GetFrame(0).GetMethod().Name=="Start");
        Attempt(()=>new StackTrace((Thread)null,true));
#pragma warning restore 0618
        Check(here.FrameCount>0,"active");
        End();
        var now=new StackFrame(true); var none=new StackFrame();
        Note(now.GetFileName()?.EndsWith("NocturneTrial.cs")==true);Note(now.GetFileLineNumber()>0);
        Note(now.GetFileColumnNumber()>0);Note(now.GetILOffset()>=0);
        Note(none.GetFileName()==null);Note(none.GetFileLineNumber());Note(none.GetFileColumnNumber());
        var past=new StackFrame(1000);Note(past.GetILOffset());Note(past.GetMethod()==null);
        var detached=new StackTrace((StackFrame)null);
        Note(detached.FrameCount);Note(detached.GetFrame(0)==null);
        End();
        var frames=here.GetFrames(); var original=here.GetFrame(0);
        frames[0]=past;Note(here.GetFrame(0)==original);
        Note(here.GetFrames()==frames);
        Note(original.GetMethod()==MethodBase.GetCurrentMethod());
        Note(new StackTrace(0,false).GetFrame(0).GetMethod()==original.GetMethod());
        End();
        try{Mistake();}catch(DivideByZeroException ex){
            var trace=new StackTrace(ex,true);
            Note(trace.FrameCount);Note(ex.TargetSite.Name=="Divide");
            Note(trace.GetFrame(0).GetMethod().Name=="Divide");
            Note(trace.GetFrame(1).GetMethod().Name=="Mistake");
            Note(trace.GetFrame(0).GetFileName()?.EndsWith("NocturneTrial.cs")==true);
            Note(trace.GetFrame(0).GetFileLineNumber()>0);
        }
        End();
        var box=new Cell<int>();
        Inspect(box.method);
        Check(box.method.IsConstructor,"ctor");
        End();
        var pair=box.Get("block");
        Inspect(pair[0]);Inspect(pair[1]);Note(pair[0]==pair[1]);
        End();
        var error=new Exception("error");
        try{ThrowIt(error);}catch(Exception e){Note(e.TargetSite.Name=="ThrowIt");Note(new StackTrace(e).FrameCount);}
        try{Rewrite(error);}catch(Exception e){
            Note(e.TargetSite.Name=="Rewrite"); Note(e.StackTrace.Contains("ThrowIt"));
            Note(e.StackTrace.Contains("Rewrite")); Note(new StackTrace(e).FrameCount);
        }
        End(); complete=true;
    }
}
