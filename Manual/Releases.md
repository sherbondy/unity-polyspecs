# Release notes

## 0.1.0 · Developer preview

The first PolySpecs kit includes three Unity packages, a Lens Studio runtime, native helpers for device and simulator and seven editable sample scenes. The supported workflow targets Unity 6000.2.6f2, XR Interaction Toolkit 3.7, XR Hands 1.10, Lens Studio 5.25.2 and SPECS 27.

### Hand interaction

- Added measured finger markers, near and far indicators, hover and press animations, a pinch reticle and skeletons with estimated-joint colors.
- Corrected camera-relative hand placement. One world-to-volume conversion now handles attachment poses. Native world-space aim rays use the same volume transform.
- Improved the right-hand V sign in Orbit Foundry. It accepts fingers bent at the knuckles and tolerates short tracking interruptions.
- Added stock XR Poke Interactor support for the Hand Lab controls, with per-hand **UI Interaction**, contact timing and filtered 3D buttons.

### Play to Lens

The live player renders pointer and skeleton visuals locally. The Unity panel counts Lens Studio previews separately from physical SPECS and reports when a device mounts a snapshot. A dedicated encrypted WSS tunnel option is available for development networks where direct connections fail.

### Builds

The default budget is 23 MB. Standalone builds check final package bytes and the embedded signature. The 25,000,000-byte limit is enforced even when the configured budget is larger. Large projects can fail the size check.

### Before upgrading

Use the three package tarballs from one kit. Keep existing projects under version control. Stop any running live session, forget the old keys, update the packages and rebuild the host. New editor tooling or visuals may require regenerating a sample in a fresh folder. Preserve any changes to the existing scene.

Review [supported features](Compatibility.md), [device observations](../Validation/device.md) and [build guidance](Build.md) before using this preview for a production project.
