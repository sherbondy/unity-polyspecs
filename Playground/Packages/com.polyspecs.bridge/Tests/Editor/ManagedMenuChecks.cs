#if UNITY_6000_7_OR_NEWER
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;
using UnityEngine.UIElements;

namespace PolySpecs.Checks.Editor
{
    public sealed class ManagedMenuChecks
    {
        sealed class Display : ContextualMenuManager
        {
            public override void DisplayMenuIfEventMatches(EventBase trigger, IEventHandler target)
            {
                DisplayMenu(trigger, target);
            }

            protected override void DoDisplayMenu(DropdownMenu menu, EventBase trigger)
            {
                foreach (var item in menu.MenuItems())
                    if (item is DropdownMenuAction action) action.Execute();
            }
        }

        static int accepted;
        static void Build(ContextualMenuPopulateEvent e)
        {
            if (e.triggerEvent is MouseDownEvent)
                e.menu.AppendAction("Open", action => accepted += (int)action.eventInfo.mousePosition.x);
        }

        static void Context(VisualElement owner)
        {
            var handler = new ContextualMenuManipulator(Build);
            owner.AddManipulator(handler);
            using (var mouse = MouseDownEvent.GetPooled(new Vector2(32, 45), 1, 1, Vector2.zero, EventModifiers.Shift))
                new Display().DisplayMenu(mouse, owner);
            owner.RemoveManipulator(handler);
        }

        static void Show(VisualElement owner)
        {
            var menu = new GenericDropdownMenu();
            menu.AddItem("Open", false, () => accepted++);
            menu.AddSeparator("");
            menu.AddDisabledItem("Close", false);
            menu.DropDown(owner.worldBound, owner, DropdownMenuSizeMode.Auto);
        }

        static ScriptCompiler Translate(string name)
        {
            var report = new BuildReport();
            var compiler = new ScriptCompiler(report);
            compiler.Register(typeof(ManagedMenuChecks));
            compiler.Register(typeof(Display));
            compiler.RegisterCallback(typeof(ManagedMenuChecks).GetMethod(name, BindingFlags.NonPublic | BindingFlags.Static));
            var code = compiler.Compile();
            Assert.IsFalse(report.issues.Any(issue => issue.severity == "error"),
                string.Join("\n", report.issues.Select(issue => issue.message)));
            StringAssert.Contains("R.toolkit.menuHost(", code);
            Assert.IsTrue(compiler.UsesToolkit && compiler.UsesPanelMenus && compiler.UsesStyleSheets);
            return compiler;
        }

        [Test]
        public void ManagedGenericMenuLinksTheInputAndLayoutItUses()
        {
            var compiler = Translate(nameof(Show));
            Assert.IsTrue(compiler.UsesPanelNavigation);
            Assert.IsTrue(compiler.UsesPanelSurfaces);
        }

        [Test]
        public void ContextEventRetainsPostDispatchAndUxmlCastTargets()
        {
            var compiler = Translate(nameof(Context));
            Assert.IsTrue(compiler.UsesPanelPointers);
            Assert.IsNotNull(compiler.types["$eventEnd"]?["UIElements.ContextualMenuPopulateEvent"]);
            Assert.IsTrue(compiler.types["$assign"]?["UIElements.Button"]?.Any(item => (string)item == "UIElements.VisualElement") == true);
        }
    }
}
#endif
