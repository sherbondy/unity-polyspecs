using Bagel;
using UnityEngine;
using Unity.Properties;
using UnityEngine.UIElements;

namespace PolySpecs.Lab
{
    // Exercise external controls unchanged on a panel constructed by C#.
    public sealed class PanelInkDriver : MonoBehaviour
    {
        public sealed class Sample
        {
            public int offset;
        }
        public sealed class Samples
        {
            public Sample[] series;
        }
        private Sample current;
        public int resolved;
        public PerfGraph graph;
        public VisualElement shape;
        public int phase, paints, cursor;
        public float lastWidth;

        public void Start()
        {
            var root = GetComponent<UIDocument>().rootVisualElement;
            root.style.backgroundColor = new Color(.026f, .052f, .097f);
            graph = new PerfGraph { name = "Frame graph" };
            shape = new VisualElement { name = "Orbit" };
            Place(graph, 60, 312, 840, 184);
            Place(shape, 60, 36, 840, 246);
            graph.style.backgroundColor = new Color(.058f, .094f, .154f);
            shape.generateVisualContent += Paint;
            root.Add(graph);
            root.Add(shape);
            var source = new Samples { series = new[] { new Sample { offset = 4 }, new Sample { offset = 1 } } };
            root.dataSource = source;
            graph.dataSourcePath = new PropertyPath("series[1]");
            if (DataSourceUtility.TryResolve<Samples>(root, out var direct) && direct == source) resolved++;
            if (DataSourceUtility.TryResolve(graph, out current) && current == source.series[1]) resolved++;
            for (int i = 0; i < 120; i++) Next();
        }

        static void Place(VisualElement e, float x, float y, float w, float h)
        {
            e.style.position = Position.Absolute;
            e.style.left = x;
            e.style.top = y;
            e.style.width = w;
            e.style.height = h;
        }

        void Next()
        {
            cursor += current.offset;
            graph.Push((cursor % 13 == 0 ? 36 : cursor % 3 == 0 ? 20 : 9) + cursor % 8);
        }

        public void Update()
        {
            phase++;
            if (phase == 6) graph.ClearSamples();
            else if (phase > 6 && phase <= 132) Next();
            if (phase == 14) shape.style.opacity = .8f;
            if (phase == 20) shape.style.width = 810;
            if (phase == 28) shape.MarkDirtyRepaint();
            if (phase == 34) shape.generateVisualContent -= Paint;
            if (phase == 40) shape.generateVisualContent += Paint;
            if (phase == 46) shape.RemoveFromHierarchy();
            if (phase == 50) graph.parent.Add(shape);
            if (phase == 56)
            {
                shape.style.opacity = 1;
                shape.style.width = 840;
            }
        }

        void Paint(MeshGenerationContext context)
        {
            paints++;
            var r = shape.contentRect;
            lastWidth = r.width;
            var p = context.painter2D;
            var ink = new Color(.53f, .93f, 1);
            PainterShapes.RoundedRect(p, new Rect(4, 4, r.width - 8, r.height - 8), 36);
            PainterShapes.FillAndStroke(p, new Color(.075f, .136f, .227f), ink, 2);
            PainterShapes.Star(p, new Vector2(132, 122), 90, 42, 6);
            PainterShapes.FillAndStroke(p, new Color(1, .74f, .24f), Color.white, 3);
            PainterShapes.Ellipse(p, new Vector2(r.center.x, 122), new Vector2(115, 75));
            PainterShapes.FillAndStroke(p, new Color(.49f, .38f, .95f), Color.white, 3);
            PainterShapes.Circle(p, new Vector2(r.width - 132, 122), 84);
            PainterShapes.FillAndStroke(p, new Color(.16f, .79f, .59f), Color.white, 3);
        }
    }
}
