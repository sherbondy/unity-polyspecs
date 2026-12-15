using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.UI;

namespace MonoClients
{
    public sealed class AssemblyTrial : MonoBehaviour
    {
        [Serializable]
        struct Record
        {
            public Vector3 position;
            public List<int> items;
        }
        sealed class Reader { public int Constant()=>7; }
        static int Read(Reader value)=>value.Constant();

        public Message onMessage=new Message();
        public int checks;
        public bool complete;
        public string failure;
        int received,other,effects,edits;
        string seen;
        public void Receive(int count,string message){received+=count;seen=message;}
        public void Other(int count,string message){other+=count;}
        void Edit(){edits++;}
        void Check(bool ok,string what)
        {
            if(!ok&&failure==null)failure=(checks+1)+" "+what;
            checks++;
        }

        void Start()
        {
            var rule=ScriptableObject.CreateInstance<Bonus>();
            Check(Rule.Run(rule,rule,2)=="Mode run level 2 points 15","two receiver types and two overloads");
            rule.amount=5;
            Check(Rule.Run(rule,rule,3)=="Mode run level 3 points 35","mutable receiver");
            Destroy(rule);

            Check(onMessage.GetPersistentEventCount()==2,"event count");
            Check(onMessage.GetPersistentTarget(0)==this,"target");
            Check(onMessage.GetPersistentMethodName(0)==nameof(Receive),"method");
            Check(onMessage.GetPersistentListenerState(1)==UnityEventCallState.Off,"initial state");
            UnityAction<int,string> callback=(value,label)=>effects+=value+label.Length;
            onMessage.AddListener(callback);
            onMessage.Invoke(5,"silver");
            Check(received==5&&other==0&&effects==11&&seen=="silver","managed listener");
            onMessage.SetPersistentListenerState(1,UnityEventCallState.RuntimeOnly);
            onMessage.RemoveListener(callback);
            onMessage.Invoke(3,"gold");
            Check(received==8&&other==3&&effects==11&&seen=="gold","restore listener");
            onMessage.SetPersistentListenerState(0,UnityEventCallState.Off);
            onMessage.AddListener(callback);
            onMessage.RemoveAllListeners();
            onMessage.Invoke(4,"later");
            Check(received==8&&other==7&&effects==11&&seen=="gold","dynamic removal");
            var extra=new Message();
            extra.AddListener(callback);
            extra.Invoke(4,"mint");
            Check(effects==19,"derived UnityEvent constructor");
            var compound=new UnityEvent<int,int,int,int>();
            compound.AddListener((a,b,c,d)=>effects+=a+b+c+d);
            compound.Invoke(2,3,4,5);
            Check(effects==33,"four arguments");
            Func<int,int,int,int,int,int,int> sum=(a,b,c,d,e,f)=>a+b+c+d+e+f;
            Check(sum(1,2,3,4,5,6)==21,"six arguments");

            var root=(RectTransform)new GameObject("Root",typeof(RectTransform)).transform;
            root.localPosition=new Vector3(200,300,8);
            root.localScale=new Vector3(2,2,2);
            root.localEulerAngles=new Vector3(0,0,90);
            root.sizeDelta=new Vector2(400,300);
            var rect=(RectTransform)new GameObject("Counter",typeof(RectTransform)).transform;
            rect.SetParent(root,false);
            rect.anchorMin=new Vector2(0,0);
            rect.anchorMax=new Vector2(1,0);
            rect.pivot=new Vector2(.25f,1);
            rect.sizeDelta=new Vector2(-20,80);
            rect.anchoredPosition3D=new Vector3(13,-8,2);
            var copy=Instantiate(rect);
            Check(copy.rect.size==new Vector2(-20,80),"detached dimensions");
            Check(copy.localPosition==new Vector3(13,-8,2),"unparented pose");
            copy.SetParent(root,false);
            Check(Vector3.Distance(copy.position,rect.position)<.001f&&copy.rect.size==rect.rect.size,"restored layout");
            var otherRoot=(RectTransform)new GameObject("Panel",typeof(RectTransform)).transform;
            otherRoot.sizeDelta=new Vector2(350,200);
            var preserve=Instantiate(rect,otherRoot,true);
            Check(Vector3.Distance(preserve.position,rect.position)<.001f,"world pose");
            Check(preserve.rect.size==new Vector2(380,80)&&preserve.localScale==new Vector3(2,2,2),"world size");
            var relative=Instantiate(rect,otherRoot,false);
            Check(relative.rect.size==new Vector2(330,80)&&relative.anchoredPosition3D==new Vector3(13,-8,2),"relative layout");

            var img=rect.gameObject.AddComponent<Image>();
            img.RegisterDirtyVerticesCallback(Edit);
            int previous=edits;
            img.color=Color.red;
            Check(edits==previous+1,"change listener");
            img.UnregisterDirtyVerticesCallback(Edit);
            img.color=Color.blue;
            Check(edits==previous+1,"unregistered");
            var mirror=relative.gameObject.AddComponent(img.GetType());
            Check(mirror is Image&&mirror.GetComponent<Graphic>()==mirror,"runtime type and base");
            var canvas=root.gameObject.AddComponent<Canvas>();
            var nested=rect.gameObject.AddComponent<Canvas>();
            nested.overrideSorting=true;
            nested.sortingLayerID=canvas.sortingLayerID;
            nested.sortingOrder=112;
            Check(nested.overrideSorting&&nested.sortingOrder==112&&nested.sortingLayerName==canvas.sortingLayerName,"canvas order");
            var key=Event.KeyboardEvent("#^g");
            Check(key.type==EventType.KeyDown&&key.control&&key.shift&&key.character==0&&key.keyCode==KeyCode.G,"keyboard");
            var duplicate=new Event(key);
            duplicate.Use();
            Check(duplicate.type==EventType.Used&&key.type==EventType.KeyDown,"event copy");
            bool threw=false;
            try{Read(null);}catch(NullReferenceException){threw=true;}
            Check(threw&&Read(new Reader())==7,"callvirt checks a null receiver before entering a constant body");

            var state=new Record{position=new Vector3(8,-4,2),items=new List<int>{1,2,3}};
            object box=state;
            var restored=JsonUtility.FromJson<Record>(JsonUtility.ToJson(box));
            Check(restored.position==state.position&&restored.items.Count==3&&restored.items[2]==3,"boxed record");
            JsonUtility.FromJsonOverwrite("{\"position\":{\"x\":13,\"y\":7,\"z\":0}}",box);
            var after=(Record)box;
            Check(after.position==new Vector3(13,7,0)&&after.items.Count==3,"in-place overwrite");
            Check(state.position.x==8,"value retained");

            var panel=new GameObject("Panel");
            var pos=new Vector3(3,-7.5f,4);
            panel.transform.localPosition=pos;
            var p=panel.AddComponent<RectTransform>();
            Check(p.anchoredPosition3D==pos&&p.localPosition==pos,"root promotion");
            p.sizeDelta=new Vector2(140,80);p.pivot=new Vector2(.3f,.8f);
            var child=new GameObject("Item");
            child.transform.SetParent(p,false);
            child.transform.localPosition=pos;
            var item=child.AddComponent<RectTransform>();
            Check(item.anchoredPosition3D==pos&&item.localPosition==new Vector3(31,-31.5f,4),"child promotion");
            item.sizeDelta+=Vector2.one;
            Check(item.localPosition==new Vector3(31,-31.5f,4)&&item.anchoredPosition3D==pos,"size edit");
            Component[] list=rect.GetComponents<Image>();
            for(int i=0;i<list.Length;i++){
                var type=list[i].GetType();
                if(!child.GetComponent(type))child.AddComponent(type);
            }
            Check(child.GetComponent<Image>()!=null&&child.GetComponents<Image>().Length==1,"typed local array copy");
            Destroy(panel);
            Destroy(root.gameObject);Destroy(otherRoot.gameObject);
            complete=true;
        }
    }
}
