using System;
using UnityEngine;
using UnityEngine.UIElements;
using Unity.Properties;

namespace PolySpecs.Checks
{
    public sealed class PanelDataProbe : MonoBehaviour
    {
        public sealed class Channel : INotifyBindablePropertyChanged, IDataSourceViewHashProvider
        {
            public event EventHandler<BindablePropertyChangedEventArgs> propertyChanged;
            private int level;
            private long serial;

            public long GetViewHashCode() => serial;

            [CreateProperty] public int Level
            {
                get => level;
                set
                {
                    if (level == value) return;
                    level = value;
                    serial++;
                    propertyChanged?.Invoke(this, new BindablePropertyChangedEventArgs(nameof(Level)));
                }
            }
        }

        public sealed class Station
        {
            public string callSign;
            public Channel[] channels;
            public bool armed;
            public string[] labels;
        }

        public Station model;
        public SliderInt dial;
        public Toggle arm;
        public VisualElement panel;
        public Label meter, title, once, manual, always;
        public DataBinding snapshot, onDemand;
        public int phase, changes, successful;
        public string path;

        static Station Make(string name, int value) => new Station
        {
            callSign = name,
            channels = new[] {new Channel { Level = 2 }, new Channel { Level = value }},
            labels = new[] { "Signal", name },
            armed = true
        };

        static DataBinding Bind(string path, BindingMode mode = BindingMode.ToTarget) =>
            new DataBinding { dataSourcePath = new PropertyPath(path), bindingMode = mode };

        static Label Caption(VisualElement parent, string name, int x, int y)
        {
            var label = new Label { name = name };
            Place(label, x, y, 220, 54);
            label.style.color = Color.white;
            label.style.fontSize = 26;
            parent.Add(label);
            return label;
        }

        static void Place(VisualElement e, int x, int y, int w, int h)
        {
            e.style.position = Position.Absolute;
            e.style.left = x;
            e.style.top = y;
            e.style.width = w;
            e.style.height = h;
        }

        public void Start()
        {
            var root = GetComponent<UIDocument>().rootVisualElement;
            root.style.backgroundColor = new Color(.04f,.08f,.13f);
            model = Make("Cobalt", 4);
            root.dataSource = model;
            panel = new VisualElement { name = "Channel" };
            Place(panel, 60, 82, 840, 240);
            panel.style.backgroundColor = new Color(.07f,.16f,.25f);
            panel.dataSourcePath = new PropertyPath("channels[1]");
            root.Add(panel);
            dial = new SliderInt(0, 10) { name = "Level" };
            Place(dial, 32, 96, 548, 68);
            panel.Add(dial);
            dial.SetBinding("value", Bind("Level", BindingMode.TwoWay));
            dial.RegisterValueChangedCallback(evt => changes++);

            meter = Caption(panel,"Meter",600,100);
            var scale = Bind("Level");
            scale.sourceToUiConverters.AddConverter((ref int n) => "Power " + n);
            meter.SetBinding(nameof(Label.text), scale);
            title = Caption(root,"Title",60,12);
            title.SetBinding("text", Bind("callSign"));
            once = Caption(root,"Once",62,360);
            snapshot = Bind("callSign", BindingMode.ToTargetOnce);
            once.SetBinding("text", snapshot);
            manual = Caption(root,"Manual",306,360);
            onDemand = Bind("callSign");
            onDemand.updateTrigger = BindingUpdateTrigger.WhenDirty;
            manual.SetBinding("text", onDemand);
            always = Caption(root,"Always",552,360);
            var every = Bind("labels[1]");
            every.updateTrigger = BindingUpdateTrigger.EveryUpdate;
            always.SetBinding("text", every);

            arm = new Toggle { name = "Armed" };
            Place(arm,800,360,70,64);
            root.Add(arm);
            arm.SetBinding("value", Bind("armed", BindingMode.ToSource));
            if (dial.HasBinding("value") && meter.TryGetBinding("text", out var found) && found == scale)
                successful++;
            if (title.GetBinding("text") != null) successful++;
            path = PropertyPath.AppendName(PropertyPath.AppendIndex(PropertyPath.FromName("channels"), 1), "Level").ToString();
        }

        public void Update()
        {
            phase++;
            switch (phase)
            {
                case 3: model.channels[1].Level = 6; break;
                case 5: dial.value = 8; break;
                case 7: dial.SetValueWithoutNotify(2); break;
                case 9: model.callSign = "Amber"; model.labels[1] = "Gold"; break;
                case 11: onDemand.MarkDirty(); break;
                case 13: snapshot.MarkDirty(); break;
                case 15: arm.value = true; break;
                case 17: arm.value = false; break;
                case 19: model.channels[1].Level = 5; break;
                case 21: meter.ClearBinding("text"); break;
                case 23: model.channels[1].Level = 9; break;
                case 25: panel.dataSourcePath = new PropertyPath("channels[0]"); break;
                case 27: dial.value = 7; break;
                case 29: dial.ClearBindings(); break;
                case 31: dial.value = 3; break;
                case 33: model = Make("Silver", 1); panel.parent.dataSource = model; break;
                case 35: always.SetBinding("text", Bind("labels[0]")); break;
                case 37: always.ClearBinding("text"); model.labels[0] = "Final"; break;
            }
        }
    }
}
