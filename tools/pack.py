"""Create reproducible Unity Package Manager .tgz files with all runtime subtrees."""
from pathlib import Path
import argparse
import gzip
import hashlib
import io
import json
import os
import tarfile

ROOT = Path(__file__).resolve().parents[1]
PACKAGES = ROOT / "Playground" / "Packages"
ORDER = ("bridge", "xr", "samples")
EXCLUDE = {".DS_Store", ".gitignore", ".npmignore"}
FORBIDDEN = {".mcp.json",".codex",".cursor",".claude",".clad","node_modules","Library","Cache","Builds","Temp","Local"}
REQUIRED = {
    "bridge":[
              "Editor/AttachmentProgram.cs","Editor/PanelGlyphs.cs","Editor/PropertyBindingCompiler.cs",
              "Editor/SurfaceProgram.cs","Runtime~/arCamera.js","Runtime~/arCameraImages.js","Runtime~/arenas.js",
              "Runtime~/cullingResults.js","Runtime~/lensCamera.js","Runtime~/lensMicrophone.js","Runtime~/listDrag.js",
              "Runtime~/mediaAccess.js","Runtime~/microphone.js","Runtime~/panelGroups.js","Runtime~/panelMenus.js",
              "Runtime~/panelPanes.js","Runtime~/panelTabs.js","Runtime~/propertyBindings.js","Runtime~/terrainPatches.js",
              "Runtime~/webCamTexture.js","Tests/Editor/AttachmentProgramChecks.cs","Tests/Editor/ManagedLaneChecks.cs",
              "Tests/Editor/ManagedMenuChecks.cs","Tests/Editor/SurfaceProgramChecks.cs",
              "Runtime~/articulationValues.js","Runtime~/articulations.js","Runtime~/panelQuery.js",
              "Runtime~/treeViews.js","Runtime~/panelColumns.js","Runtime~/particleFields.js",
              "Runtime~/controllerChannels.js","Runtime~/navQueries.js","Runtime~/animationJobs.js",
              "Runtime~/deviceLanguage.js","Native~/chain.inl","Native~/chain-actions.inl",
              "Native~/drive-sample.inl","Editor/FrameworkRecords.cs","Editor/GenericMethods.cs",
              "Editor/LensLambda.cs","Editor/LensLambdaValues.cs","Editor/LensSite.cs",
              "Editor/NavQueryCapture.cs","Editor/ReflectedSignatures.cs","Editor/XmlSerializers.cs",
              "Editor/ClipOrigins.cs","Editor/ContentPages.cs","Tools~/content.mjs","Tools~/frame-times.mjs","Editor/MeshResiduals.cs",
              "Editor/PassKernels.cs","Editor/LegacyInput.cs","Runtime~/legacyInput.js","Editor/GenericMotion.cs","Editor/SceneLoadCompiler.cs","Editor/SurfaceArchive.cs","Runtime~/contentPages.js",
              "Runtime~/meshResiduals.js","Runtime~/surfaceArchive.js",
              "Editor/JobKernels.cs","Editor/ReflectionCompiler.cs","Runtime~/calendars.js",
              "Runtime~/cubemaps.js","Runtime~/meshData.js","Runtime~/reflectionProbes.js",
              "Editor/PlayerImages.cs","Editor/InputProcessors.cs","Runtime~/actionJson.js","Runtime~/onScreen.js",
              "Runtime~/inputProcessors.js","Runtime~/inputComposites.js","Editor/InputComposites.cs","Runtime~/inputInteractions.js","Editor/InputInteractions.cs","Runtime~/inputUsers.js","Runtime~/jsonData.js","Runtime~/profiling.js",
              "Editor/ManagedGraph.cs","Editor/AnimatorBehaviours.cs","Runtime~/stateBehaviours.js","Runtime~/harmonics.js","Runtime~/surfaceEmission.js","Editor/AudioCompiler.cs","Editor/Collation.cs","Runtime~/pcm.js","Runtime~/soundstream.js","Runtime~/audioAnalysis.js",
              "Native~/build-audio.py","Native~/audio/CMakeLists.txt","Native~/audio/binding.cpp",
              "Native~/audio/encode.cpp","Native~/audio/playback.hpp","Native~/audio/playback-test.cpp",
              "Native~/audio/tests.cpp","Tools~/libogg-LICENSE.txt","Tools~/libvorbis-LICENSE.txt",
              "Native~/prebuilt/host/polysound","Native~/prebuilt/libpolyspecssound.so","Native~/prebuilt/libpolyspecssound.dylib",
              "Editor/SpriteAssets.cs","Runtime~/spriteAssets.js","Runtime~/spriteBlend.js","Runtime~/spriteStreams.js","Runtime~/textureAtlas.js",
              "Runtime~/imageConversion.js","Native~/build-images.py","Tools~/images-LICENSE.txt",
              "Native~/image/codec.cpp","Native~/image/codec.hpp","Native~/image/exr.cpp","Native~/image/CMakeLists.txt",
              "Native~/image/jpeg.cpp","Native~/image/jpeg_memory.c",
              "Native~/image/binding.cpp","Native~/image/sources.json","Native~/image/tests.cpp",
              "Native~/prebuilt/libpolyspecsimages.so","Native~/prebuilt/libpolyspecsimages.dylib",
              "Editor/ClothCompiler.cs","Runtime~/cloth.js","Tools~/nvcloth-LICENSE.txt",
              "Native~/build-cloth.py","Native~/cloth/CMakeLists.txt","Native~/cloth/HostPrecision.hpp","Native~/cloth/solver.hpp","Native~/cloth/solver.cpp",
              "Native~/cloth/binding.cpp","Native~/cloth/node.cpp","Native~/cloth/tests.cpp",
              "Native~/prebuilt/libpolyspecscloth.so","Native~/prebuilt/libpolyspecscloth.dylib",
              "Editor/HumanAnimationCompiler.cs","Runtime/HumanBodyReader.cs","Runtime~/humanMotion.js",
              "Editor/AddressCompiler.cs","Runtime~/addressables.js","Runtime~/resourceFiles.js","Runtime~/utf8.js",
              "Editor/WebCompiler.cs","Editor/MixerCompiler.cs","Runtime~/requests.js","Runtime~/lensRead.js","Runtime~/webAssets.js","Runtime~/scheduling.js","Runtime~/tasks.js","Runtime~/awaitables.js","Runtime~/typeInfo.js","Runtime~/memberInfo.js","Runtime~/textOps.js","Runtime~/exceptionFilters.js","Runtime~/workQueue.js","Runtime~/readback.js","Runtime~/apiUsage.js","Tools~/api-usage.mjs","Runtime~/volumes.js","Editor/VolumeCompiler.cs","Runtime~/bundles.js","Runtime~/bundleAssets.js","Runtime~/bundleData.js","Runtime~/bundleCache.js","Runtime~/archiveSchemas.js","Runtime~/serializedFile.js","Runtime~/unityArchive.js","Runtime~/hashes.js","Editor/ArchiveCompiler.cs","Editor/BundleLayouts.cs","Editor/BundleRoots.cs","Runtime~/fileStreams.js","Runtime~/textConversion.js","Runtime~/managedResources.js","Runtime~/memoryViews.js","Runtime~/pointers.js","Editor/UnsafeCompiler.cs","Runtime~/plugins.js","Editor/NativeImports.cs","Editor/MarshalCompiler.cs","Editor/NativeImportLayout.cs","Editor/NativePluginBuild.cs","Native~/plugins/bridge.hpp","Native~/plugins/tests.cpp","Native~/plugins/binding.cpp","Native~/plugins/CMakeLists.txt","Runtime~/groundFeet.js","Runtime~/spawn.js","Runtime~/scenePhysics.js","Runtime~/ordering.js","Editor/ArrayCompiler.cs","Runtime~/computeImages.js","Runtime~/computeStorage.js","Runtime~/compute.js","Editor/ComputeAssets.cs","Editor/ComputeCode.cs","Native~/build-archive.py","Native~/archive/binding.cpp","Native~/archive/codec.hpp","Native~/archive/tests.cpp","Native~/archive/node-driver.cpp","Native~/archive/CMakeLists.txt","Native~/prebuilt/libpolyspecsarchive.so","Native~/prebuilt/libpolyspecsarchive.dylib","Tools~/lz4-LICENSE.txt","Native~/build-compute.py","Native~/compute/probe.cpp","Native~/compute/compiler.cpp","Native~/compute/compute.hpp","Native~/compute/binding.cpp","Native~/compute/metal.mm","Native~/compute/vulkan.cpp","Native~/compute/CMakeLists.txt","Native~/prebuilt/libpolyspecscompute.so","Native~/prebuilt/libpolyspecscompute.dylib","Native~/prebuilt/host/polycompute","Tools~/dxc-headers-LICENSE.txt","Tools~/spirv-cross-LICENSE.txt","Runtime~/attachments.js","Runtime~/graphicsFormats.js","Runtime~/storageViews.js","Runtime~/pixelFormat.js","Runtime~/deflate.js","Runtime~/ribbonMesh.js","Runtime~/trails.js","Runtime~/worldText.js","Runtime~/regularExpressions.js","Runtime~/numbers.js","Runtime~/softInput.js","Runtime~/civilTime.js","Runtime~/muscles.js","Editor/AvatarCompiler.cs","Editor/MuscleCalibration.cs","Runtime~/comparisons.js","Editor/ComparisonCompiler.cs","Runtime~/valueContracts.js","Editor/ValueContracts.cs","Runtime~/sceneRandom.js","Runtime~/gaze.js","Runtime~/humanoidIK.js","Runtime~/deepLinks.js","Runtime~/fontEngine.js","Editor/FontCompiler.cs","Native~/build-text.py","Native~/text/CMakeLists.txt","Native~/text/tests.cpp","Native~/prebuilt/libpolyspecstext.so","Native~/prebuilt/libpolyspecstext.dylib","Tools~/freetype-LICENSE.txt","Tools~/harfbuzz-LICENSE.txt","Tools~/sheenbidi-LICENSE.txt","Native~/text/shape.hpp","Runtime~/textCore.js","Runtime~/textRuns.js","Runtime~/textEditing.js","Runtime~/canvasUpdates.js","Runtime~/decimal.js","Editor/CharacterData.cs","Runtime~/byteText.js","Runtime~/webValues.js","Runtime~/webForms.js","Runtime~/webHandlers.js","Tools~/http-adapter.mjs",
              "Runtime~/transformJobs.js","Runtime~/sounds.js",
              "Editor/PanelStyleCompiler.cs","Runtime~/panelStyles.js","Runtime~/panelMotion.js","Runtime~/panelTransitions.js","Runtime~/panelScrollers.js",
              "Runtime~/listViews.js","Runtime~/textFields.js","Editor/RendererFeatures.cs","Editor/PassColor.cs","Runtime~/rendererFeatures.js","Runtime~/renderGraph.js",
              "Editor/TerrainCompiler.cs","Editor/TerrainMaterials.cs","Runtime~/terrain.js","Runtime~/meshCooking.js",
              "Editor/EnvironmentCompiler.cs","Editor/LevelCompiler.cs","Runtime~/environment.js",
              "Runtime~/levels.js","Runtime~/gizmos.js","Runtime~/rectArrays.js","Runtime~/spans.js",
              "Editor/CameraCompiler.cs","Editor/ShaderCatalog.cs","Runtime/PolyImagePass.cs",
              "Runtime~/cameras.js","Runtime~/renderTargets.js","Runtime~/drawCommands.js",
              "Editor/LensBuild.cs", "Editor/ManagedCode.cs", "Editor/TaskCompiler.cs","Editor/ExceptionCompiler.cs","Editor/PixelCompiler.cs","Editor/PlayerAssetState.cs", "Editor/WorldTextCompiler.cs", "Editor/PlayerCode.cs", "Editor/RuntimeTypes.cs", "Editor/NativeCollections.cs", "Editor/NativeTables.cs", "Editor/FixedValues.cs", "Runtime~/buffers.js", "Runtime~/nativeTables.js", "Runtime~/graphicMeshes.js", "Runtime~/typography.js", "Editor/TypographyCompiler.cs", "Runtime~/raycasters.js", "Runtime~/fixedValues.js", "Runtime~/nativeSort.js", "Editor/Mathematics.cs", "Editor/NumericHashes.cs", "Runtime~/mathematics.js", "Runtime~/rotations.js", "Runtime~/affine.js", "Runtime~/mathRandom.js", "Runtime~/numericText.js", "Runtime~/numericHashes.js", "Editor/JobCompiler.cs", "Runtime~/jobs.js", "Runtime~/particleJobs.js", "Runtime/PolyVolume.cs", "Runtime~/bindings.json", "Runtime~/lens.js",
              "Lens~/PolySpecs.esproj", "Lens~/Assets/Stage.scene", "Lens~/Assets/Stage.scene.meta",
              "Native~/prebuilt/libpolyspecs.so", "Native~/prebuilt/libpolyspecs.dylib",
              "Editor/NavMeshCompiler.cs", "Runtime~/navAgents.js", "Runtime~/navmesh.js", "Runtime~/navTopology.js",
              "Runtime~/navBuilder.js", "Native~/build-navigation.py", "Native~/navigation/bake.cpp",
              "Native~/navigation/bake.hpp", "Native~/navigation/binding.cpp", "Native~/navigation/node.cpp",
              "Native~/navigation/CMakeLists.txt", "Native~/navigation/tests.cpp", "Tools~/recast-LICENSE.txt",
              "Native~/prebuilt/libpolyspecsnav.so", "Native~/prebuilt/libpolyspecsnav.dylib",
              "Native~/vehicle.inl", "Runtime~/wheels.js", "Runtime~/playerManager.js",
              "Native~/prebuilt/vehicles/libpolyspecs.so", "Native~/prebuilt/vehicles/libpolyspecs.dylib",
              "Native~/prebuilt/physx/libpolyspecs.so", "Native~/prebuilt/physx/libpolyspecs.dylib",
              "Native~/world.cpp", "Native~/world.hpp", "Native~/character.inl", "Native~/modify.inl", "Native~/joint.inl", "Native~/build-physics.py",
              "Native~/physx-sdk/CMakeLists.txt", "Native~/world-tests.cpp", "Native~/node-driver.cpp",
              "Tools~/physx-LICENSE.txt", "Tools~/sse2neon-LICENSE.txt", "Editor/Dynamics3D.cs", "Editor/Joints3D.cs", "Runtime~/world3D.js", "Runtime~/joints3D.js",
              "Tools~/verify.cjs", "Tools~/check-bridge.cjs", "Tools~/relay.cjs", "Tools~/ws-LICENSE.txt", "Tools~/lan.js",
              "Tools~/noble-ciphers-LICENSE.txt", "Tools~/noble-hashes-LICENSE.txt", "Runtime~/handshapes.js",
              "Runtime~/lines.js", "Runtime~/xrRig.js", "Runtime~/liveHands.js", "Runtime~/live.js", "Runtime~/liveKeyboard.js", "Editor/LiveKeyboard.cs",
              "Runtime/PolyScreen.cs", "Runtime~/touches.js", "Runtime~/touchActions.js",
              "Runtime~/persistent.js", "Runtime~/preferences.js",
              "Runtime~/guids.js", "Runtime~/arValues.js", "Runtime~/arRecords.js", "Runtime~/arTracking.js", "Runtime~/arPlanes.js",
              "Runtime~/spaceCoords.js", "Runtime~/lensPlanes.js", "Runtime~/arAnchors.js", "Runtime~/anchorIndex.js",
              "Runtime~/lensAnchors.js", "Runtime~/actionBindings.js", "Runtime~/inputPaths.js", "Editor/ControlPaths.cs", "Runtime~/rebinding.js", "Runtime~/players.js",
              "Runtime~/actionSetup.js", "Editor/LiveTouchscreen.cs",
              "Runtime~/painter.js", "Runtime~/panelEvents.js", "Runtime~/panelData.js",
              "Runtime~/panelNavigation.js", "Runtime~/panelWorld.js", "Runtime~/panelPointers.js", "Runtime~/panelViews.js",
              "Runtime~/particleLinks.js", "Runtime~/particleTriggers.js", "Runtime~/xrFilters.js",
              "Editor/ImageEffects.cs", "Runtime~/imageEffects.js",
              "Tools~/NotoEmoji.ttf", "Tools~/noto-emoji-LICENSE.txt",
              "Runtime~/playables.js", "Runtime~/clipPlayables.js", "Runtime~/directors.js",
              "Editor/DirectorCompiler.cs", "Editor/PlayableCompiler.cs", "Editor/PanelBindingCompiler.cs",
              "Editor/MeshSurfaces.cs", "Runtime~/meshSurfaces.js", "Runtime~/sweeps.js", "Tools~/box2d-LICENSE.txt",
              "Editor/PhysicsCore2D.cs","Editor/SampleExpressions.cs","Runtime~/spriteInstances.js","Runtime~/core2d.js","Runtime~/core2dPackets.js",
              "Runtime~/core2d-abi.json","Tools~/core2d-LICENSE.txt","Tools~/core2d-clipper-LICENSE.txt","Native~/build-core2d.py",
              "Native~/prebuilt/libpolyspecscore2d.so","Native~/prebuilt/libpolyspecscore2d.dylib",
              "Native~/core2d/CMakeLists.txt","Native~/core2d/access.c","Native~/core2d/driver.cpp","Native~/core2d/binding.cpp",
              "Native~/core2d/commands.hpp","Native~/core2d/core2d.cpp","Native~/core2d/core2d.hpp","Native~/core2d/tests.cpp",
              "Native~/core2d/destruction.inl","Native~/core2d/composition.inl","Native~/core2d/snapshot.inl","Native~/core2d/space.inl",
              "Native~/core2d/fluid.inl","Native~/core2d/notify.inl","Native~/core2d/mover.inl","Native~/core2d/packet.hpp",
              "Native~/core2d/pairs.h","Native~/core2d/pairs.inl",
              "Runtime~/planar.js","Tools~/planar-LICENSE.txt","Native~/build-planar.py",
              "Native~/planar/planar.cpp","Native~/planar/planar.hpp","Native~/planar/CMakeLists.txt",
              "Native~/planar/driver.cpp","Native~/planar/binding.cpp","Native~/planar/tests.cpp",
              "Native~/prebuilt/libpolyspecsplanar.so","Native~/prebuilt/libpolyspecsplanar.dylib",
              "Runtime~/bucketViews.js", "Runtime~/collectionOps.js", "Runtime~/bitStorage.js",
              "Editor/GeneratorCompiler.cs","Editor/PanelGridCompiler.cs","Editor/TypedElements.cs",
              "Editor/LocalizationCompiler.cs","Editor/PanelClips.cs","Editor/PanelDefaults.cs","Editor/PanelSurfaceCompiler.cs",
              "Runtime~/generators.js","Runtime~/localization.js","Runtime~/listControls.js","Runtime~/panelGrid.js",
              "Runtime~/panelClips.js","Runtime~/panelMeshes.js","Runtime~/panelSurfaces.js","Runtime~/panelRanges.js",
              "Tools~/pako-LICENSE.txt","Runtime~/compressionCore.js","Runtime~/compression.js",
              "Editor/AudioFilters.cs","Editor/InputLayoutMetadata.cs",
              "Runtime~/acoustics.js","Runtime~/audioFilters.js","Runtime~/inputLibrary.js",
              "Runtime~/handProvider.js","Runtime~/trackedDevices.js","Runtime~/meshAssembly.js","Runtime~/physicsCommands.js","Runtime~/immediatePhysics.js",
              "Runtime~/contactEvents.js","Runtime~/contactModify.js",
              "Runtime~/nativeStreams.js", "Runtime~/unsafeContainers.js", "Runtime~/nativeText.js",
              "Runtime~/dataStreams.js", "Runtime~/jobProducers.js", "Editor/BitStorage.cs",
              "Editor/CollectionOperations.cs", "Editor/DataStreams.cs", "Editor/NativeStreams.cs",
              "Editor/UnsafeContainers.cs",
              "Runtime~/boxCore.js", "Runtime~/queries2D.js", "Runtime~/joints2D.js", "Runtime~/shapes2D.js", "Runtime~/procedural.js", "Runtime~/skinSources.js", "Runtime~/colliderMeshes.js", "Editor/EditableMeshes.cs", "Runtime~/world2D.js", "Editor/Effectors.cs", "Runtime~/effectors2D.js", "Runtime~/imgui.js", "Editor/Joints.cs",
              "Runtime~/keyboard.js", "Runtime~/navigation.js", "Runtime~/textInput.js", "Runtime~/clipping.js", "Runtime~/scroll.js",
              "Editor/TilemapCompiler.cs", "Editor/VfxBaker.cs", "Editor/VfxRefraction.cs", "Runtime~/graphs.js", "Editor/SceneCatalog.cs", "Editor/VideoCompiler.cs",
              "Editor/LightCompiler.cs", "Editor/LightingCode.cs", "Runtime~/lights.js", "Runtime~/lightPass.js", "Runtime~/shadows.js", "Runtime~/turbulence.js",
              "Editor/PanelMaterials.cs", "Editor/PanelNodes.cs", "Editor/PanelShader.cs", "Editor/LensGraph.cs", "Runtime~/panelPass.js",
              "Runtime~/tileCollision.js", "Runtime~/contours.js", "Runtime~/composites.js", "Runtime~/tiles.js", "Runtime~/display.js", "Runtime~/spriteMasks.js",
              "Runtime~/locomotion.js", "Runtime~/comfort.js", "Runtime~/layout.js", "Runtime~/morphs.js", "Runtime~/video.js",
              "Editor/ParticleCompiler.cs", "Editor/ParticleModules.cs", "Editor/ParticleGeometry.cs",
              "Runtime~/particles.js", "Runtime~/particleApi.js", "Runtime~/particleModels.js", "Runtime~/particleContacts.js",
              "Runtime~/canvasMasks.js", "Runtime~/choices.js", "Runtime~/pictures.js", "Runtime~/forward.js", "Runtime~/materialOps.js", "Runtime~/canvasSpace.js", "Editor/SurfaceMaps.cs",
              "Editor/SurfacePass.cs", "Editor/SurfaceUpdates.cs", "Editor/ForwardLighting.cs", "Editor/MaterialVariants.cs",
              "Screen~/SceneColor.screenTexture", "Screen~/SceneColor.screenTexture.meta",
              "World~/Environment.worldmesh", "World~/Environment.worldmesh.meta",
              "Editor/OptimizedRigs.cs","Editor/SkinSources.cs","Editor/SurfaceNodes.cs",
              "Runtime~/xrManagers.js","Runtime~/xrUI.js","Runtime~/xrTargets.js",
              "Editor/FlowPlan.cs","Editor/BurstStorage.cs","Runtime~/sharedStorage.js",
              "Tests/Editor/LiveTextChecks.cs","Tests/Editor/ControlFlowChecks.cs","Tests/Editor/GridArithmeticChecks.cs","Tests/Editor/SharedStorageChecks.cs",
              "Tests/Editor/PolySpecs.Checks.Editor.asmdef", "Tests/Editor/ExportChecks.cs",
              "XR~/Tracking/HandLeft.handTracking3D", "XR~/Tracking/HandRight.handTracking3D"],
    "xr":["Runtime/SpecsHandSubsystem.cs","Runtime/SpecsInteractor.cs","Editor/HandsSimulatorWindow.cs","Editor/LiveVisualCompiler.cs","Editor/LiveKeyboardInput.cs","Editor/LocomotionCompiler.cs"],
    "samples":["Samples~/TideBell/TideBell.cs","Samples~/TideBell/Helm.cs","Samples~/TideBell/TableAnchor.cs",
              "Samples~/TideBell/BellCourse.cs","Samples~/TideBell/TideBellBuilder.cs","Samples~/TideBell/README.md",
              "Samples~/TideBell/PolySpecs.Arcade.TideBell.asmdef","Runtime/FerryDesk.cs","Runtime/FerryDesk/FerryDesk.uxml","Runtime/FerryDesk/Daylight.uss",
              "Runtime/FerryDesk/Dusk.uss","Editor/FerryDeskBuilder.cs","Editor/BreakwaterBuilder.cs","Editor/BreakwaterArt.cs","Editor/BreakwaterCoast.cs",
              "Editor/EchoBuilder.cs","Runtime/EchoKeys.cs","Editor/LightwellBuilder.cs","Runtime/Lightwell.cs",
              "Editor/ChimeBuilder.cs","Editor/PanelArt.cs","Runtime/WindChimes.cs",
              "Editor/StrideBuilder.cs","Editor/StrideMotion.cs","Editor/StrideShell.cs","Runtime/StrideDriver.cs","Runtime/StrideKey.cs","Runtime/StrideSync.cs",
              "Runtime/Breakwater.cs","Runtime/BreakwaterKey.cs","Editor/UpdraftArt.cs","Editor/UpdraftBuilder.cs","Runtime/Updraft.cs","Runtime/UpdraftControl.cs",
              "Editor/FieldBirds.cs","Editor/FieldNotesBuilder.cs","Runtime/FieldNotes.cs","Runtime/FieldSubject.cs",
               "Runtime/Glowbrook.cs", "Runtime/GlowStop.cs", "Editor/GlowbrookBuilder.cs", "Editor/BrookArt.cs",
               "Runtime/PocketRail.cs", "Editor/PocketRailBuilder.cs", "Editor/RailArt.cs",
               "Runtime/SkyDial.cs","Editor/SkyDialBuilder.cs","Runtime/Glasswing.cs","Editor/GlasswingBuilder.cs","Editor/GlasswingArt.cs",
               "Runtime/OrbitFoundry.cs", "Editor/ArcadeBuilder.cs", "Editor/GardenBuilder.cs","Editor/BeaconBuilder.cs","Runtime/BeaconAtlas.cs","Editor/PortBuilder.cs","Runtime/PortCargo.cs","Runtime/PortShift.cs","Runtime/DuskRally.cs","Editor/RallyBuilder.cs"]
}

def pack(key, target, versions):
    source = PACKAGES / ("com.polyspecs." + key)
    info = json.loads((source / "package.json").read_text())
    assert source.name == info["name"]
    for name,version in info.get("dependencies",{}).items():
        if name.startswith("com.polyspecs.") and versions.get(name)!=version:
            raise ValueError(f"Check dependency {name} in {source.name}")
    versions[source.name] = info["version"]
    path=target/(source.name+"-"+info["version"]+".tgz")
    data=io.BytesIO()
    with gzip.GzipFile(fileobj=data,mode="wb",mtime=0) as gz, tarfile.open(fileobj=gz,mode="w",format=tarfile.PAX_FORMAT) as tar:
        for f in sorted(source.rglob("*")):
            rel=f.relative_to(source)
            if f.name in EXCLUDE:continue
            if f.is_symlink() or FORBIDDEN.intersection(rel.parts) or f.suffix.lower() in {".pfx",".pem",".key",".spk",".log"}:
                raise ValueError(f"Check unexpected local file {rel}")
            if not f.is_file():continue
            if rel.parts[0] in ("Editor","Runtime") and f.suffix in (".cs",".asmdef") and not Path(str(f)+".meta").is_file():
                raise ValueError(f"Import in Unity to generate metadata for {rel}")
            content=f.read_bytes()
            item=tarfile.TarInfo("package/"+rel.as_posix())
            item.mode=0o755 if f.suffix==".sh" or rel.as_posix() in {"Native~/prebuilt/host/polycompute","Native~/prebuilt/host/polysound"} else 0o644
            item.size=len(content)
            tar.addfile(item,io.BytesIO(content))
    data.seek(0)
    with tarfile.open(fileobj=data,mode="r:gz") as check:
        for required in REQUIRED[key]:
            member=check.getmember("package/"+required)
            if required.startswith("Native~/prebuilt/host/") and member.mode!=0o755:
                raise ValueError("Missing execute permission in package for "+required)
    body=data.getvalue()
    path.write_bytes(body)
    return dict(name=source.name,version=info["version"],file=path.name,bytes=len(body),sha256=hashlib.sha256(body).hexdigest())

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output",type=Path,default=ROOT/"Builds"/"Unity")
    target=parser.parse_args().output.resolve()
    target.mkdir(parents=True,exist_ok=True)
    versions={}
    artifacts=[pack(key,target,versions) for key in ORDER]
    (target/"packages.json").write_text(json.dumps(artifacts,indent=2)+"\n")
    (target/"SHA256SUMS").write_text("".join(a["sha256"]+"  "+a["file"]+"\n" for a in artifacts))
    for a in artifacts: print(a["file"],a["bytes"],a["sha256"][:16])

if __name__=="__main__":main()
