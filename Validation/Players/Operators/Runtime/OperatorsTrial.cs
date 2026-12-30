using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.Runtime.CompilerServices;
using System.Reflection;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class OperatorsTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[4];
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

    public async UniTask<int> Collect(UniTask<int> gate){
        int total=5;
        int n=await gate;
        return total+n;
    }
    void Start() {
        var t=typeof(UniTask).Assembly.GetType("Cysharp.Threading.Tasks.CompilerServices.StateMachineUtility",true);
        var get=t.GetMethod("GetState", BindingFlags.Static|BindingFlags.Public);
        Check(get!=null,"real utility");
        Note(get.IsStatic);Note(get.ReturnType==typeof(int));
        End();
        var info=typeof(OperatorsTrial).GetMethod("Collect");
        var st=info.GetCustomAttribute<AsyncStateMachineAttribute>().StateMachineType;
        var boxed=Activator.CreateInstance(st,true);
        Note(boxed is IAsyncStateMachine);
        Note((int)get.Invoke(null,new object[]{boxed}));
        Note(st.DeclaringType==typeof(OperatorsTrial));
        Note(st.IsNestedPrivate);
        End();
        var field=st.GetField("<>1__state",BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public);
        foreach(int state in new[]{-1,0,1,7,-2}){
            field.SetValue(boxed,state);Note((int)get.Invoke(null,new object[]{boxed}));
        }
        End();
        var gate=new UniTaskCompletionSource<int>();
        var seq=Collect(gate.Task);
        Note(seq.Status==UniTaskStatus.Pending); Note(gate.TrySetResult(21)); Note(seq.GetAwaiter().GetResult());
        End(); complete=true;
    }
}
