using TMPro;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    // These controls are built in memory in both Unity tests and the exporter.
    // No project font assets, input bindings or prefabs are required.
    public static class SelectionFixture
    {
        public static SelectionProbe Create()
        {
            var root=new GameObject("Navigation",typeof(RectTransform),typeof(Canvas));
            var canvas=root.GetComponent<Canvas>();
            canvas.renderMode=RenderMode.WorldSpace;
            root.transform.localScale=Vector3.one*.001f;
            root.GetComponent<RectTransform>().sizeDelta=new Vector2(640,400);
            var events=new GameObject("Focus",typeof(EventSystem)).GetComponent<EventSystem>();
            events.transform.SetParent(root.transform,false);
            Button ButtonAt(string name,float x)
            {
                var b=new GameObject(name,typeof(RectTransform),typeof(Image),typeof(Button)).GetComponent<Button>();
                b.targetGraphic=b.GetComponent<Image>();
                var r=(RectTransform)b.transform;
                r.SetParent(root.transform,false);r.anchoredPosition=new Vector2(x,0);r.sizeDelta=new Vector2(100,80);
                return b;
            }
            var left=ButtonAt("Left",-200);
            var probe=left.gameObject.AddComponent<SelectionProbe>();
            probe.left=left;probe.right=ButtonAt("Right",0);probe.far=ButtonAt("Far",200);
            probe.system=events;
            // A dormant TMP form tests real TMP bindings and callbacks
            // separately from font rasterization and platform keyboard tests.
            var form=new GameObject("Dormant form",typeof(RectTransform));
            form.SetActive(false);form.transform.SetParent(root.transform,false);
            var label=new GameObject("TMP label",typeof(RectTransform));
            label.transform.SetParent(form.transform,false);
            var value=label.AddComponent<TextMeshProUGUI>();
            value.text="";
            var field=form.AddComponent<TMP_InputField>();
            field.textViewport=(RectTransform)form.transform;
            field.textComponent=value;
            probe.entry=field;
            return probe;
        }
    }
}
