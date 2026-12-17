using UnityEngine;
public sealed class ActorTrial : MonoBehaviour
{
    public Animator first, second;
    public int checks;
    public string summary = "";
    void Mark(string label)
    {
        var active = first.GetCurrentAnimatorStateInfo(0);
        var next = first.GetNextAnimatorStateInfo(0);
        summary += label + " " + ActorStamp.chain + " " + (active.IsName("Idle") ? "idle" : "run") + " " + Mathf.RoundToInt(active.normalizedTime * 1000) + " " + Mathf.RoundToInt(next.normalizedTime * 1000) + " " + (first.IsInTransition(0) ? "transition" : "") + " " + Mathf.RoundToInt(first.transform.Find("Marker").localPosition.x * 1000) + "|";
        ActorStamp.chain = "";
        checks++;
    }
    string Keys(StateMachineBehaviour[] items)
    {
        string result = "";
        foreach (var item in items)
            result += item is ActorStamp a ? a.number.ToString() : "S";
        return result;
    }
    void Start()
    {
        var f = first.GetBehaviours<ActorBase<Transform>>();
        var g = second.GetBehaviours<ActorStamp>();
        summary += "first " + Keys(first.GetBehaviours<StateMachineBehaviour>()) + " generic " + Keys(f) + " other " + Keys(g) + "|";
        summary += "same " + (f[0] == g[0]) + " shared " + (first.GetBehaviour<StageStamp>() == second.GetBehaviour<StageStamp>()) + "|";
        foreach (string name in new[] { "Idle", "Base Layer.Idle", "Base Layer.Run.Sprint", "Sprint", "Run", "Base Layer.Run", "None" })
        {
            var h = Animator.StringToHash(name);
            summary += name + " " + Keys(first.GetBehaviours(h, 0)) + "|";
        }
        ActorStamp.chain = "";
        first.Update(0);
        Mark("init");
        first.Update(.1f);
        Mark("step");
        first.SetTrigger("Go");
        for (int i = 0; i < 4; i++)
        {
            first.Update(.07f);
            Mark("jump" + i);
        }
        first.SetTrigger("Rest");
        for (int i = 0; i < 3; i++)
        {
            first.Update(.04f);
            Mark("rest" + i);
        }
        first.Rebind();
        Mark("rebind");
        first.Update(.07f);
        Mark("next");
        first.Play("Base Layer.Run.Sprint", 0, .2f);
        Mark("play");
        first.Update(.1f);
        Mark("play+1");
        first.Update(.1f);
        Mark("play+2");
        first.CrossFadeInFixedTime("Base Layer.Idle", .2f, 0, 0);
        for (int i = 0; i < 6; i++)
        {
            first.Update(.07f);
            Mark("xfade" + i);
        }
        second.Update(.16f);
        Mark("other");
    }
}
