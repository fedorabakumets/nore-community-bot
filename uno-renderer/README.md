# Unoverse renderer integration (closed UNO alpha)

Original MIT-licensed visual components, pinned to [Unoverse 8e53b1e91031be71df67ded308750fdbe3819421](https://github.com/tanmay-tiwari-20/Unoverse/commit/8e53b1e91031be71df67ded308750fdbe3819421). The original classic tavern, R3F camera, characters, card models, flight effects and hand HUD are built into an isolated, same-origin frame. No external hosted demo, separate accounts, or external game server is used. Only procedural classic assets are enabled. The existing NORA signed API remains authoritative for roles, room access, card visibility, moves, and bot turns.

The original Unoverse backend, extra rules, arenas, voice/chat and profiles are not imported in this stage. NORA's existing card values are mapped for display, not modified on the server. No currency is introduced to the closed UNO alpha.

Build: `sh uno-renderer/build.sh /tmp/unoverse-source /tmp/unoverse-dist` on Node 24, with Git and network access. The production Dockerfile builds and installs these static assets. The original license is retained and included in the served bundle directory. The old 2D controls are kept only as an accessibility/error fallback if the frame fails.
