using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;

namespace PolySpecs.Checks
{
    public sealed class SignalReceiver : MonoBehaviour
    {
        [Serializable]
        public sealed class Entry
        {
            public UnityEvent fire = new UnityEvent();
        }

        public List<Entry> entries = new List<Entry>();
        public int enters, exits, downs, clicks, drags, begins, ends, drops, ups;
        public int changeCount;
        static float lastMeter;
        public static void ReadMeter(float amount) => lastMeter=amount;
        public float staticMeter;
        public float value;
        public int pointer;

        public void Enter(BaseEventData data) { enters++; pointer=((PointerEventData)data).pointerId; }
        public void Exit() => exits++;
        public void Down() => downs++;
        public void Click() { clicks++; entries[0].fire.Invoke(); staticMeter=lastMeter; }
        public void Drag(BaseEventData data) { if(((PointerEventData)data).dragging)drags++; }
        public void Begin() => begins++;
        public void End() => ends++;
        public void Drop() => drops++;
        public void Up() => ups++;
        public void Value(float next) { value=next;changeCount++; }
    }
}
