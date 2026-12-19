using System;
using UnityEngine;
using UnityEngine.Events;

namespace PolySpecs.Measurements.Depot
{
    [Serializable]
    public sealed class Ticket : UnityEvent<int,string> {}

    public sealed class CraneSwitch : MonoBehaviour
    {
        public UnityEvent engage=new UnityEvent();
        public UnityEvent<int> dial=new UnityEvent<int>();
        public Ticket ticket=new Ticket();
        public GameObject lamp;
        public LayerMask pass;
        public AnimationCurve[] levels;
        public Keyframe key;
        public GradientColorKey color;
        public GradientAlphaKey opacity;
        public Hash128 stamp;
        [NonSerialized] public int score,steps,last;
        [NonSerialized] public float weight;
        [NonSerialized] public bool active;
        [NonSerialized] public string label;
        [NonSerialized] public GameObject target;

        public void Step(){steps++;}
        public void Receive(int amount){score+=amount;}
        public void Receive(float value){weight=value;}
        public void Route(GameObject value){target=value;}
        public void Route(string name){label=name;}
        public void Accept(bool value){active=value;}
        public void Mark(int number,string code){last=number;label=code;}
    }
}
