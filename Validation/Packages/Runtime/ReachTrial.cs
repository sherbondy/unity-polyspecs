using UnityEngine;
using RootMotion.FinalIK;

public sealed class ReachTrial : PackageTrial
{
    public Transform[] left, right;
    public Transform cursor;
    IKSolverFABRIK forward;
    IKSolverCCD iterative;
    int steps;
    void Start()
    {
        forward = new IKSolverFABRIK();
        iterative = new IKSolverCCD();
        Check(forward.SetChain(left, transform), "FABRIK setup");
        Check(iterative.SetChain(right, transform), "CCD setup");
        forward.maxIterations = iterative.maxIterations = 16;
        forward.tolerance = iterative.tolerance = .00001f;
    }
    void Measure(IKSolverHeuristic solver, Transform[] chain, Vector3 target, float weight)
    {
        solver.SetIKPositionWeight(weight);
        solver.SetIKPosition(target);
        solver.Update();
        Check(solver.initiated && solver.GetIKPositionWeight() == weight, "solver state");
        Position(solver.GetIKPosition());
        for (int i = 0; i < chain.Length; i++)
        {
            Position(chain[i].position);
            Position(chain[i].up);
            if (i > 0) Check(Mathf.Abs(Vector3.Distance(chain[i - 1].position, chain[i].position) - .12f) < .0001f, "link length");
        }
        float error = Vector3.Distance(chain[chain.Length - 1].position, target);
        Record(error);
        if (steps >= 12 && steps < 26) Check(error < .012f, "reachable target");
    }
    void LateUpdate()
    {
        if (complete) return;
        float t = steps * .13f;
        var target = new Vector3(.051f * Mathf.Sin(t), .28f + .036f * Mathf.Cos(t),
            steps >= 26 && steps < 32 ? .7f : .083f * Mathf.Cos(t * .7f));
        cursor.localPosition = target;
        float weight = steps < 8 ? steps / 8f : 1;
        Measure(forward, left, left[0].position + target, weight);
        Measure(iterative, right, right[0].position + target, weight);
        if (++steps >= 40) Finish();
    }
}
