using System;
using System.Collections;
using UnityEngine;

namespace PolySpecs.Checks
{
    public interface IDispatchProbe { int Score(int value); }

    // A mix of serialized and allocated receivers. None are discovered by
    // invoking the player's C# compiler at runtime.
    public sealed class DispatchProbe : MonoBehaviour, IDispatchProbe
    {
        [Serializable] public abstract class Rule
        {
            public int points;
            public virtual int Apply(int value)=>points+value;
            public abstract int Cost();
        }
        [Serializable] public sealed class Bonus : Rule, IDispatchProbe
        {
            public override int Apply(int value)=>base.Apply(value)*3;
            public override int Cost()=>2;
            int IDispatchProbe.Score(int value)=>value+points+1;
        }
        public sealed class Penalty : Rule
        {
            public override int Apply(int value)=>value-points;
            public override int Cost()=>5;
        }
        struct Counter : IDispatchProbe
        {
            public int count;
            public void Step(){count++;}
            public int Score(int value)=>count*value;
        }

        public delegate void Scored(int amount);
        public event Scored Added;
        [SerializeReference] public Rule saved=new Bonus{points=7};
        public int total,callback,interfaces,counters,pairs,maybe,forwarded,invoked,steps;
        public int Score(int value)=>value*2;
        void Add(int amount){callback+=amount;}
        void Subtract(int amount){callback-=amount;}
        void Later(){invoked++;}
        IEnumerator Run(){steps++;yield return null;steps++;}
        static int Apply(Rule rule,int value){
            Func<int,int> method=rule.Apply;
            return method(value)-rule.Cost();
        }
        public void Measure(){
            total=Apply(saved,4)+Apply(new Penalty{points=3},12);
            interfaces=GetComponent<IDispatchProbe>().Score(3);
            if(saved is IDispatchProbe impl)interfaces+=impl.Score(2);
            Added+=Add;
            Added+=Subtract;
            Added(5);
            Added-=Subtract;
            Added(7);
            var left=new Counter{count=3};
            var right=left;
            left.Step();
            IDispatchProbe boxed=right;
            counters=left.Score(10)+boxed.Score(1);
            var pair=(left,3);
            var other=pair;
            pair.left.Step();
            pairs=pair.left.Score(pair.Item2)+other.left.count;
            int? empty=null,number=42;
            maybe=(number.HasValue?number.Value:0)+empty.GetValueOrDefault(-2);
            Action<bool> toggle=gameObject.SetActive;
            toggle(true);
            forwarded=gameObject.activeSelf?1:0;
        }
        void Start(){
            Measure();
            Invoke(nameof(Later),.025f);
            StartCoroutine(nameof(Run));
        }
    }
}
