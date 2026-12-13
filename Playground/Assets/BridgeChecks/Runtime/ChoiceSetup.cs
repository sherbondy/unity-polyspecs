using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    // A real inactive row template, including its built-in Toggle, is
    // shared between the editor build script and the Play Mode reference.
    public static class ChoiceSetup
    {
        public static ChoiceProbe Make(Canvas canvas,Sprite token)
        {
            canvas.renderMode = RenderMode.WorldSpace;
            canvas.transform.localScale = Vector3.one * .004f;
            var board = (RectTransform)canvas.transform;
            board.sizeDelta = new Vector2(240,180);
            var probe = canvas.gameObject.AddComponent<ChoiceProbe>();
            probe.token = token;
            probe.authored = new Dropdown.OptionData("Island",token);
            var blue = new Color(.08f,.24f,.45f,1);
            var deep = new Color(.06f,.11f,.23f,1);
            var mint = new Color(.3f,1,.8f,1);
            RectTransform Rect(Transform parent,string name,float x,float y,float w,float h)
            {
                var t = new GameObject(name,typeof(RectTransform)).GetComponent<RectTransform>();
                t.SetParent(parent,false);t.anchoredPosition = new Vector2(x,y);
                t.sizeDelta = new Vector2(w,h);return t;
            }
            Image Art(Transform t,Color c)
            {
                var image = t.gameObject.AddComponent<Image>();
                image.color = c;return image;
            }
            Graphic Label(Transform parent,string name,bool tmp)
            {
                var rect = Rect(parent,name,6,0,52,16);
                if (tmp)
                {
                    var label = rect.gameObject.AddComponent<TextMeshProUGUI>();
                    label.alignment = TextAlignmentOptions.Center;label.fontSize = 9;label.raycastTarget = false;
                    return label;
                }
                var text = rect.gameObject.AddComponent<Text>();
                text.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
                text.alignment = TextAnchor.MiddleCenter;text.fontSize = 9;text.raycastTarget = false;
                return text;
            }
            Toggle Choice(Transform owner,string name,float x,float y)
            {
                var t = Rect(owner,name,x,y,98,18);
                var image = Art(t,blue);
                var mark = Art(Rect(t,name+" mark",-42,0,5,8),mint);
                var control = t.gameObject.AddComponent<Toggle>();
                control.targetGraphic = image;control.graphic = mark;
                return control;
            }
            probe.group = canvas.gameObject.AddComponent<ToggleGroup>();
            probe.first = Choice(board,"First",-58,72);
            probe.second = Choice(board,"Second",58,72);
            probe.first.group = probe.group;probe.second.group = probe.group;
            probe.first.isOn = true;probe.second.isOn = false;
            void Drop(bool tmp)
            {
                var owner = Rect(board,tmp?"Flags":"Route",tmp?58:-58,44,98,19);
                var paint = Art(owner,deep);
                var icon = Art(Rect(owner,"Badge",-36,0,10,10),Color.white);
                var caption = Label(owner,"Caption",tmp);
                var template = Rect(owner,"Template",0,0,98,90);
                template.anchorMin = template.anchorMax = new Vector2(.5f,0);
                template.pivot = new Vector2(.5f,1);template.anchoredPosition = Vector2.zero;
                Art(template,deep);
                var content = Rect(template,"Choices",0,0,98,18);
                content.anchorMin = content.anchorMax = content.pivot = new Vector2(.5f,1);
                content.anchoredPosition = Vector2.zero;
                var item = Choice(content,"Pick",0,0);
                var title = Label(item.transform,"Entry",tmp);
                var picture = Art(Rect(item.transform,"Icon",-30,0,9,9),Color.white);
                template.gameObject.SetActive(false);
                if (tmp)
                {
                    var list = probe.list = owner.gameObject.AddComponent<TMP_Dropdown>();
                    list.template = template;list.targetGraphic = paint;
                    list.captionImage = icon;list.captionText = (TMP_Text)caption;
                    list.itemText = (TMP_Text)title;list.itemImage = picture;
                    list.placeholder = Art(Rect(owner,"Empty",0,0,10,2),mint);
                }
                else
                {
                    var route = probe.route = owner.gameObject.AddComponent<Dropdown>();
                    route.template = template;route.targetGraphic = paint;
                    route.captionText = (Text)caption;route.captionImage = icon;
                    route.itemText = (Text)title;route.itemImage = picture;
                }
            }
            Drop(false);Drop(true);Canvas.ForceUpdateCanvases();
            return probe;
        }
    }
}
