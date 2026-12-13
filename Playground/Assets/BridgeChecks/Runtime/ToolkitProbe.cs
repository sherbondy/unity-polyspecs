using UnityEngine;
using UnityEngine.UIElements;

namespace PolySpecs.Checks
{
    public sealed class ToolkitProbe : MonoBehaviour
    {
        public int dives,changes,transitions,actions,scheduled,enters;
        public float depth;
        public string summary;
        void Start()
        {
            var root=GetComponent<UIDocument>().rootVisualElement;
            var dive=root.Q<Button>("Cast");
            var status=root.Q<Label>("Status");
            var slider=root.Q<Slider>("Depth");
            var badge=root.Q("Badge");
            var report=root.Q("Report");
            actions=root.Query<Button>(className:"action").ToList().Count;
            slider.RegisterValueChangedCallback(evt=>{depth=evt.newValue;changes++;});
            badge.RegisterCallback<TransitionEndEvent>(evt=>transitions++);
            dive.RegisterCallback<PointerEnterEvent>(evt=>enters++);
            dive.clicked+=()=>{
                dives++;
                status.text="Dive "+dives;
                summary=status.text;
                badge.style.opacity=1;
                report.style.display=DisplayStyle.Flex;
            };
            root.Q<Button>("Reset").clicked+=()=>{
                slider.SetValueWithoutNotify(3);
                dives=0;
                summary=status.text="Tide pool";
                badge.style.opacity=.12f;
                report.style.display=DisplayStyle.None;
            };
            status.schedule.Execute(()=>scheduled++).ExecuteLater(100);
        }
    }
}
