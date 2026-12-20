using UnityEngine;
using Unity.Properties;
using UnityEngine.UIElements;

namespace Test.Panel{
    [VisualElementComponent]
    public partial struct Counter{
        [UxmlAttribute,CreateProperty]public int count;
        public int added,changed,removed;
        public Label text;
        public int taps,phase;
        [RegisterCallback(typeof(NavigationSubmitEvent),CallbackOptions.TrickleDown)]
        static void Submit(ref Counter self,VisualElement owner,NavigationSubmitEvent evt){
            self.taps++;
            self.phase=(int)evt.propagationPhase;
        }


        [OnComponentAdded]
        static void Add(ref Counter self,VisualElement owner){
            self.added++;
            self.text=new Label(){name="badge"};
            owner.hierarchy.Add(self.text);
            owner.MarkComponentDirty<Counter>();
        }
        [OnComponentChanged]
        static void Change(ref Counter self,VisualElement owner){
            self.changed++;
            self.text.text=self.count.ToString();
        }
        [OnComponentRemoved]
        static void Remove(ref Counter self,VisualElement owner){
            self.removed++;
            self.text.RemoveFromHierarchy();
        }
    }
    [VisualElementComponent]
    public partial struct Tool{
        public int value;
        [UxmlCreateInstanceMethod]
        internal static Tool Make()=>new Tool{value=19};
    }
}
