using UnityEngine;
using UnityEngine.EventSystems;
using TMPro;

namespace PolySpecs.Checks
{
    public sealed class BadgeProbe : MonoBehaviour
    {
        public TMP_InputField callsign, number, word;
        public BadgeValidator rules;
        public string log = "";
        public int edits, submits, ended, validations;

        char Upper(string text, int pos, char ch)
        {
            validations++;
            return ch >= 'a' && ch <= 'z' ? char.ToUpperInvariant(ch) : '\0';
        }

        void Connect(string name, TMP_InputField field)
        {
            field.onValueChanged.AddListener(value => { edits++; log += name + "+" + value + "|"; });
            field.onSubmit.AddListener(value => { submits++; log += name + "=" + value + "|"; });
            field.onEndEdit.AddListener(value => { ended++; log += name + "-" + value + "|"; });
        }

        void Start()
        {
            Connect("c", callsign);
            Connect("n", number);
            Connect("w", word);
            word.onValidateInput = Upper;
        }

        int frame;
        void Update()
        {
            switch (++frame)
            {
                case 12: Begin(0); break;
                case 43: case 88: case 133: Blur(); break;
                case 57: Begin(1); break;
                case 102: Begin(2); break;
            }
        }

        void Begin(int index)
        {
            TMP_InputField next = index == 0 ? callsign : index == 1 ? number : word;
            EventSystem.current.SetSelectedGameObject(next.gameObject);
            next.ActivateInputField();
        }

        void Blur()
        {
            EventSystem.current.SetSelectedGameObject(null);
        }
    }
}
