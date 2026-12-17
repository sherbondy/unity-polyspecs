using System;
using UnityEngine;

public sealed class ExtentTrial : MonoBehaviour
{
    public Renderer model;
    public int checks;
    public string summary;

    void Check(bool ok)
    {
        if (!ok) throw new InvalidOperationException("Renderer bounds step " + checks);
        ++checks;
    }

    void Near(Vector3 a, Vector3 b) => Check((a - b).sqrMagnitude < .000001f);

    public void Evaluate()
    {
        var t = model.transform;
        var parent = t.parent;
        var root = Vector3.zero;
        var unit = Vector3.one;
        Check(model.renderingLayerMask == 0x80000003u);
        model.renderingLayerMask = 0x40000000u;
        Check(model.renderingLayerMask == 0x40000000u);
        Near(model.bounds.center, root);
        Near(model.bounds.extents, unit * .5f);

        parent.localScale = new Vector3(2, 3, -4);
        t.localRotation = Quaternion.Euler(0, 45, 0);
        var radius = new Vector3(Mathf.Sqrt(2), 1.5f, Mathf.Sqrt(8));
        Near(model.bounds.extents, radius);
        var point = new Vector3(.5f, 0, 1);
        var expected = new Vector3(1.5f * Mathf.Sqrt(2), 0, -Mathf.Sqrt(2));
        var local = new Bounds(point, new Vector3(1, 2, 3));
        model.localBounds = local;
        Near(model.localToWorldMatrix.MultiplyPoint3x4(point), expected);
        Near(model.worldToLocalMatrix.MultiplyPoint3x4(expected), point);
        Near(model.bounds.center, expected);
        Near(model.bounds.extents, 2 * radius);
        Near(model.bounds.min, expected - 2 * radius);

        var value = model.bounds;
        value.center = Vector3.up;
        Near(model.bounds.center, expected);
        model.bounds = new Bounds(unit, unit);
        Near(model.bounds.center, unit);
        Near(model.localBounds.center, point);
        var offset = new Vector3(2, -3, .5f);
        parent.position = offset;
        Near(model.bounds.center, unit);
        model.localBounds = new Bounds(root, 2 * unit);
        Near(model.bounds.extents, unit * .5f);
        Near(model.localBounds.extents, unit);
        model.ResetBounds();
        Near(model.bounds.center, offset);
        Near(model.bounds.extents, radius * 2);
        model.ResetLocalBounds();
        Near(model.bounds.extents, radius);
        model.bounds = new Bounds(root, 5 * unit);
        model.localBounds = local;
        model.ResetLocalBounds();
        Near(model.bounds.size, unit * 5);
        Near(model.localBounds.size, unit);
        model.ResetBounds();
        model.enabled = false;
        Near(model.bounds.extents, radius);
        model.enabled = true;
        parent.localScale = unit;
        t.localRotation = Quaternion.identity;
        Near(model.bounds.center, offset);
        Near(model.bounds.size, unit);
        t.localPosition = Vector3.up;
        Near(model.bounds.center, offset + Vector3.up);
        Near(model.bounds.max, offset + Vector3.up + .5f * unit);
        summary = "Extent PASS";
    }

    void Start() => Evaluate();
}
