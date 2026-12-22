// Optional Package Manager imports have their own setup and proof.
export const tabletop={
    slug:'tide-bell',path:'/tabletop/',name:'Tide Bell',area:'AR',accent:'#82efc7',
    summary:'Steer to three bells, then anchor the game to a table. Requires the optional AR Foundation sample.',
    focus:'AR Foundation, plane boundary, persistent anchor, hand rays, practice board',
    unity:'tide-unity.png',lens:'tide-lens.jpg',api:['ARPlaneManager','ARRaycastManager','ARAnchorManager']
};
export const samples = [
    {
        slug:'orbit-foundry',type:'OrbitFoundry',name:'Orbit Foundry',area:'Interaction',accent:'#ffca63',
        summary:'Move three planets into orbit with a pinch, a ray or two hands.',
        focus:'XRI grabs, sockets and gestures',unity:'orbit-unity.png',lens:'orbit-start.jpg',extra:'orbit-focus.jpg',
        intro:'The three planets use grab interactables. Their matching rings are XRI sockets. The gold planet goes in the middle, blue on the right and coral on the left.',
        steps:['Aim at a planet. Check that the reticle follows the target and the beam starts between the thumb and index tips.','Pinch, pull the planet into a matching ring and release. Try a different ring first to see the rejected placement.','Use a second hand on a held planet to test scale and rotation. Repeat with all three colors. Look for “System in balance”.','Point at Show paths and pinch, or touch it with one index finger. A right-hand V toggles the same guides. Open your hand before the next V.'],
        experiment:'In Play Mode, disable the right pointer and finish the game with the left. Cancel tracking during a grab and confirm the item releases. Test Reset after the third dock with both direct touch and a far pinch.',
        code:'The right-hand gesture uses extended index and middle fingers, folded ring and little fingers, knuckle flexion and a timed release. Follow the gesture in the Inspector to ToggleGuide().',
        api:['SpecsInteractor','SpecsPointerVisual','SpecsGesture','SpecsFocus'],related:'/hands/',caption:'An active pointer over the 3D Show paths control.'
    },
    {
        slug:'glasswing',type:'Glasswing',name:'Glasswing',area:'2D',accent:'#91deb9',
        summary:'Guide two wing lights to five pairs of flowers by moonlight.',
        focus:'Enhanced Touch, rays and direct touch',unity:'wing-unity.png',lens:'wing-start.jpg',extra:'wing-win.jpg',
        intro:'Each light follows one contact. Use two hands together or park one light at a time. The same Unity scene accepts desktop mouse drags, tracked pinches and direct pokes.',
        steps:['Drag the mint light to its flower. Release near the center to leave it in place.','Match the coral side. Keep both lights inside their rings until one of the five stars lights up.','On the next pair, pinch with both hands. Move just one hand. The other light should stay put.','Touch the panel with both index tips and slide them to the next flowers. Try pulling out of tracking during a drag. That light should return to its starting point.','After the fifth pair, press Again. You can also start over at any point with Reset.'],
        experiment:'Set Allow Poke off on the camera’s PolyScreen and rebuild. Fingertips can still hover, and far pinches still control both lights. Switch it back on to compare near and far interaction.',
        code:'Update reads Touch.activeTouches. Follow keeps the touch ID that started each drag until it ends or is canceled. NewFlight clears the captures and restores the first pair of flowers.',
        api:['PolyScreen','PlayToLens','ArcadeBuilder'],related:'/touch/',caption:'All five pairs complete in Lens Studio Simulator. The capture shows only the game texture.'
    },
    {
        slug:'lightwell',type:'Lightwell',name:'Lightwell',area:'Interaction',accent:'#93f7d5',
        summary:'Turn tiny paths to light three stars from a single sun.',
        focus:'XRI selections, mesh swaps and grid search',unity:'well-start.png',lens:'well-preview.jpg',extra:'well-win.png',
        intro:'Lightwell is a three-board circuit puzzle. Connect the sun to all three stars. The sun and stars stay in place. Every other path turns clockwise when you select it.',
        steps:['Point at the middle tile. Pinch once and wait for the beam of light to reach the star on the right.','Touch Hint with an index finger. Turn the marked corner and follow the light.','Try Undo and Reset. The first reverses one turn. The second restarts the current puzzle.','Light all three stars. Choose Next to change the layout, then Replay after the third puzzle.'],
        experiment:'In Scrambled, add two turns to tile 11 on the first board. It sits just right of the sun. Check that Hint suggests the junction, then undo a turn before the wire settles.',
        code:'Each XRI selection adds a cell to the undo stack. Connect walks the grid with a queue and a set of integer coordinates. Only connected paths get the warm material.',
        api:['Lightwell','SpecsFocus','ArcadeBuilder'],related:'/lightwell/',caption:'The third circuit in Unity Play Mode. The sun reaches all three stars, and Hint has changed to Replay.'
    },
    {
        slug:'echo-keys',type:'EchoKeys',name:'Echo Keys',area:'Audio',accent:'#ffc968',
        summary:'Listen to four keys, then play back a melody with your hands.',
        focus:'Runtime audio, spectrum analysis and XRI poke',unity:'echo-listen.png',lens:'echo-preview.jpg',extra:'echo-win.png',
        intro:'Play a three-round memory game. Each key has its own color, pitch and place in the stereo field. The bars above the keys follow the sound.',
        steps:['Try a key in free play. Point and pinch or touch it with an index finger. Watch the key dip and the bars rise.','Press Play. Wait for Your turn, then repeat the three notes. The first game starts with C, G, E.','Each round adds a note. A wrong key repeats the phrase. Press Replay to hear it again whenever you need a reminder.','Complete the five-note round. Use New game for a different starting note or Reset to return to free play.'],
        experiment:'Change the second harmonic in Synthesize from 0.34 to 0.8. Listen for the brighter attack and look for the higher band that grows with it. Try two keys together.',
        code:'Synthesize writes one block per frame into each AudioClip. Press plays the matching AudioSource. Update reads a 512-bin Hanning spectrum from AudioListener and groups neighboring bins into 14 bars.',
        api:['EchoKeys','SpecsFocus','ArcadeBuilder'],related:'/audio/#play-echo-keys',caption:'All three phrases complete in Unity Play Mode. Each of the five markers keeps the color of an answer.'
    },
    {
        slug:'wind-chimes',type:'WindChimes',name:'Wind Chimes',area:'Physics',accent:'#ffb588',
        summary:'Use the wind to guide a silk ribbon through three bells.',
        focus:'Unity Cloth, skinned geometry and XRI poke',unity:'chimes-left.png',lens:'chimes-preview.jpg',extra:'chimes-win.png',
        intro:'Play a three-note tune with a single sheet of cloth. The orange bead follows a vertex on the hem. Hold it in the gold ring for a quarter of a second to play a note.',
        steps:['Run the scene in Unity Play Mode or the Lens Studio Simulator. The Preview panel shows a static layout when native modules are unavailable.','Point at Left, then pinch and release. A mint line stays under the selected wind direction. Let the ribbon reach the first bell.','Poke Right with an index finger. The first ring stays green as the fabric swings through the center.','Choose Calm to play the last note. Press Reset to start over. You can change the wind at any time.'],
        experiment:'Choose Right before Left. The tip can enter the right ring, but only the gold ring scores. Lower the damping on Silk, then see how long the tip takes to settle inside a ring.',
        code:'Blow sets Cloth.externalAcceleration. LateUpdate looks up the tip in Cloth.vertices and transforms it into board space. Only continuous contact counts. Start sets stiffnessFrequency at runtime so the ribbon responds the same way after Unity reloads the scene.',
        api:['WindChimes','SpecsFocus','ArcadeBuilder'],related:'/cloth/',caption:'The last note in Unity Play Mode. Each mint arc marks a bell that has already rung.'
    },
    {
        slug:'stride-sync',type:'StrideSync',name:'Stride Sync',area:'Animation',accent:'#65e7be',
        summary:'Launch two walkers with different strides and bring them home within 200 ms.',
        focus:'Humanoid Avatars, foot contact and root motion',unity:'stride-race.png',lens:'stride-lens.jpg',extra:'stride-win.png',
        intro:'Mint and Amber share a clip and controller. Amber has longer legs and travels farther per step. Give Mint a head start, then time the second launch.',
        steps:['Aim at Mint. Pinch and release to start the shorter walker.','Hold Amber until the gold needle reaches the white band. Release your pinch or lift your finger from a direct poke.','Check the gap in milliseconds at the finish. If Amber wins by more than 200 ms, release a little later.','Press Reset to race again. In Unity you can also use A for Mint, D for Amber and R to reset.'],
        experiment:'Start both walkers together. Compare their foot contact and look for drift at the end of each stride. Press Reset during the race and check that both walkers return to the line.',
        code:'StrideSync uses Animator.humanScale to calculate the head start. StrideDriver applies the Mint root step in OnAnimatorMove. Amber uses the Animator’s built-in motion.',
        api:['StrideSync','StrideDriver','StrideKey','ArcadeBuilder'],related:'/humanoid/',caption:'A photo finish in Unity Play Mode. The clock shows the difference between the two arrival times.'
    },
    {
        slug:'breakwater',type:'Breakwater',name:'Breakwater',area:'Interaction',accent:'#5ad6cd',
        summary:'Move the banks, open the channel and carry three loads across a miniature harbor.',
        focus:'Live heightmaps and XRI focus',unity:'breakwater-home.png',lens:'breakwater-lens.jpg',extra:'breakwater-pair.png',
        intro:'Each numbered key moves a shoal and its neighbors. The boat checks the height under its keel at three points in the channel. A raised red buoy means the route is blocked.',
        steps:['Aim at 1. Two gold rings mark the banks it will move. Release a pinch on 1, wait for Sail to turn mint and send the boat across.','For the return trip, touch 1 and 3. Take turns or use both hands. The center bank moves twice. Press Sail.','For the last load, flip all three keys. Use Hint to light the next move. The shortest solution takes six flips across all three loads.','Press Again. Try Reset during a voyage. Both the shoreline and the cargo should return to their starting positions.'],
        experiment:'Release a key and move to another without pressing. The amber bar marks the last focused key. Each hand has a separate group. Select a different key with just one of them and watch which bar moves.',
        code:'Awake clones TerrainData and assigns the same copy to Terrain and TerrainCollider. Sculpt writes one rectangular patch. Soundings reads SampleHeight before it lets the boat depart. BreakwaterKey commits a press on a normal XRI release.',
        api:['Breakwater','BreakwaterKey','ArcadeBuilder'],related:'/terrain/',caption:'Unity Play Mode after the second delivery. The bars below 1 and 3 show where the two hands last pressed.'
    },
    {
        slug:'updraft',type:'Updraft',name:'Updraft',area:'Interaction',accent:'#fdaa65',
        summary:'Set the wind, trim the lift and pilot a balloon across three mountain outposts.',
        focus:'Custom XRI controls and mesh detail',unity:'updraft-home.png',lens:'updraft-lens.jpg',extra:'updraft-controls.png',
        intro:'The left instrument is a rotary dial. Lift travels on a rail. Move both to their gold stops to make a delivery. Each instrument reads the hand that selected it.',
        steps:['Point at Wind and pinch. Slide around the arc to the leftmost stop, then release. Watch its marker turn mint.','Place your other index finger on the Lift knob and slide one stop past center to the right. Press Fly when the button turns mint.','For the second delivery, turn Wind fully right and set Lift one stop left of center. Try setting both with two hands.','For the third, center the needle and move Lift all the way right. Check that all three beacons light up. Reset works even during a flight.'],
        experiment:'Drag a control and let the hand leave tracking. Its value should return to the last committed stop. Repeat with the other hand still holding the second control.',
        code:'UpdraftControl derives from XRBaseInteractable. ProcessInteractable reads the active attachment during Dynamic. OnSelectExited distinguishes a normal release from tracking loss.',
        api:['Updraft','UpdraftControl','Instrument','SpecsInteractor','ArcadeBuilder'],related:'/controls/',caption:'Unity Play Mode with both hands engaged. The markers are mint, the needle and rail have moved, and Fly is available.'
    },
    {
        slug:'field-notes',type:'FieldNotes',name:'Field Notes',area:'Rendering',accent:'#ffc15d',
        summary:'Focus a second camera and collect three portraits at sunrise.',
        focus:'URP camera, RenderTexture and uGUI',unity:'field-start.png',lens:'field-preview.jpg',extra:'field-album.png',
        intro:'A puffin, a finch and an owl share a patch of forest. A second orthographic camera draws the birds into the live viewfinder. Each shutter press saves one frame in the album.',
        steps:['Aim a ray at the puffin or move your index finger close to its bracket. Look for “Focus on Puffin”.','Pinch or poke. Watch the view zoom in and wait for “Puffin in focus”. Choose Zoom out to change your selection.','Press Shutter. The portrait stays in its slot while the live camera pulls back. Try another bird with the other hand.','Capture all three birds, then press Again. The album should empty and all three brackets should return.'],
        experiment:'Change PortraitSize in FieldNotes.cs from 1.42 to 1.8, then photograph the finch again. The camera now sees the edges of its neighbors. Keep the live image and print textures at the same aspect ratio so the birds keep their proportions.',
        code:'WorldToViewportPoint follows each bird. Graphics.Blit copies a completed frame to a smaller RenderTexture, and Restart releases the three copies. All images come from the game scene.',
        api:['FieldNotes','FieldSubject','PolyScreen','ArcadeBuilder'],related:'/cameras/',caption:'In Unity Play Mode the live camera has returned to the wide view. Three completed captures remain in the album.'
    },
    {
        slug:'glowbrook',type:'Glowbrook',name:'Glowbrook',area:'XR',accent:'#86f8cb',
        summary:'Guide a frog across shifting bridges, catch three fireflies and return home.',
        focus:'NavMesh agents, wide links and XR UI',unity:'brook-start.png',lens:'brook-preview.jpg',extra:'brook-hover.png',
        intro:'Three islands, two drawbridges and one way across at a time. Point at a light to preview a path. Once the frog leaves a lily, you can follow its route all the way to the next landing.',
        steps:['Try the far lily first. The game should ask you to visit the middle island.','Pinch the first light, then touch the second light with your index finger. Check the line preview before committing.','Choose Swap bridges, visit 3, then return to 2. Switch back and choose Home.','Look for a five-move finish. Choose Again to restore the insects and the original bridge positions.'],
        experiment:'Change the width field on NavMeshLinkData in Glowbrook.Bridge and run the scene again. Compare the entry position on a narrow link with the wide crossing. Choose Show NavMesh in the guide to see why a link is required.',
        code:'The floor is a baked NavMeshData asset. GlowStop sends pointer events to Preview and Travel. The agent accepts a path only when it reaches the target. Each switch changes which link is active.',
        api:['Glowbrook','GlowStop','SpecsCanvas','ArcadeBuilder'],related:'/navigation/',caption:'A direct hover in Unity Play Mode reveals the route across the left drawbridge.'
    },
    {
        slug:'pocket-rail',type:'PocketRail',name:'Pocket Rail',area:'XR',accent:'#ffd45d',
        summary:'Switch between the Sun and Moon lines to collect five parcels.',
        focus:'PlayableGraph, animation blending and XR UI',unity:'rail-station.png',lens:'rail-preview.jpg',extra:'rail-journey.png',
        intro:'A miniature railway with two animation clips. Switch lines with either hand while the train keeps moving. Parcels you miss wait for the next loop.',
        steps:['Aim at Sun. Wait for the hover frame, then pinch and release. The train starts on the gold line.','After the first gold parcel, touch Moon with your index finger. Pull back to release. Keep the train on this line for both blue parcels.','Switch back to Sun for the last gold parcel, then to Moon. The game stops at 5 / 5.','Press Again and deliberately miss a parcel. Confirm that the others stay collected when the train loops.'],
        experiment:'Change Seconds on Pocket Rail to give yourself more time between stops. In the Animation window, compare Sun.anim and Moon.anim. Try editing their Y curves without moving the X keys.',
        code:'TakeSun and TakeMoon select a destination. Pose samples the two clips at the same progress, then evaluates the mixer with complementary weights. The uGUI buttons receive both ray and direct input.',
        api:['PocketRail','SpecsUIFeedback','SpecsInteractor','ArcadeBuilder'],related:'/playables/',caption:'Unity Play Mode at two parcels. The direct pointer is on Moon.',
    },
    {
        slug:'ferry-desk',type:'FerryDesk',name:'Ferry Desk',area:'2D',accent:'#77edc4',
        summary:'Read three booking requests and issue tickets for the right boat.',
        focus:'UI Toolkit fields, ListView and runtime styles',unity:'ferry-unity.png',lens:'ferry-start.jpg',extra:'ferry-win.jpg',
        intro:'Run a small harbor ticket desk. Match a passenger, seat count and sailing to move a paper boat across the route at the top of the screen.',
        steps:['Select Passenger, enter Mia and press Return. Set Seats to 2.','Choose 08:30 Cedar and Issue pass. The first mark should light up.','Press Later to page through the schedule. Try a wrong destination, then correct it. Choose Day to change the theme.','Issue all three passes. Choose New shift and check that the selection cleared and the schedule returned to 08:00.'],
        experiment:'Replace the stop names in FerryDesk.cs. Watch the same list elements display different departures as you drag. Try both scroll arrows, then the larger Earlier and Later buttons.',
        code:'TextField and IntegerField callbacks decide when to enable Issue pass. ListView reuses labels for 24 departures. The Day button adds a USS sheet and the ticket message fades in with a style animation.',
        api:['FerryDesk','PolyScreen','ArcadeBuilder'],related:'/forms/',caption:'The last pass in Lens Studio Simulator. Daylight is active, the selected sailing is 14:30 Cedar and the desk is ready for a new shift.'
    },
    {
        slug:'sky-dial',type:'SkyDial',name:'Sky Dial',area:'2D',accent:'#69e7d6',
        summary:'Turn the two needles into their bright arcs to connect three pairs of signals.',
        focus:'UI Toolkit painting, binding and pointer capture',unity:'sky-unity.png',lens:'sky-start.jpg',extra:'sky-win.jpg',
        intro:'The whole game fits in one UIDocument. Each instrument is a custom VisualElement. Its needle follows a single pointer even when that pointer moves across the other dial.',
        steps:['Drag the mint needle to the bright arc. Release when the dial reads SYNC.','Turn the gold needle into its own arc. Keep both aligned until the connecting light fills. You can let go of both hands.','On the second link, try two fingertips together. Pull one away and make sure the other keeps control.','Find the final pair of arcs. Look for three links and a full progress bar. Poke Reset, then withdraw your finger to start over.'],
        experiment:'Drag a needle past the edge of its dial. Keep moving inside the panel, then take the hand out of view. Watch that just one capture ends. Change Settle Seconds on Sky Dial to give the center light a slower pulse.',
        code:'Dial.Draw uses Painter2D for the rings, ticks and needle. Begin captures a pointer by ID. End, Cancel and Lost relinquish control. The two data bindings read Flight.links and Flight.status to keep the progress bar and hint in sync.',
        api:['SkyDial','Dial','Flight','PolyScreen'],related:'/toolkit/',caption:'Three completed links in Lens Studio Simulator. Two tracked rays, simultaneous fingertip pokes and a single pointer each complete one round in the test run.'
    },
    {
        slug:'hand-lab',type:'HandLab',name:'Hand Lab',area:'Interaction',accent:'#70ecc5',
        summary:'Inspect two articulated hand meshes and poke a world-space Canvas.',
        focus:'XR Hands, native poke and uGUI',unity:'unity-hand-lab.png',lens:'handlab-start.jpg',extra:'hand-lab-mesh.png',caption:'Two synthetic poses rendered by Lens Studio. The left hand is open and the right hand is making a fist.',
        intro:'Two stock XR Poke Interactors share a world-space Canvas. The 3D controls use an XR Poke Filter. Each hand has its own UI Interaction setting.',
        steps:['Raise both hands. Blue marks the left hand, mint marks the right and amber identifies estimated joints.','Approach the count button from the front with one index finger. Hold still at contact, then withdraw. A complete poke increments the count once.','Turn off Right UI with a 3D poke. Repeat on the Canvas. The right finger should leave the counter unchanged. The left one should still work.','Hide Bones, curl a finger and check the mesh. Switch off Mesh and restore Bones. Adjust Weight and Estimates, then use Reset with either hand. The counter clears and both hands can operate the Canvas again.'],
        experiment:'Mask the right index tip in a test hand or move your hand outside the tracking area. Check that the tip and its incident bone disappear, then reacquire from the front. A stale contact must never press the button.',
        code:'SpecsPokeDriver moves the interactor attach transform to the index tip. On the Canvas, SpecsUIFeedback receives enter, down, up and exit events. The animation changes a decorative outline and preserves the hit area.',
        api:['SpecsHandVisual','SpecsPokeDriver','SpecsUIFeedback','PolyHands','VisualSetup'],related:'/hands/'
    },
    {
        slug:'dusk-rally',type:'DuskRally',name:'Dusk Rally',area:'Physics',accent:'#59e5c9',
        summary:'Drive the mountain pass and park on three illuminated strips. Overshoot a stop and you’ll need to reverse.',
        focus:'WheelJoint2D, contacts and XRI controls',unity:'rally-unity.png',lens:'rally-start.jpg',extra:'rally-win.jpg',
        intro:'Get the buggy to three checkpoints in order. A tap sets the gear, so your hand is free to aim for Brake. A local record keeps your fastest time.',
        steps:['Start the scene in Play Mode or run its standalone build in Lens Studio Simulator. Aim a ray at Drive and pinch, or reach forward and press it with an index finger.','When the buggy reaches the lit strip, tap Brake. The strip fills after both wheels touch the road and the body settles. Wait until the stop turns mint.','Drive past the next strip on purpose. Select Reverse, then Brake as the buggy rolls back. Clear all three stops and press Again. Try a fingertip Reset during a run.'],
        experiment:'Change the suspension frequency on both WheelJoint2D components, drive over the crest and watch for a longer period with a tire in the air. Increase the motor speed next and repeat the same brake timing.',
        code:'SetDrive updates the two joint motors. A zero target speed brakes the wheels. FixedUpdate checks chassis speed, position and two Rigidbody2D.IsTouching calls. A detached wheel cannot earn a stamp. The 3D XRI controls sit in front of the 2D road.',
        api:['DuskRally','SpecsInteractor','SpecsFocus','PolyVolume','BuildOptions'],related:'/physics/#park-at-a-checkpoint',
        caption:'The final strip in Lens Studio Simulator. All three stations have recorded a stop. The replay camera captures only the game layer.'
    },
    {
        slug:'port-shift',type:'PortShift',name:'Port Shift',area:'Physics',accent:'#ffca63',
        summary:'Release a swinging crate onto the marked dock. The crane keeps moving between deliveries.',
        focus:'Native PhysX, XRI and contact events',unity:'port-unity.png',lens:'port-start.jpg',extra:'port-win.jpg',
        intro:'Guide three loads across a harbor at dusk. A hinged cable swings from a moving rail. Each release breaks the connection between the hook and its cargo.',
        steps:['Choose Run Simulator in Lens Studio. The ordinary Preview panel shows the layout with physics paused.','Aim your ray at Drop. Watch the diamond below the crate. Pinch when it turns mint or reach forward and poke Drop.','Deliver to docks 01, 03 and 02. Try a deliberate miss. Reset should give you a fresh load at any time.'],
        code:'The trolley uses Rigidbody.MovePosition. A HingeJoint connects the hook and a FixedJoint holds the cargo. Drop removes the FixedJoint and leaves the velocity intact. The landing guide estimates the trajectory. OnCollisionEnter checks the dock and the actual landing position.',
        experiment:'Change the trolley speed or the damping of the hook. Watch the time between the release and the landing. A moving hook gives the crate a horizontal velocity even when it falls straight down relative to your hand.',
        api:['PortShift','PortCargo','SpecsFocus','PolyVolume','BuildOptions'],related:'/physics/#choose-a-3d-solver',
        caption:'A run in Lens Studio Simulator after three deliveries. Both Simulator images use a separate game camera with a plain background and omit passthrough.'
    },
    {
        slug:'lantern-trail',type:'LanternTrail',name:'Lantern Trail',area:'Animation',accent:'#f9ab68',
        summary:'Lead a fox home over a chain of floating lanterns.',
        focus:'Generic animation and skinning',unity:'trail-unity.png',lens:'trail-start.jpg',extra:'trail-hop.jpg',
        intro:'Six choices take Pip across a trail of islands. Transform animation, a skinned tail, camera follow, game state and spatial controls run together.',
        steps:['Read the sun or moon prompt and select the corresponding lantern with a ray, a pinch or direct contact.','Watch Pip leap and check the tail bends. Aim at a different island during the jump to check that the move cannot be interrupted.','Try Hint, then make one incorrect choice. Watch the hearts and wait for the next prompt.','Finish the trail, press Again and confirm the islands, camera and score return to their initial state.'],
        experiment:'Scrub the generic animation in Unity and compare the same pose in preview. If a rig freezes, inspect the root bone, bind poses and exported clips before adjusting the camera.',
        code:'The scene separates game decisions from the character animation. Inspect Choose(), Footfall() and the object references used to advance the sequence.',
        api:['PolyVolume','SpecsFocus','SpecsInteractor'],related:'/rendering/',caption:'Pip in midair during the Lens Studio playthrough.'
    },
    {
        slug:'cloud-post',type:'CloudPost',name:'Cloud Post',area:'Interface',accent:'#7bdcec',
        summary:'Route four deliveries using a dropdown, a slider and a toggle.',
        focus:'World-space Unity UI',unity:'post-unity.png',lens:'post-start.jpg',extra:'post-win.jpg',
        intro:'Match the printed waybill to a destination, level and lamp setting. The world-space controls are standard Unity UI components.',
        steps:['Open the route list with the ray and select a destination. Check the highlighted option and caption.','Drag the level slider and toggle the lamps. Try a fingertip as well as a pinch.','Dispatch an incomplete order and read the correction. Then match all three fields and dispatch again.','Complete four deliveries and replay. The final stamp and the correction count should agree in both editors.'],
        experiment:'Check the EventSystem and Tracked Device Graphic Raycaster. Disable raycasting on the label covering a control and inspect which object receives pointer enter and exit.',
        code:'Dispatch() reads the selected values from the Unity controls. The moving aircraft and visual feedback remain separate from the Canvas hit rectangles.',
        api:['SpecsCanvas','SpecsInteractor','SpecsUIFeedback'],related:'/ui/',caption:'The final waybill in Lens Studio after four deliveries.'
    },
    {
        slug:'beacon-atlas',type:'BeaconAtlas',name:'Beacon Atlas',area:'Interface',accent:'#ac97fb',
        summary:'Find a station on a scrolling chart and type the code to light its beacon.',
        focus:'ScrollRect and the SPECS keyboard',unity:'beacon-unity.png',lens:'beacon-start.jpg',extra:'beacon-submitted.jpg',
        intro:'The island has three stations to reach. Look up the name under the lighthouse, then enter the code in the field or touch a chart row. Each correct transmission lights another receiver.',
        steps:['Find Fern on the chart. Press the three-letter code field, type LEF and confirm with Return. The first lamp should turn green.','To find Reef, drag a row up and release. Confirm that the field stays empty after a drag. Select Reef and press Send, or type BAY.','Use PNE for Juniper. After all three lamps turn green, select Replay. The chart should return to the top.'],
        experiment:'Try this with a ray, then a fingertip. Check the mask at the top and bottom of the chart. Pinch in the middle of a row and move it before letting go. A drag should scroll without sending a code.',
        code:'Each row is a Button inside a ScrollRect. Choose fills the InputField, Changed enables Send, and Submit checks the three-letter code. NextStation clears the field with SetTextWithoutNotify to avoid firing an extra event.',
        api:['SpecsCanvas','SpecsUIFeedback','PlayToLens'],related:'/text-input/',caption:'After the first accepted code, the SPECS preview asks for Reef.'
    },
    {
        slug:'signal-garden',type:'SignalGarden',name:'Signal Garden',area:'Interaction',accent:'#d4adfc',
        summary:'Repeat a five-flower pattern and inspect hand tracking.',
        focus:'Joint poses and surface queries',unity:'garden-unity.png',lens:'garden-start.jpg',extra:'garden-joints.png',
        intro:'Each flower can be selected by proximity or a ray. The garden displays per-hand joint counts and exposes optional placement against a tracked surface.',
        steps:['Touch a bloom or pinch from a distance. Compare the left and right joint readouts.','Start Echo and wait until the five highlights finish. Repeat the same order.','Deliberately enter one wrong flower. Start again from the first bloom. A correct pattern ends with Perfect echo.','On compatible hardware, use Place while pointing at a detected surface. Use Bring back to return the garden.'],
        experiment:'Compare the left and right hand counts while occluding one finger. A mouse-only preview does not supply physical joints. Use the Hands Simulator or a device for this check.',
        code:'The garden reads the XR Hands provider and uses SpecsSurface for a recent world hit. Placement is conditional on a valid hit. It is not a persistent spatial anchor.',
        api:['SpecsSurface','SpecsHandVisual','SpecsHands','PolyHands'],related:'/interop/',caption:'A simulated hand and a completed sequence in Unity.'
    },
    {
        slug:'tidepool',type:'Tidepool',name:'Tidepool',area:'Physics',accent:'#54dceb',
        summary:'Steer a reef fish through 2D triggers to collect six pearls.',
        focus:'Sprite atlases and 2D physics',unity:'tidepool-unity.png',lens:'tidepool-start.jpg',extra:'tidepool-win.jpg',
        intro:'A planar game uses a Rigidbody2D, trigger colliders and illustrated sprites. Your pointer is projected onto the reef.',
        steps:['Point into the reef and guide the fish toward a pearl. Watch its swimming sprite and the target marker.','Collect a pearl, leave the trigger and pass over it again. A pearl counts once.','Avoid the jellyfish and check what happens when one catches the fish. Use Pause, wait, then Resume.','Collect all six before the timer expires. Try Reset during a dive and Again after the result.'],
        experiment:'Compare trigger boundaries with the sprite outlines. Fast-moving small objects may need a higher tick rate or larger trigger regions. Verify on hardware after every timing change.',
        code:'Swim() drives the fish. Inspect the trigger callbacks alongside the sprite swaps and the independent pause control.',
        api:['SpatialPointer','SpatialInput','PolyVolume'],related:'/rendering/',caption:'A completed dive in the SPECS preview.'
    },
    {
        slug:'prism-relay',type:'PrismRelay',name:'Prism Relay',area:'Input',accent:'#73f5bd',
        summary:'Time each press as a moving indicator crosses a gate.',
        focus:'Primary action and saved progress',unity:'prism-relay.png',lens:'live-prism.jpg',
        intro:'This is the smallest input example. One action starts the round, locks a move and starts the next attempt. The score uses local persistence.',
        steps:['Tap, pinch or press Space in Unity to start.','Press again as the indicator enters the mint gate. Watch the score and the next target.','Miss a gate and check the remaining attempts. Restart after the result.','Reopen the same Lens and check the best score. Editor and device storage are independent.'],
        experiment:'Run the same scene through Play to Lens. The Editor owns the score in this mode. Return to a standalone package to check device-local persistence.',
        code:'Follow Begin() and Strike(). This example uses primary input and has no two-hand XRI rig. Use Hand Lab to check individual joint poses.',
        api:['SpecsInput','LensBridge','BuildReport'],related:'/start/'
    }
];

export const guideGroups=[
    ['Getting started',[['/start/','Your first Lens'],['/arcade/','Open the starter'],['/install/','Install packages'],['/author/','Build a scene'],['/workflow/','Choose a workflow']]],
    ['Development',[['/hands/','Hands and rays'],['/rigs/','XRI sample rigs'],['/xr-examples/','XR Examples'],['/controls/','Custom XRI controls'],['/tabletop/','AR Foundation'],['/lightwell/','Circuit puzzle'],['/input/','Actions and interactors'],['/interactions/','Tap, hold and custom bindings'],['/input-recording/','Record and replay input'],['/input-menus/','Input System menus'],['/rebinding/','Rebind an action'],['/ui/','Poke and Unity UI'],['/toolkit/','UI Toolkit'],['/forms/','Forms and lists'],['/elements/','Responsive inventory'],['/text-input/','Scrolling and text input'],['/composition/','Keyboard and composition'],['/2d/','2D games'],['/sprites/','Runtime sprites'],['/touch/','Multi-touch input'],['/objects/','Create and clone objects'],['/local-assets/','Load local assets'],['/asset-bundles/','Load AssetBundles'],['/compute/','Collections, math and jobs'],['/numerics/','Vectors and math'],['/jobs/','Jobs101 scenes'],['/async/','Tasks and async code'],['/gpu/','Compute shaders and readback'],['/generation/','Seeds and fixed storage'],['/animation/','Animation and blend trees'],['/humanoid/','Humanoid animation'],['/playables/','Playables and Timeline'],['/terrain/','Terrain and collision'],['/navigation/','NavMesh and agents'],['/cameras/','Cameras and textures'],['/games/','Two-handed games'],['/multiplayer/','Vehicles and split screens'],['/volumes/','Volumes and color grading'],['/renderer-features/','URP renderer features'],['/rendering/','Art and geometry'],['/video/','Play video'],['/effects/','Particle effects'],['/trails/','Trails and ribbons'],['/physics/','Physics and casts'],['/physics-core-2d/','Physics Core 2D'],['/cloth/','Cloth simulation'],['/audio/','Audio sources'],['/requests/','Web requests'],['/native-plugins/','C and C++ plugins'],['/interop/','Lens SDK interop'],['/play/','Play to Lens'],['/device/','Test on glasses']]],
    ['Ship and verify',[['/performance/','Profiling and LOD'],['/build/','Package and sign'],['/diagnostics/','Build diagnostics'],['/support/','Supported features'],['/benchmark/','Parity benchmark'],['/packages/','Third-party packages'],['/projects/','Test Unity projects'],['/usage/','Inspect API usage'],['/validation/','Validation results'],['/security/','Development security']]],
    ['Explore',[['/samples/','All samples'],['/api/','C# reference'],['/bindings/','Unity bindings'],['/downloads/','Downloads'],['/releases/','Current release'],['/archive/','Release archive']]]
];
export const guideList=guideGroups.flatMap(([,items])=>items);
export const sampleBySlug=Object.fromEntries(samples.map(x=>[x.slug,x]));
