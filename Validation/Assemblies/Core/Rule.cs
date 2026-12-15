using UnityEngine;
using UnityEngine.Events;

namespace MonoClients
{
    [System.Serializable] public sealed class Message : UnityEvent<int,string> {}
    public interface IRule
    {
        int Score(int level);
        string Label { get; }
    }
    public abstract class Rule : ScriptableObject
    {
        // The metadata token of every subsequent method differs between
        // player and editor assemblies. The virtual slot must still resolve.
#if UNITY_EDITOR
        public virtual int EditorOnly()=>300;
#endif
        public abstract string Describe(int level);
        public abstract string Describe(string word);
        public virtual int Award(int level)=>level+1;
        public static string Run(Rule rule,IRule service,int n)=>
            rule.Describe("run")+" "+rule.Describe(n)+" "+service.Label+" "+(rule.Award(n)+service.Score(n));
    }
}
