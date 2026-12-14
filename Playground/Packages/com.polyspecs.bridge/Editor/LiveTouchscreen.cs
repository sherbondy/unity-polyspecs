using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using Phase=UnityEngine.InputSystem.TouchPhase;

namespace PolySpecs.Editor
{
    // A synthetic device owned by one Play to Lens session. Never mutate
    // another device or inject macOS mouse / keyboard events.
    internal sealed class LiveTouchscreen
    {
        // One primary pointer, two hands, up to ten additional screen slots.
        readonly TouchState[] contacts=new TouchState[13];
        Touchscreen screen;
        int count,next=1;
        // Touch IDs identify contact lifetimes, independently of the finger
        // index that the Input System happens to assign this update.
        readonly System.Collections.Generic.Dictionary<int,SpatialSource> links=new System.Collections.Generic.Dictionary<int,SpatialSource>();
        readonly System.Collections.Generic.Queue<int> finished=new System.Collections.Generic.Queue<int>();
        SpatialSource? Source(UnityEngine.InputSystem.EnhancedTouch.Touch touch)
        {
            if(screen!=null&&screen.added&&touch.screen==screen&&links.TryGetValue(touch.touchId,out var source))
                return source;
            return null;
        }
        void End(int id)
        {
            if(!links.ContainsKey(id))return;
            finished.Enqueue(id);
            // Retain through callbacks and the frames that separate a same-tick
            // press and release, even when Enhanced Touch recycles the finger.
            while(finished.Count>1024)links.Remove(finished.Dequeue());
        }
        internal int Count=>count;
        // Apply contacts only to this virtual screen during a player input
        // update. The editor can direct queued pointer events to an unfocused
        // Game view's Editor input buffer. Project-wide focus settings and
        // real devices must remain untouched.
        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential,Pack=1)]
        struct ContactEvent
        {
            public InputEvent header;
            public UnityEngine.InputSystem.Utilities.FourCC format;
            public TouchState state;
        }
        static readonly int EventSize=System.Runtime.InteropServices.Marshal.SizeOf<ContactEvent>();
        readonly System.Collections.Generic.Queue<TouchState> pending=new System.Collections.Generic.Queue<TouchState>();
        void Flush()
        {
            if(pending.Count==0||screen==null||!screen.added)return;
            var update=InputState.currentUpdateType;
            if(update!=InputUpdateType.Dynamic&&update!=InputUpdateType.Fixed&&update!=InputUpdateType.Manual)return;
            var device=screen;
            var receiver=(IInputStateCallbackReceiver)device;
            using(var memory=StateEvent.From(device,out var pointer)){
                if(memory.Length<EventSize)throw new InvalidOperationException("Touchscreen event capacity");
                int n=pending.Count;
                while(n-->0&&device==screen&&device.added&&pending.Count>0){
                    var sample=pending.Dequeue();
                    var data=new ContactEvent{header=new InputEvent(StateEvent.Type,EventSize,device.deviceId),
                        format=sample.format,state=sample};
                    memory.ReinterpretStore(0,data);
                    receiver.OnStateEvent(pointer);
                }
            }
        }

        internal void Open()
        {
            if(screen!=null&&screen.added)return;
            Array.Clear(contacts,0,contacts.Length);
            count=0;
            screen=InputSystem.AddDevice<Touchscreen>("PolySpecsTouchscreen");
            links.Clear();finished.Clear();
            SpatialInput.ContactSource=Source;
            pending.Clear();
            InputSystem.onAfterUpdate-=Flush;
            InputSystem.onAfterUpdate+=Flush;
        }
        internal void Cancel()
        {
            if(count==0)return;
            for(int i=0;i<contacts.Length;i++)if(contacts[i].touchId>0){
                var point=contacts[i];
                point.phase=Phase.Canceled;
                End(point.touchId);
                point.pressure=0;
                if(screen!=null&&screen.added)pending.Enqueue(point);
                contacts[i]=default;
            }
            count=0;
        }
        internal void Close()
        {
            Array.Clear(contacts,0,contacts.Length);
            count=0;
            InputSystem.onAfterUpdate-=Flush;
            pending.Clear();
            if(SpatialInput.ContactSource==Source)SpatialInput.ContactSource=null;
            links.Clear();finished.Clear();
            var old=screen;
            screen=null;
            if(old!=null&&old.added){
                InputSystem.ResetDevice(old);
                InputSystem.RemoveDevice(old);
            }
        }
        static bool Unit(JToken value)=>value!=null&&(value.Type==JTokenType.Float||value.Type==JTokenType.Integer)
            &&(double)value>=0&&(double)value<=1;
        internal bool Receive(JObject message,int epoch)
        {
            if(epoch<=0||message["e"]?.Type!=JTokenType.Integer||(double)message["e"]!=epoch||
                !(message["rows"] is JArray rows)||rows.Count==0||rows.Count>contacts.Length)return false;
            int seen=0;
            foreach(var token in rows){
                if(!(token is JArray row)||row.Count!=6||row[0].Type!=JTokenType.Integer||
                    (double)row[0]<0||(double)row[0]>=contacts.Length||!Unit(row[1])||!Unit(row[2])||!Unit(row[4])||
                    row[3].Type!=JTokenType.Boolean||row[5].Type!=JTokenType.Boolean||(bool)row[3]&&(bool)row[5])return false;
                int bit=1<<(int)row[0];
                if((seen&bit)!=0)return false;
                seen|=bit;
            }
            Open();
            if(pending.Count+rows.Count>480){Cancel();return false;}
            foreach(JArray row in rows){
                int slot=(int)row[0];
                bool held=(bool)row[3],cancel=(bool)row[5];
                var contact=contacts[slot];
                bool began=contact.touchId==0;
                if(began){
                    if(!held||count>=screen.touches.Count)continue;
                    contact.touchId=next;
                    if(slot<3)links[contact.touchId]=(SpatialSource)slot;
                    next=next==int.MaxValue?1:next+1;
                    count++;
                }
                var pos=cancel?contact.position:new Vector2((float)row[1]*Screen.width,(float)row[2]*Screen.height);
                float pressure=held?(float)row[4]:0;
                if(!began&&held&&pos==contact.position&&pressure==contact.pressure)continue;
                contact.position=pos;
                contact.pressure=pressure;
                contact.phase=began?Phase.Began:held?Phase.Moved:cancel?Phase.Canceled:Phase.Ended;
                pending.Enqueue(contact);
                contacts[slot]=held?contact:default;
                if(!held){count--;End(contact.touchId);}
            }
            return true;
        }
    }
}
