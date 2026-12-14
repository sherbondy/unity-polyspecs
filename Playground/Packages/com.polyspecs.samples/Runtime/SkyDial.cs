using Unity.Properties;
using UnityEngine;
using UnityEngine.UIElements;

namespace PolySpecs.Arcade
{
    /// <summary>A two-pointer alignment game made with a code-only UIDocument.</summary>
    [DisallowMultipleComponent, RequireComponent(typeof(UIDocument))]
    public sealed class SkyDial : MonoBehaviour
    {
        // One source for the score and its visual indicators.
        public sealed class Flight
        {
            public float links;
            public string status;
        }

        static readonly Color Mint = new Color(.30f, .96f, .80f);
        static readonly Color Sun = new Color(1, .78f, .26f);
        static readonly Color Snow = new Color(.94f, .98f, 1);
        static readonly Color Grid = new Color(.36f, .55f, .70f);
        static readonly Color Ink = new Color(.035f, .063f, .126f);
        static readonly Color Ocean = new Color(.065f, .13f, .22f);
        static readonly Color Slate = new Color(.14f, .23f, .34f);

        public sealed class Dial : VisualElement
        {
            public float angle, goal;
            public int owner = -1;
            public int captures, canceled;
            public bool aligned => Mathf.Abs(Mathf.DeltaAngle(angle, goal)) <= 16;
            public bool locked;
            readonly Color ink;
            readonly Label label;
            int hover;
            float glow;
            static readonly Vector2 Center = new Vector2(182, 182);

            public Dial(string id, float x, Color tint)
            {
                ink = tint;
                name = id;
                focusable = true;
                Place(this, x, 100, 364, 364);
                label = Caption(this, "Reading", 99, 157, 166, 50, 35, Snow);
                generateVisualContent += Draw;
                RegisterCallback<PointerEnterEvent>(Enter);
                RegisterCallback<PointerLeaveEvent>(Leave);
                RegisterCallback<PointerDownEvent>(Begin);
                RegisterCallback<PointerMoveEvent>(Drag);
                RegisterCallback<PointerUpEvent>(End);
                RegisterCallback<PointerCancelEvent>(Cancel);
                RegisterCallback<PointerCaptureOutEvent>(Lost);
            }

            public void Tune(float start, float destination)
            {
                if (owner >= 0) this.ReleasePointer(owner);
                owner = -1;
                locked = false;
                angle = start;
                goal = destination;
                Readout();
            }

            void Enter(PointerEnterEvent evt) => hover++;
            void Leave(PointerLeaveEvent evt) => hover = Mathf.Max(hover - 1, 0);

            void Begin(PointerDownEvent evt)
            {
                if (locked || owner >= 0 || evt.button != 0) return;
                owner = evt.pointerId;
                captures++;
                this.CapturePointer(owner);
                Focus();
                Aim(evt.localPosition);
                evt.StopPropagation();
            }

            void Drag(PointerMoveEvent evt)
            {
                if (evt.pointerId == owner && !locked) Aim(evt.localPosition);
            }

            void End(PointerUpEvent evt)
            {
                if (evt.pointerId != owner) return;
                if (!locked) Aim(evt.localPosition);
                owner = -1;
                this.ReleasePointer(evt.pointerId);
                MarkDirtyRepaint();
            }

            void Cancel(PointerCancelEvent evt)
            {
                if (evt.pointerId != owner) return;
                canceled++;
                owner = -1;
                this.ReleasePointer(evt.pointerId);
                MarkDirtyRepaint();
            }

            void Lost(PointerCaptureOutEvent evt)
            {
                if (evt.pointerId == owner) owner = -1;
                MarkDirtyRepaint();
            }

            void Aim(Vector3 p)
            {
                float dx = p.x - Center.x, dy = p.y - Center.y;
                if (dx * dx + dy * dy < 28 * 28) return;
                angle = Mathf.Repeat(Mathf.Atan2(dy, dx) * Mathf.Rad2Deg, 360);
                Readout();
            }

            void Readout()
            {
                label.text = aligned ? "SYNC" : Mathf.RoundToInt(angle) % 360 + "°";
                label.style.color = aligned ? ink : Snow;
                MarkDirtyRepaint();
            }

            public void Animate(float dt)
            {
                float next = Mathf.MoveTowards(glow, owner >= 0 ? 1 : hover > 0 ? .48f : 0, dt * 6);
                if (next == glow) return;
                glow = next;
                MarkDirtyRepaint();
            }

            void Draw(MeshGenerationContext mesh)
            {
                var p = mesh.painter2D;
                bool match = aligned;
                var c = Center;
                Disk(p, c, 172, new Color(.068f, .122f, .20f));
                Arc(p, c, 171, 0, 360, 2.8f + 3 * glow, Color.Lerp(Grid, ink, .24f + glow * .76f));
                Arc(p, c, 164, -90, Mathf.Max(-89.9f, angle - 90), 2.2f, ink);
                Arc(p, c, 125, 0, 360, 1.8f, Grid);
                Arc(p, c, 81, 0, 360, 1.2f, Grid);
                p.BeginPath();
                for (int i = 0; i < 48; i++)
                {
                    var a = i * 7.5f;
                    p.MoveTo(Polar(c, i % 4 == 0 ? 129 : 139, a));
                    p.LineTo(Polar(c, 146, a));
                }
                p.lineWidth = 3;
                p.strokeColor = Grid;
                p.Stroke();

                // The target arc stays visible as the needle crosses it.
                Arc(p, c, 151, goal - 16, goal + 16, match ? 18 : 12, ink);
                Disk(p, Polar(c, 151, goal), 4, Snow);
                var tip = Polar(c, 123, angle);
                p.BeginPath();
                p.MoveTo(Polar(c, 56, angle - 10));
                p.LineTo(tip);
                p.LineTo(Polar(c, 56, angle + 10));
                p.ClosePath();
                p.fillColor = ink;
                p.Fill();
                Disk(p, tip, 13 + 4 * glow, ink);
                Disk(p, tip, 6, match ? Snow : Ocean);
                Disk(p, c, 64, Ink);
                Arc(p, c, 64, 0, 360, 2, match ? ink : Grid);
            }
        }

        [Range(.1f, 2)] public float settleSeconds = .42f;
        public int Score => (int)flight.links;
        public Dial Left { get; private set; }
        public Dial Right { get; private set; }
        public int Restarts { get; private set; }

        readonly Flight flight = new Flight();
        readonly float[] west = { 230, 35, 295 };
        readonly float[] east = { 313, 147, 204 };
        VisualElement stage, sky, bridge;
        Label message, legend;
        Button reset;
        float elapsed, fade;
        int resetHover;
        bool resetHeld;

        void OnEnable()
        {
            fade = 0;
            resetHover = 0;
            resetHeld = false;
            var root = GetComponent<UIDocument>().rootVisualElement;
            root.style.alignItems = Align.Center;
            root.style.justifyContent = Justify.Center;
            root.style.backgroundColor = Ink;
            stage = new VisualElement { name = "Observatory", dataSource = flight };
            stage.style.width = 960;
            stage.style.height = 600;
            root.Add(stage);
            sky = new VisualElement { name = "Night sky", pickingMode = PickingMode.Ignore };
            Place(sky, 0, 0, 960, 600);
            sky.generateVisualContent += Stars;
            stage.Add(sky);

            Caption(stage, "Title", 25, 16, 205, 52, 34, Snow).text = "SKY DIAL";
            Caption(stage, "Objective", 302, 22, 356, 43, 21, Snow).text = "ALIGN THE TWO SIGNALS";
            bridge = new VisualElement { name = "Link", pickingMode = PickingMode.Ignore };
            Place(bridge, 410, 246, 140, 72);
            bridge.generateVisualContent += Link;
            stage.Add(bridge);
            Left = new Dial("West", 62, Mint);
            Right = new Dial("East", 534, Sun);
            stage.Add(Left);
            stage.Add(Right);

            message = Caption(stage, "Hint", 40, 472, 880, 52, 25, Snow);
            message.SetBinding("text", ToTarget(nameof(Flight.status)));

            var progress = new ProgressBar { name = "Progress", highValue = 3, title = "" };
            Place(progress, 260, 544, 440, 14);
            progress.SetBinding("value", ToTarget(nameof(Flight.links)));
            stage.Add(progress);
            legend = Caption(stage, "Legend", 705, 530, 176, 40, 19, Mint);

            reset = new Button(Restart) { name = "Reset", text = "RESET" };
            Place(reset, 770, 15, 152, 58);
            reset.style.fontSize = 20;
            reset.style.color = Snow;
            reset.style.backgroundColor = Slate;
            reset.RegisterCallback<PointerEnterEvent>(evt => resetHover++);
            reset.RegisterCallback<PointerLeaveEvent>(evt => resetHover = Mathf.Max(0, resetHover - 1));
            reset.RegisterCallback<PointerDownEvent>(evt => resetHeld = true);
            reset.RegisterCallback<PointerUpEvent>(evt => resetHeld = false);
            reset.RegisterCallback<PointerCancelEvent>(evt => resetHeld = false);
            stage.Add(reset);
            Begin();
        }

        void OnDisable()
        {
            if (stage != null) stage.RemoveFromHierarchy();
            stage = null;
        }

        static DataBinding ToTarget(string path) => new DataBinding
        {
            bindingMode = BindingMode.ToTarget,
            dataSourcePath = new PropertyPath(path)
        };

        public void Restart()
        {
            Restarts++;
            resetHeld = false;
            Begin();
        }

        void Begin()
        {
            elapsed = 0;
            flight.links = 0;
            legend.text = "0 / 3 LINKS";
            flight.status = "Drag each needle into its bright arc";
            Left.Tune(28, west[0]);
            Right.Tune(152, east[0]);
            bridge.MarkDirtyRepaint();
        }

        void Update()
        {
            float dt = Mathf.Min(Time.unscaledDeltaTime, .1f);
            Left.Animate(dt);
            Right.Animate(dt);
            var next = Mathf.MoveTowards(fade, resetHeld ? 1 : resetHover > 0 ? .46f : 0, dt * 7);
            if (next != fade)
            {
                fade = next;
                reset.style.backgroundColor = Color.Lerp(Slate, Mint, fade);
                reset.style.color = Color.Lerp(Snow, Ink, fade);
            }
            if (Score == 3) return;
            bool both = Left.aligned && Right.aligned;
            float previous = elapsed;
            elapsed = both ? elapsed + dt : 0;
            if (elapsed != previous) bridge.MarkDirtyRepaint();
            if (both)
            {
                flight.status = "Hold the signal";
                if (elapsed >= settleSeconds)
                {
                    flight.links++;
                    legend.text = Score + " / 3 LINKS";
                    if (Score == 3)
                    {
                        flight.status = "All three links complete";
                        Left.locked = Right.locked = true;
                        return;
                    }
                    elapsed = 0;
                    flight.status = "Link " + Score + " complete. Find the next two arcs";
                    Left.Tune(Left.angle, west[Score]);
                    Right.Tune(Right.angle, east[Score]);
                }
            }
            else if (Left.aligned || Right.aligned) flight.status = "One in sync. Align the other needle";
            else flight.status = "Drag each needle into its bright arc";
        }

        static void Place(VisualElement e, float x, float y, float width, float height)
        {
            e.style.position = Position.Absolute;
            e.style.left = x;
            e.style.top = y;
            e.style.width = width;
            e.style.height = height;
        }

        static Label Caption(VisualElement parent, string name, int x, int y, int w, int h, int size, Color color)
        {
            var label = new Label { name = name, pickingMode = PickingMode.Ignore };
            Place(label, x, y, w, h);
            label.style.fontSize = size;
            label.style.color = color;
            label.style.unityTextAlign = TextAnchor.MiddleCenter;
            parent.Add(label);
            return label;
        }

        static Vector2 Polar(Vector2 center, float radius, float angle) =>
            center + new Vector2(Mathf.Cos(angle * Mathf.Deg2Rad), Mathf.Sin(angle * Mathf.Deg2Rad)) * radius;

        static void Disk(Painter2D p, Vector2 center, float radius, Color color)
        {
            p.BeginPath();
            p.Arc(center, radius, 0, 360);
            p.ClosePath();
            p.fillColor = color;
            p.Fill();
        }

        static void Arc(Painter2D p, Vector2 center, float r, float start, float end, float width, Color ink)
        {
            p.BeginPath();
            p.Arc(center, r, start, end);
            if (end - start >= 360) p.ClosePath();
            p.lineWidth = width;
            p.lineCap = LineCap.Round;
            p.strokeColor = ink;
            p.Stroke();
        }

        void Stars(MeshGenerationContext context)
        {
            var p = context.painter2D;
            p.BeginPath();
            for (int i = 1; i < 63; i++)
            {
                float x = (i * 89 + 37) % 936 + 12;
                float y = (i * 157 + 173) % 380 + 90;
                float r = i % 5 == 0 ? 3 : 1.5f;
                p.MoveTo(new Vector2(x, y - r));
                p.LineTo(new Vector2(x + r, y));
                p.LineTo(new Vector2(x, y + r));
                p.LineTo(new Vector2(x - r, y));
                p.ClosePath();
            }
            p.fillColor = new Color(.52f,.68f,.82f);
            p.Fill();
            p.BeginPath();
            p.MoveTo(new Vector2(42, 86));
            p.LineTo(new Vector2(918, 86));
            p.lineWidth = 1.5f;
            p.strokeColor = Grid;
            p.Stroke();
        }

        void Link(MeshGenerationContext context)
        {
            var p = context.painter2D;
            float fraction = Mathf.Clamp01(elapsed / settleSeconds);
            var tint = Color.Lerp(Grid, Mint, fraction);
            p.BeginPath();
            p.MoveTo(new Vector2(6, 36));
            p.BezierCurveTo(new Vector2(36, 36), new Vector2(46, 12), new Vector2(70, 36));
            p.BezierCurveTo(new Vector2(94, 60), new Vector2(104, 36), new Vector2(134, 36));
            p.lineWidth = 4;
            p.strokeColor = tint;
            p.Stroke();
            Disk(p, new Vector2(70, 36), 9 + 7 * fraction, tint);
        }
    }
}
