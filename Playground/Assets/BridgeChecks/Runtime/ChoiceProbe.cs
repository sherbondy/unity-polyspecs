using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class ChoiceProbe : MonoBehaviour
    {
        public Dropdown route;
        public TMP_Dropdown list;
        public Dropdown.OptionData authored;
        public ToggleGroup group;
        public Toggle first, second;
        public Sprite token;
        public int checks, groupEvents, listEvents, routeEvents;
        public bool trace;

        void Start()
        {
            first.onValueChanged.AddListener(Changed);
            second.onValueChanged.AddListener(Changed);
            route.onValueChanged.AddListener(Route);
            list.onValueChanged.AddListener(ListChanged);
            if (first.group == group && !group.allowSwitchOff && first.graphic && first.isOn) checks++;
            first.isOn = false;
            if (first.isOn && groupEvents == 1) checks++;
            second.isOn = true;
            if (group.GetFirstActiveToggle() == second && groupEvents == 3) checks++;
            group.SetAllTogglesOff(false);
            if (!group.AnyTogglesOn() && groupEvents == 3) checks++;
            group.EnsureValidState();
            int enabled = 0;
            foreach (var t in group.ActiveToggles()) if (t == first) enabled++;
            if (enabled == 1 && groupEvents == 4) checks++;
            group.allowSwitchOff = true;
            first.SetIsOnWithoutNotify(false);
            second.group = null;
            second.isOn = true;
            if (!group.AnyTogglesOn() && groupEvents == 5 && !second.group) checks++;
            second.group = group;
            if (group.GetFirstActiveToggle() == second && first.graphic.canvasRenderer) checks++;
            group.allowSwitchOff = false;

            route.ClearOptions();
            route.AddOptions(new List<string> { "Harbor", "Lake" });
            var extra = new List<Dropdown.OptionData> { authored, new Dropdown.OptionData("Dune",token) };
            route.AddOptions(extra);
            if (route.options.Count == 4 && route.options[2] == authored && route.options[3].image == token) checks++;
            route.value = 2;
            if (route.captionText.text == "Island" && route.captionImage.sprite == token && routeEvents == 1) checks++;
            route.options[2].text = "Pier";
            route.RefreshShownValue();
            if (route.captionText.text == "Pier" && authored.text == "Pier") checks++;
            route.SetValueWithoutNotify(40);
            if (route.value == 3 && route.captionText.text == "Dune" && routeEvents == 1) checks++;
            route.SetValueWithoutNotify(1);
            if (route.captionText.text == "Lake" && !route.captionImage.enabled) checks++;
            route.alphaFadeSpeed = .08f;
            if (route.itemText && route.itemImage && route.template && route.alphaFadeSpeed == .08f) checks++;

            list.ClearOptions();
            if (list.value == -1 && list.placeholder.enabled) checks++;
            list.MultiSelect = true;
            list.options = new List<TMP_Dropdown.OptionData> {
                new TMP_Dropdown.OptionData("Ruby"), new TMP_Dropdown.OptionData("Lime",token,Color.green),
                new TMP_Dropdown.OptionData("Blue")
            };
            list.value = 2;
            if (list.captionText.text == "Lime" && list.captionImage.color.g == 1 && list.captionImage.color.r == 0) checks++;
            list.value = 3;
            if (list.captionText.text == "Mixed..." && !list.placeholder.enabled) checks++;
            list.value = 7;
            if (list.captionText.text == "Everything") checks++;
            list.value = 0;
            if (list.captionText.text == "Nothing" && listEvents == 4) checks++;
            list.SetValueWithoutNotify(1);
            if (list.MultiSelect && !list.IsExpanded && list.captionText.text == "Ruby" && listEvents == 4) checks++;
            // Clone the live component, then clone that copy again. Options and
            // references under the template must belong to the new hierarchy.
            var branch = Instantiate(route,route.transform.parent,false);
            if (branch.value == 1 && branch.options.Count == 4 && branch.captionText.text == "Lake" &&
                branch.alphaFadeSpeed == route.alphaFadeSpeed) checks++;
            if (branch.template != route.template && branch.targetGraphic != route.targetGraphic &&
                branch.itemText != route.itemText && branch.itemImage != route.itemImage) checks++;
            branch.value = 2;
            branch.options[2].text = "Jetty";
            branch.RefreshShownValue();
            if (branch.captionText.text == "Jetty" && branch.captionImage.sprite == token &&
                route.options[2].text == "Pier" && routeEvents == 1) checks++;
            branch.interactable = false;
            var leaf = Instantiate(branch,route.transform.parent,false);
            if (leaf.template != branch.template && leaf.captionText != branch.captionText &&
                leaf.captionText.text == "Jetty" && !leaf.interactable && leaf.value == 2) checks++;
            leaf.ClearOptions();
            if (branch.options.Count == 4 && leaf.options.Count == 0 && leaf.captionText.text == "") checks++;
            Destroy(leaf.gameObject);
            Destroy(branch.gameObject);

            var flags = Instantiate(list,list.transform.parent,false);
            if (flags.MultiSelect && flags.value == 1 && flags.captionText.text == "Ruby" &&
                flags.options[1].color.g == 1 && flags.options[1].image == token && flags.placeholder != list.placeholder) checks++;
            Destroy(flags.gameObject);
            if (trace) LensBridge.Send("choices.result", checks.ToString());
        }

        void Changed(bool on) { groupEvents++; }
        void ListChanged(int value) { listEvents++; }
        void Route(int value) { routeEvents++; }
    }
}
