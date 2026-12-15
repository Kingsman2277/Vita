---
name: react-bits
description: "Add animated React components from React Bits (reactbits.dev): text animations, animated backgrounds (Aurora, Silk, Galaxy, Particles…), cursors, carousels, docks, glass cards, micro-interactions. Use when the user asks for motion, an animated background, a fancy hero, text effects, or names a React Bits component."
argument-hint: "<component or effect> [where to put it]"
---

# React Bits

[React Bits](https://github.com/DavidHDev/react-bits) by David Haz is a library of about 220 animated React components. Each one comes in four flavours: JS + CSS, JS + Tailwind, TS + CSS, TS + Tailwind. **This repo (Vita) is React 19 + Vite + Tailwind 4, plain JS, so use the JS + Tailwind version** (`src/tailwind/` upstream).

## License: copy single components into the app, never the library

React Bits is MIT + Commons Clause: components may be used inside an app or site, including commercial ones, but the components themselves must not be redistributed or sold, alone or as a bundle. So:
- Pull only the components you actually use, into `src/components/reactbits/<Name>.jsx`.
- Keep the copyright line: add `// From React Bits (https://reactbits.dev), MIT + Commons Clause, (c) David Haz` at the top of each copied file.
- Never vendor the whole library into this repo (it is public).

## Getting a component

Pick the category and name from the index below, then fetch it.

**Option A, works everywhere (cloud sessions included, since github.com is reachable):**
```bash
T=$(mktemp -d) && git clone -q --depth 1 --filter=blob:none --sparse https://github.com/DavidHDev/react-bits.git "$T/rb" \
  && git -C "$T/rb" sparse-checkout set src/tailwind/<Category>/<Name> \
  && ls "$T/rb/src/tailwind/<Category>/<Name>"
```
Read the files, copy the `.jsx` (and any `.css`) into `src/components/reactbits/`, then delete the temp folder. Fetch several at once by listing several paths after `sparse-checkout set`.

**Option B, on a computer where reactbits.dev is reachable:** the shadcn registry, `npx shadcn@latest add @react-bits/<Name>-JS-TW` (needs `components.json` with `"registries": { "@react-bits": "https://reactbits.dev/r/{name}.json" }`). The React Bits MCP works the same way: `npx shadcn@latest mcp init --client claude`. reactbits.dev is blocked in Claude's cloud sessions, so use Option A there.

## After copying

1. **Install its dependencies.** Read the imports. Common ones: `motion` (Framer Motion), `gsap` + `@gsap/react`, `ogl` (WebGL backgrounds), `three` / `@react-three/fiber` / `@react-three/drei`, `matter-js`, `@hugeicons/react`. Install only what that component imports, with `npm install`.
2. **Fit it to the design.** Replace hard-coded colours with the project's tokens or Tailwind theme colours; expose speed/colour as props.
3. **Respect performance and accessibility.** WebGL backgrounds (`ogl`/`three`) are heavy: one per screen at most, lazy-load with `React.lazy`, pause when off-screen, and render a static fallback under `prefers-reduced-motion: reduce`. Vita is a mobile PWA, so test on a phone-sized viewport.
4. Show the user the result (run the dev server and screenshot) and offer the props they can tweak.

## Component index (upstream `src/tailwind/<Category>/<Name>`)

**Animations:** AnimatedContent, BlobCursor, ClickSpark, Crosshair, CrystalizedBall, Cubes, CursorGrid, DitherVeil, ElasticMesh, ElectricBorder, ElectricLogo, FadeContent, GhostCursor, GlareHover, GlowCursor, GradualBlur, HalftoneReveal, ImageTrail, LaserFlow, LogoLoop, Magnet, MetaBalls, MetallicPaint, NeonLogo, Noise, OrbitImages, PixelSwap, PixelTrail, PixelTransition, Ribbons, RippleDistortion, ScrollExpand, ShapeBlur, SplashCursor, StarBorder, StickerPeel, Strands, SwarmCursor, TargetCursor

**Backgrounds:** AcidSquares, AeroShards, Antigravity, Aurora, Balatro, Ballpit, Beams, CRTWarp, ColorBends, DarkVeil, Dither, DotField, DotGrid, EvilEye, FaultyTerminal, Ferrofluid, FloatingLines, FluxLines, Galaxy, GhostFibers, GradientASCII, GradientBlinds, GradientWaves, Grainient, GridDistortion, GridMotion, GridScan, Heatwave, HoloMosaic, Hyperspeed, Iridescence, LetterGlitch, LightPillar, LightRays, LightTunnel, Lightfall, Lightning, LineSpiral, LineWaves, LiquidChrome, LiquidEther, MagicRings, MagnetLines, MicroSlats, MoltenMetal, NeonGlyphs, Orb, Particles, PatternWaves, PixelBlast, PixelSnow, Plasma, PlasmaWave, Prism, PrismaticBurst, Radar, RippleGrid, Scanner, ShapeGrid, ShapeWaves, SideRays, Silk, SlicedWaves, SoftAurora, Threads, Topography, Waves, WebThreads

**Components:** AccordionGallery, AnimatedList, BorderGlow, BounceCards, BubbleMenu, CardNav, CardSwap, Carousel, ChromaGrid, CircularCarousel, CircularGallery, Counter, CurvedInput, DecayCard, DepthCarousel, Dock, DomeGallery, DriftWall, ElasticSlider, FlexCarousel, FlowingMenu, FluidGlass, FlyingPosters, Folder, GlassIcons, GlassSurface, GooeyNav, HoloCard, InfiniteMenu, InfiniteSpiral, Lanyard, LineSidebar, MagicBento, Masonry, ModelViewer, MorphSlider, OptionWheel, PillNav, PixelCard, ProfileCard, ReflectiveCard, ScrollStack, SpecularButton, SpotlightCard, Stack, StaggeredMenu, Stepper, TiltedCard

**Micro:** BellToggle, BranchedMenu, CallChip, CodeSlots, CometDial, DodgeField, FlipCard, FlyingButton, FolderFloat, FuseButton, GlideSelect, HoldButton, JellyRadio, LatticeLoader, PaperCrumple, PeekRating, PromptBar, PulseHeart, RefineFrame, RubberSegment, ScrubField, Shredder, SlideCommit, SlingButton, SloshGauge, SpringCheck, SquishSwitch, StatusMark, SwipeRow, SwipeToast, TearTicket, ThoughtLine, VoicePill, WakeSlider, WarmTooltip

**TextAnimations:** ASCIIText, BlurText, CircularText, CountUp, CurvedLoop, DecryptedText, DepthText, EchoText, FallingText, FoldText, FuzzyText, GlitchText, GradientText, MaskedHeading, ParticleText, RotatingText, ScrambledText, ScrollFloat, ScrollReveal, ScrollVelocity, ShinyText, Shuffle, SplitFlapText, SplitText, StrokeText, TechText, TextCursor, TextLoop, TextPressure, TextType, TrueFocus, VariableProximity, WarpText

