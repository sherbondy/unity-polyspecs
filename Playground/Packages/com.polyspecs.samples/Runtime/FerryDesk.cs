using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEngine.UIElements.Experimental;

namespace PolySpecs.Arcade
{
    /// <summary>Match a passenger, party size and departure to issue three ferry passes.</summary>
    [RequireComponent(typeof(UIDocument))]
    public sealed class FerryDesk : MonoBehaviour
    {
        [SerializeField] StyleSheet daylight;
        readonly string[] names = { "Mia", "Rio", "Sol" };
        readonly int[] destinations = { 1, 8, 13 };
        readonly int[] parties = { 2, 1, 3 };
        readonly List<string> departures = new List<string>();
        VisualElement root, chart;
        ListView routes;
        TextField passenger;
        IntegerField party;
        Label ticket, message, heading, selected;
        Button earlier, later, theme, board, reset;
        ValueAnimation<StyleValues> reveal;
        ScrollView schedule;

        /// <summary>Number of tickets issued on this shift.</summary>
        public int Score { get; private set; }
        /// <summary>True when all three bookings match their requests.</summary>
        public bool Complete => Score == names.Length;
        /// <summary>Number of shifts started after the initial one.</summary>
        public int Restarts { get; private set; }
        /// <summary>The optional light palette attached to this desk.</summary>
        public StyleSheet Daylight { get => daylight; set => daylight = value; }

        void OnEnable()
        {
            departures.Clear();
            Score = 0;
            root = GetComponent<UIDocument>().rootVisualElement.Q("Desk");
            chart = root.Q("Harbor");
            chart.generateVisualContent += Harbor;
            heading = root.Q<Label>("Heading");
            ticket = root.Q<Label>("Request");
            message = root.Q<Label>("Message");
            selected = root.Q<Label>("Selected");
            passenger = root.Q<TextField>("Passenger");
            party = root.Q<IntegerField>("Party");
            routes = root.Q<ListView>("Routes");
            earlier = root.Q<Button>("Earlier");
            later = root.Q<Button>("Later");
            board = root.Q<Button>("Issue");
            theme = root.Q<Button>("Theme");
            var stops = new[] { "Aster", "Cedar", "Gull", "Reef", "Iris", "Luna" };
            for (int i = 0; i < 24; ++i)
            {
                int hour = 8 + i / 2;
                string time = (hour < 10 ? "0" : "") + hour + (i % 2 == 0 ? ":00" : ":30");
                departures.Add(time + "     " + stops[i % stops.Length]);
            }
            routes.makeItem = MakeLine;
            routes.bindItem = BindLine;
            routes.itemsSource = departures;
            routes.selectionChanged += SelectRoute;
            schedule = routes.Q<ScrollView>();
            schedule.verticalPageSize = routes.fixedItemHeight;
            schedule.verticalScroller.valueChanged += UpdatePaging;
            earlier.clicked += Earlier;
            later.clicked += Later;
            board.clicked += Issue;
            theme.clicked += SwitchTheme;
            theme.SetEnabled(daylight != null);
            reset = root.Q<Button>("Reset");
            reset.clicked += Restart;
            passenger.maxLength = 8;
            passenger.textEdition.placeholder = "Name";
            passenger.RegisterValueChangedCallback(NameChanged);
            party.RegisterValueChangedCallback(SeatsChanged);
            Begin();
        }

        void NameChanged(ChangeEvent<string> e) => UpdateButton();
        void SeatsChanged(ChangeEvent<int> e) => UpdateButton();

        void OnDisable()
        {
            if (root == null) return;
            if (reveal != null) { reveal.Recycle(); reveal = null; }
            schedule.verticalScroller.valueChanged -= UpdatePaging;
            routes.selectionChanged -= SelectRoute;
            routes.itemsSource = null;
            earlier.clicked -= Earlier;
            later.clicked -= Later;
            board.clicked -= Issue;
            reset.clicked -= Restart;
            theme.clicked -= SwitchTheme;
            passenger.UnregisterValueChangedCallback(NameChanged);
            party.UnregisterValueChangedCallback(SeatsChanged);
            chart.generateVisualContent -= Harbor;
            if (daylight != null) root.styleSheets.Remove(daylight);
            theme.text = "Day";
            root = null;
        }

        VisualElement MakeLine()
        {
            var line = new Label();
            line.AddToClassList("route");
            return line;
        }

        void BindLine(VisualElement line, int index)
        {
            ((Label)line).text = departures[index];
        }

        void SelectRoute(IEnumerable<object> items)
        {
            selected.text = routes.selectedIndex < 0 ? "Pick a sailing" : (string)routes.selectedItem;
            UpdateButton();
        }

        void SwitchTheme()
        {
            var sheets = root.styleSheets;
            if (sheets.Contains(daylight)) sheets.Remove(daylight);
            else sheets.Add(daylight);
            chart.MarkDirtyRepaint();
            theme.text = sheets.Contains(daylight) ? "Night" : "Day";
        }

        // Three ports fill as the shift advances. The boat and wake are
        // vector paths, so the sample has no texture dependency.
        void Harbor(MeshGenerationContext context)
        {
            var p = context.painter2D;
            bool light = daylight != null && root.styleSheets.Contains(daylight);
            var sea = light ? new Color(.08f, .29f, .34f) : new Color(.52f, .78f, .86f);
            var shine = light ? new Color(.04f, .41f, .39f) : new Color(.47f, .94f, .77f);
            var sun = light ? new Color(.94f, .51f, .08f) : new Color(1, .81f, .37f);
            p.BeginPath();
            p.MoveTo(new Vector2(24, 57));
            p.LineTo(new Vector2(351, 57));
            p.strokeColor = sea;
            p.lineWidth = 2;
            p.Stroke();
            for (int i = 0; i < 3; ++i)
            {
                p.BeginPath();
                p.Arc(new Vector2(24 + 109 * i, 57), i < Score ? 7 : 5, 0, 360);
                p.ClosePath();
                p.fillColor = i < Score ? shine : sea;
                p.Fill();
            }
            p.BeginPath();
            p.Arc(new Vector2(351, 57), 7, 0, 360);
            p.ClosePath();
            p.fillColor = sun;
            p.Fill();
            int x = 24 + 109 * Score;
            p.BeginPath();
            p.MoveTo(new Vector2(x - 23, 35));
            p.LineTo(new Vector2(x + 23, 35));
            p.LineTo(new Vector2(x + 13, 45));
            p.LineTo(new Vector2(x - 14, 45));
            p.ClosePath();
            p.fillColor = shine;
            p.Fill();
            p.BeginPath();
            p.MoveTo(new Vector2(x - 2, 6));
            p.LineTo(new Vector2(x - 2, 31));
            p.LineTo(new Vector2(x - 19, 31));
            p.ClosePath();
            p.fillColor = sea;
            p.Fill();
            p.BeginPath();
            p.MoveTo(new Vector2(x + 2, 13));
            p.LineTo(new Vector2(x + 16, 31));
            p.LineTo(new Vector2(x + 2, 31));
            p.ClosePath();
            p.fillColor = sun;
            p.Fill();
        }

        void UpdatePaging(float offset)
        {
            earlier.SetEnabled(!Complete && offset > .01f);
            later.SetEnabled(!Complete && offset < schedule.verticalScroller.highValue - .01f);
        }

        void Earlier() => schedule.verticalScroller.ScrollPageUp(5);
        void Later() => schedule.verticalScroller.ScrollPageDown(5);

        void UpdateButton()
        {
            board.SetEnabled(Complete || (routes.selectedIndex >= 0 && party.value > 0 &&
                !string.IsNullOrWhiteSpace(passenger.value)));
        }

        void Status(string text, bool success)
        {
            message.text = text;
            message.EnableInClassList("reserved", success);
            if (reveal != null) reveal.Recycle();
            reveal = message.experimental.animation.Start(new StyleValues { opacity = 0f },
                new StyleValues { opacity = 1f }, 240).Ease(Easing.OutQuad).KeepAlive();
        }

        void Begin()
        {
            chart.MarkDirtyRepaint();
            heading.text = "Booking " + (Score + 1) + " of 3";
            ticket.text = names[Score] + "   /   " + parties[Score] + (parties[Score] == 1 ? " seat   /   " : " seats   /   ") + departures[destinations[Score]];
            routes.ClearSelection();
            selected.text = "Pick a sailing";
            passenger.SetValueWithoutNotify("");
            party.SetValueWithoutNotify(1);
            board.text = "Issue pass";
            routes.SetEnabled(true);
            passenger.SetEnabled(true);
            party.SetEnabled(true);
            if (Score == 0)
            {
                schedule.scrollOffset = Vector2.zero;
                earlier.SetEnabled(false);
                later.SetEnabled(true);
            }
            else UpdatePaging(schedule.scrollOffset.y);
            UpdateButton();
            Status(Score == 0 ? "Match the request above" : "Pass issued   /   Find the next boat", Score != 0);
        }

        void Issue()
        {
            if (Complete) { Restart(); return; }
            if (passenger.value.Trim().ToLower() != names[Score].ToLower()) { Status("Check the name", false); return; }
            if (party.value != parties[Score]) { Status("Check the party size", false); return; }
            if (routes.selectedIndex != destinations[Score]) { Status("Check the time and stop", false); return; }
            ++Score;
            if (!Complete) { Begin(); return; }
            chart.MarkDirtyRepaint();
            heading.text = "Shift complete";
            ticket.text = "3 of 3 passes issued";
            Status("All aboard", true);
            board.text = "New shift";
            routes.SetEnabled(false);
            earlier.SetEnabled(false);
            later.SetEnabled(false);
            passenger.SetEnabled(false);
            party.SetEnabled(false);
        }

        /// <summary>Clear the form, return to the first sailing and start a shift.</summary>
        public void Restart()
        {
            ++Restarts;
            Score = 0;
            Begin();
        }
    }
}
