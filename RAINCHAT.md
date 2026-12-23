# Rain Chat Desktop • Foundation preview

This is a modified build of Steve Seguin's Electron Capture 2.23.6, based on theDragoon008/rainchat-desktop revision 90790794360ea9168c66dfbcaba05da5222f8940. Changes dated December 23, 2026. GPL-3.0-only. Preserve LICENSE.md, the upstream credits, third-party notices and corresponding source when sharing. The upstream README describes upstream releases. Use this guide for the fork.

## Preview scope

The first launch opens Jam Room. Use the top bar to switch between Jam Room and Gaming Room. Changing modes during a call asks before disconnecting. The last successfully opened room type becomes the next homepage. Only the word gaming or jam is stored in room-type.txt in the app profile. An explicit --url still takes priority. The website's separate Remember this room option can store an invite. The window uses standard OS controls and an opaque background. Transparent overlay capture is no longer the default. No invite or password is packaged. The app has a separate profile and does not take over EleCap links. The default window can be moved behind other windows. The preview forces Node integration off. Only open trusted pages.

Windows x64 retains the upstream ASIO bridge including its existing buffer negotiation. No changes to Rain Chat 6.8 or the VPS are required. Private per-application Windows audio capture and custom Electron runtime patches are excluded. This build uses standard Electron and does not promise feature parity with every upstream release.

The Apple Silicon preview adds experimental native Core Audio input with site 6.9. In Audio MIDI Setup choose 48 kHz, then in Jam scan, choose a physical mic input, request 128 frames and test locally. Approve the desktop prompt and macOS microphone permission. Avoid loopback inputs. Select Use Core Audio before joining with a microphone. Output still uses Electron's ordinary speaker path. Browser microphone remains available. The requested block is shared by other apps on this device. Stop competing DAWs before testing. The helper attempts to restore the previous block on normal exit. Recheck it after a crash. Hardware latency is unmeasured. Native access uses the packaged Mac build, one input stream at a time.

## Build

Enable Actions in your fork before pushing rainchat-foundation. Open Actions → Rain Chat Desktop preview. The workflow runs on pushes to the preview branch that change relevant files. If already pushed, use the GitHub web UI to make a small comment change in the preview workflow on that branch. Manual dispatch is available once the workflow is on the default branch. Do not run inherited release, signing or commit-rewriting workflows. Do not create a version tag. No repository secrets are needed.

Each job uses Node 24, installs locked dependencies, runs npm test and builds an unpacked app. The Windows job checks the ASIO binary and PortAudio DLL. The Mac job checks the ARM64 executable and local ad-hoc signature. Download each successful job's artifact within seven days. Extract the artifact and its inner ZIP. On Windows keep the EXE with its resources. The preview is unsigned on Windows and lacks Apple Developer ID signing and notarization. OS protection may block downloaded builds. If that happens, build locally or use a properly signed build. Never disable OS safeguards for this preview.

For a local build with Node 24 and npm, install Visual Studio 2022 C++ build tools and Python for Windows or Xcode command-line tools for macOS. Use a clean checkout. Run npm ci and npm test, then npm run preview:windows on x64 Windows or npm run preview:mac on Apple Silicon. The app is under dist. The larger npm run test:upstream suite targets upstream's build and private plugins. The preview runs its own 12 checks. There is no auto-update or release publishing in this workflow.

## First device test

1. Confirm the Rain Chat homepage loads and opens a separate Jam window. Close any duplicate calls before testing.
2. On Windows, check device scan and the local meter on the AudioBox at 48 kHz. Confirm the physical buffer independently in Universal Control.
3. On macOS, grant microphone access when joining. Test the Scarlett in regular browser audio mode at 48 kHz. Check left and right separately before recording.
4. Verify mute, unmute, leave, rejoin and OBS window capture. Compare audio against your existing installation under the same conditions. Keep the existing app until both clients pass.
