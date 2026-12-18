// Parse source into Roslyn operation trees using the installed Unity API.
// Never load project DLLs, run generators/analyzers, or emit example code.
using System.Text.Json;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Operations;

if (args.Length != 4) throw new ArgumentException("Usage: Usage <Unity Contents> <Playground Library/ScriptAssemblies> <input.json> <Unity version>");
var contents = Path.GetFullPath(args[0]);
var assemblyRoot = Path.GetFullPath(args[1]);
// Resolve both sets of references from the same installed Editor.
var scripting = Path.Combine(contents, "Resources/Scripting");
if (!Directory.Exists(Path.Combine(scripting, "Managed/UnityEngine"))) scripting = contents;
var engine = Path.Combine(scripting, "Managed/UnityEngine");
var standard = Path.Combine(scripting, "NetStandard");
var modules = Directory.GetFiles(engine, "UnityEngine.*Module.dll").Append(Path.Combine(engine, "UnityEngine.dll"));
string[] packages ={
    "UnityEngine.UI","UnityEngine.SpatialTracking","Unity.TextMeshPro","Unity.Mathematics","Unity.InputSystem","Unity.Cinemachine",
    "Unity.XR.Interaction.Toolkit","Unity.XR.CoreUtils","Unity.XR.Hands","Unity.XR.Management",
    "Unity.RenderPipelines.Core.Runtime","Unity.RenderPipelines.Universal.Runtime","Unity.RenderPipelines.Universal.2D.Runtime",
    "Unity.2D.Animation.Runtime","Unity.2D.Common.Runtime","Unity.2D.SpriteShape.Runtime","Unity.2D.Tilemap.Extras",
    "Unity.Collections","Unity.Burst","Unity.Animation.Rigging","Unity.Timeline","Unity.RenderPipelines.Core.Runtime.Shared",
    "Unity.RenderPipelines.Universal.Config.Runtime","Unity.RenderPipelines.GPUDriven.Runtime","Unity.RenderPipeline.Universal.ShaderLibrary"
};
var references = modules.Concat(packages.Select(x => Path.Combine(assemblyRoot, x + ".dll")).Where(File.Exists)).ToArray();
var names = references.Select(x => Path.GetFileNameWithoutExtension(x)).ToHashSet();
var platform = Directory.GetFiles(Path.Combine(standard, "compat/2.1.0/shims"), "*.dll", SearchOption.AllDirectories)
    .Append(Path.Combine(standard, "ref/2.1.0/netstandard.dll"));
var refs = references.Concat(platform).Distinct().OrderBy(p => p, StringComparer.Ordinal).Select(x => MetadataReference.CreateFromFile(x)).ToArray();
if (!names.Contains("UnityEngine.CoreModule") || !names.Contains("Unity.InputSystem") || !names.Contains("UnityEngine.UI"))
    throw new ArgumentException("Compile Playground once to install the UnityEngine, Input System and uGUI metadata.");
var release = System.Text.RegularExpressions.Regex.Match(args[3], @"^6000\.(\d{1,2})\.(\d+)[a-z]\d+$");
if (!release.Success) throw new ArgumentException("Expected a Unity 6 build number.");
var minor = int.Parse(release.Groups[1].Value);
var patch = int.Parse(release.Groups[2].Value);
var defines = new List<string>{"UNITY_6000",$"UNITY_6000_{minor}",$"UNITY_6000_{minor}_{patch}",
    "UNITY_5_3_OR_NEWER","UNITY_5_4_OR_NEWER","UNITY_5_5_OR_NEWER","UNITY_5_6_OR_NEWER","ENABLE_INPUT_SYSTEM","ENABLE_LEGACY_INPUT_MANAGER"};
for (int v = 0; v <= minor; v++) defines.Add($"UNITY_6000_{v}_OR_NEWER");
for (int year = 2017; year <= 2023; year++) for (int v = 1; v <= (year == 2023 ? 2 : year < 2021 ? 4 : 3); v++) defines.Add($"UNITY_{year}_{v}_OR_NEWER");
var parse = new CSharpParseOptions(LanguageVersion.CSharp9, preprocessorSymbols: defines);
var options = new CSharpCompilationOptions(OutputKind.DynamicallyLinkedLibrary, allowUnsafe: true, concurrentBuild: false);
var projects = JsonSerializer.Deserialize<Dictionary<string, string[][]>>(File.ReadAllText(args[2]))!;
Console.WriteLine(JsonSerializer.Serialize(new
{
    unity = args[3],
    runtime = Environment.Version.ToString(),
    roslyn = typeof(CSharpCompilation).Assembly.GetName().Version!.ToString(),
    packages = packages.Where(names.Contains).Order(StringComparer.Ordinal),
    modules = modules.Count()
}));
foreach (var (project, groups) in projects)
{
    var calls = new SortedDictionary<string, (int sites, int files)>(StringComparer.Ordinal);
    int files = 0, visited = 0, unknown = 0, invalid = 0, partial = 0, errors = 0;
    foreach (var group in groups)
    {
        var trees = group.Select(path => CSharpSyntaxTree.ParseText(File.ReadAllText(path), parse, path)).ToArray();
        var code = CSharpCompilation.Create("LocalInput", trees, refs, options);
        var badTrees = code.GetDiagnostics().Where(d => d.Severity == DiagnosticSeverity.Error).Select(d => d.Location.SourceTree).ToHashSet();
        files += trees.Length;
        foreach (var tree in trees)
        {
            if (badTrees.Contains(tree)) errors++;
            var model = code.GetSemanticModel(tree);
            var count = new Calls(names);
            foreach (var node in tree.GetRoot().DescendantNodes())
            {
                // Root blocks include lambdas, local functions and expressions.
                if (node is BaseMethodDeclarationSyntax or AccessorDeclarationSyntax ||
                    node is EqualsValueClauseSyntax { Parent: PropertyDeclarationSyntax } ||
                    node is EqualsValueClauseSyntax { Parent: VariableDeclaratorSyntax { Parent.Parent: BaseFieldDeclarationSyntax } } ||
                    node is ArrowExpressionClauseSyntax { Parent: PropertyDeclarationSyntax or IndexerDeclarationSyntax })
                {
                    var block = model.GetOperation(node);
                    if (block == null && node is ArrowExpressionClauseSyntax arrow) block = model.GetOperation(arrow.Expression);
                    count.Visit(block);
                }
            }
            if (count.Hits.Count != 0) visited++;
            if (count.Bad > 0) partial++;
            invalid += count.Bad; unknown += count.Unresolved;
            foreach (var (name, hits) in count.Hits)
            {
                var prior = calls.GetValueOrDefault(name);
                calls[name] = (prior.sites + hits, prior.files + 1);
            }
        }
    }
    var output = new { project, roots = groups.Length, files, visited, partial, invalid, unknown, errors, calls = calls.Select(p => new { member = p.Key, sites = p.Value.sites, files = p.Value.files }) };
    Console.WriteLine(JsonSerializer.Serialize(output));
    Console.Error.WriteLine($"{project} {files} files, {calls.Count} distinct Unity member names, {partial} files with invalid operations");
}
sealed class Calls(HashSet<string> names) : OperationWalker
{
    public readonly Dictionary<string, int> Hits = new();
    public int Bad, Unresolved;
    void Record(IMethodSymbol? value)
    {
        if (value == null) { Unresolved++; return; }
        var method = (value.ReducedFrom ?? value).OriginalDefinition;
        if (!names.Contains(method.ContainingAssembly?.Name ?? "") || method.DeclaredAccessibility == Accessibility.Private) return;
        var t = method.ContainingType;
        var key = t.MetadataName;
        while (t.ContainingType != null) { t = t.ContainingType; key = t.MetadataName + "+" + key; }
        string ns = t.ContainingNamespace.ToDisplayString();
        if (ns.Length != 0) key = ns + "." + key;
        if (key.StartsWith("UnityEngine.", StringComparison.Ordinal)) key = key[12..];
        string full = key + "." + method.MetadataName;
        Hits[full] = Hits.GetValueOrDefault(full) + 1;
    }
    public override void VisitInvalid(IInvalidOperation op) { Bad++; base.VisitInvalid(op); }
    public override void VisitInvocation(IInvocationOperation op) { Record(op.TargetMethod); base.VisitInvocation(op); }
    public override void VisitObjectCreation(IObjectCreationOperation op) { Record(op.Constructor); base.VisitObjectCreation(op); }
    public override void VisitMethodReference(IMethodReferenceOperation op) { Record(op.Method); base.VisitMethodReference(op); }
    public override void VisitEventAssignment(IEventAssignmentOperation op)
    {
        if (op.EventReference is IEventReferenceOperation e) Record(op.Adds ? e.Event.AddMethod : e.Event.RemoveMethod);
        base.VisitEventAssignment(op);
    }
    public override void VisitPropertyReference(IPropertyReferenceOperation op)
    {
        bool assignment = op.Parent is IAssignmentOperation assign && assign.Target == op;
        bool increment = op.Parent is IIncrementOrDecrementOperation;
        if (increment || assignment) Record(op.Property.SetMethod);
        if (!assignment || op.Parent is ICompoundAssignmentOperation or ICoalesceAssignmentOperation) Record(op.Property.GetMethod);
        base.VisitPropertyReference(op);
    }
    public override void VisitIncrementOrDecrement(IIncrementOrDecrementOperation op) { if (op.OperatorMethod != null) Record(op.OperatorMethod); base.VisitIncrementOrDecrement(op); }
    public override void VisitBinaryOperator(IBinaryOperation op) { if (op.OperatorMethod != null) Record(op.OperatorMethod); base.VisitBinaryOperator(op); }
    public override void VisitCompoundAssignment(ICompoundAssignmentOperation op) { if (op.OperatorMethod != null) Record(op.OperatorMethod); base.VisitCompoundAssignment(op); }
    public override void VisitUnaryOperator(IUnaryOperation op) { if (op.OperatorMethod != null) Record(op.OperatorMethod); base.VisitUnaryOperator(op); }
    public override void VisitConversion(IConversionOperation op) { if (op.OperatorMethod != null) Record(op.OperatorMethod); base.VisitConversion(op); }
}
