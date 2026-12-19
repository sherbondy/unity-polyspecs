using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.UI;
using UnityEngine.UIElements;
using Button = UnityEngine.UI.Button;

namespace PolySpecs.Arcade
{
    /// <summary>Run the same two edits in either UI stack. Typed text stays in the field.</summary>
    public sealed class Phrasebook : MonoBehaviour
    {
        public InputField entry;
        public Text goal, hint, next;
        public Button send;
        public UIDocument panel;
        Label prompt, feedback;
        TextField field;
        UnityEngine.UIElements.Button action;
        Keyboard keyboard;
        int stage;
        bool marked;
        public int Drafts { get; private set; }
        public int Edits { get; private set; }
        public int Stage => stage;

        void OnEnable()
        {
            if(entry){
                entry.onValueChanged.AddListener(Edit);
                send.onClick.AddListener(Submit);
            }else{
                var tree=panel.rootVisualElement;
                field=tree.Q<TextField>("Phrase");
                prompt=tree.Q<Label>("Prompt");
                feedback=tree.Q<Label>("Feedback");
                action=tree.Q<UnityEngine.UIElements.Button>("Send");
                field.RegisterValueChangedCallback(Change);
                action.clicked+=Submit;
            }
            Bind();
            Refresh();
        }

        void OnDisable()
        {
            if(entry){
                entry.onValueChanged.RemoveListener(Edit);
                send.onClick.RemoveListener(Submit);
            }else if(field!=null){
                field.UnregisterValueChangedCallback(Change);
                action.clicked-=Submit;
            }
            if(keyboard!=null)keyboard.onIMECompositionChange-=Draft;
            keyboard=null;
            marked=false;
        }

        void Bind()
        {
            var current=Keyboard.current;
            if(keyboard==current)return;
            if(keyboard!=null)keyboard.onIMECompositionChange-=Draft;
            keyboard=current;
            marked=false;
            if(keyboard!=null)keyboard.onIMECompositionChange+=Draft;
        }
        void Update()=>Bind();

        void Draft(IMECompositionString value)
        {
            marked=value.Count>0;
            if(marked)Drafts++;
            Refresh();
        }

        void Edit(string value)
        {
            Edits++;
            Refresh();
        }
        void Change(ChangeEvent<string> change)=>Edit(change.newValue);

        void Refresh(string message=null)
        {
            var title=stage==0?"Type   café":stage==1?"Change it to   cafés":stage==2?"Replace it with   niño":"Both words complete";
            var status=message??(marked?"Composing   /   Choose a candidate":
                stage==3?(Drafts>0?"Draft and edits observed":"Edits observed   /   No draft event"):
                stage==1?"Add an s to the same word":stage==2?"Select the word, then type over it":"Use the accent on the last letter");
            var label=stage==3?"Reset":"Check";
            if(entry){goal.text=title;hint.text=status;next.text=label;}
            else {prompt.text=title;feedback.text=status;action.text=label;}
        }

        public void Submit()
        {
            if(stage==3){
                if(entry)entry.SetTextWithoutNotify("");
                else field.SetValueWithoutNotify("");
                Edits=Drafts=stage=0;marked=false;
                Refresh();return;
            }
            if(marked){Refresh("Finish composing first");return;}
            var word=entry?entry.text:field.value;
            bool right=stage==0?word=="café"||word=="cafe\u0301":
                       stage==1?word=="cafés"||word=="cafe\u0301s":
                       word=="niño"||word=="nin\u0303o";
            if(!right){Refresh("Check accents, case and spaces");return;}
            stage++;
            Refresh();
            if(stage==3){
                var route=entry?"uGUI":"UI Toolkit";
                Debug.Log("Phrasebook | "+route+" | edits "+Edits+" | drafts "+Drafts+" | complete");
            }
        }
    }
}
