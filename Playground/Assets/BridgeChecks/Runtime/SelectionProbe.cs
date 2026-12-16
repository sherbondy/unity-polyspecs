using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using TMPro;

namespace PolySpecs.Checks
{
    public sealed class SelectionProbe:MonoBehaviour,ISelectHandler,IDeselectHandler
    {
        public Button left, right, far;
        public EventSystem system;
        public TMP_InputField entry;
        public bool focused,clear,automatic,explicitLink,wrap,filtered,first,restored,unchanged;
        public int entered,exited,changed;
        void ISelectHandler.OnSelect(BaseEventData data)
        {
            if(data.selectedObject==gameObject&&system.alreadySelecting)entered++;
            data.Use();
        }
        public void OnDeselect(BaseEventData data)
        {
            if(data.selectedObject==gameObject)exited++;
        }
        void Change(string value){changed++;}
        public void Evaluate()
        {
            var events=EventSystem.current;
            events.SetSelectedGameObject(null);
            entered=exited=0;
            events.firstSelectedGameObject=left.gameObject;
            first=events.firstSelectedGameObject==left.gameObject;
            left.Select();
            focused=system.currentSelectedGameObject==gameObject;
            left.Select();
            automatic=left.FindSelectableOnRight()==right&&left.FindSelectableOnUp()==null;
            var settings=left.navigation;
            settings.mode=Navigation.Mode.Explicit;
            settings.selectOnRight=far;
            unchanged=left.FindSelectableOnRight()==right;
            left.navigation=settings;
            explicitLink=left.FindSelectableOnRight()==far;
            settings.mode=Navigation.Mode.Horizontal;
            settings.wrapAround=true;
            left.navigation=settings;
            wrap=left.FindSelectableOnLeft()==far;
            left.navigation=Navigation.defaultNavigation;
            restored=left.FindSelectableOnRight()==right;
            right.Select();
            var data=new BaseEventData(events);
            data.selectedObject=null;
            clear=events.currentSelectedGameObject==null;
            // TMP applies this limit to typing. Silent assignments must keep
            // their full string and never notify the listener.
            entry.characterLimit=3;
            entry.onValueChanged.AddListener(Change);
            entry.text="Test";
            entry.SetTextWithoutNotify("Ready");
            filtered=entry.characterLimit==3&&entry.text=="Ready"&&changed==1;
            entry.onValueChanged.RemoveListener(Change);
        }
        void Start()=>Evaluate();
    }
}
