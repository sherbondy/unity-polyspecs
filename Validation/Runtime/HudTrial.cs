using System;
using UnityEngine;
public sealed class HudTrial : MonoBehaviour
{
    public int checks;
    public string summary;
    GUISkin panel;
    void Check(bool ok)
    {
        if (!ok)
            throw new InvalidOperationException("HUD check " + checks);
        checks++;
    }
    void Start()
    {
        var args = Environment.GetCommandLineArgs();
        Check(args.Length == 4 && args[0] == Application.identifier);
        Check(args[1] == "-stage" && args[2] == "The Bay" && args[3] == "");
        args[1] = "changed";
        Check(Environment.GetCommandLineArgs()[1] == "-stage");
        Check(Environment.CommandLine.Contains("\"The Bay\""));
        panel = ScriptableObject.CreateInstance<GUISkin>();
        Check(panel.window.name == "window" && panel.settings.cursorColor == Color.white);
        panel.window = new GUIStyle(panel.label) { name = "Copied" };
        Check(panel.window == panel.FindStyle("Window") && panel.FindStyle("Copied") == null);
        var title = new GUIStyle(panel.window) { name = "Title", fontSize = 16, alignment = TextAnchor.UpperLeft };
        panel.customStyles = new[] { title };
        Check(panel.FindStyle("title") == title && panel.GetStyle("TITLE") == title);
        int count = 0;
        foreach (GUIStyle style in panel)
            if (style == title)
                count++;
        Check(count == 1);
        panel.settings.cursorColor = Color.magenta;
        Check(panel.settings.cursorColor == Color.magenta);
        title.padding = new RectOffset(8, 8, 4, 4);
        Check(title.padding.horizontal == 16);
        var content = new GUIContent(args[2]);
        var area = new Rect(2, 3, 200, 90);
        var p = title.GetCursorPixelPosition(area, content, 3);
        Check(title.GetCursorStringIndex(area, content, p) == 3);
        Check(title.CalcSize(content).x > 18);
        title.wordWrap = true;
        title.CalcMinMaxWidth(content, out var min, out var max);
        Check(max > min && title.isHeightDependantOnWidth);
        Check(title.CalcHeight(content, 40) > title.CalcHeight(content, 100));
    }
    void OnGUI()
    {
        GUI.skin = panel;
        GUI.Label(new Rect(2, 3, 200, 90), "The Bay", "Title");
        GUI.Box(new Rect(2, 100, 200, 50), "Window", panel.window);
        if (summary == null)
        {
            Check(GUI.skin.window == panel.window);
            GUI.skin = null;
            Check(GUI.skin != panel);
            summary = "Ready";
        }
    }
}
