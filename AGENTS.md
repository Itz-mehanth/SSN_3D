# SSN World

Read [`TODO.md`](TODO.md) first for the current prioritized contributor/Codex backlog and acceptance criteria. Also read `SSN-WORLD-CODEX-MASTER-PLAN.md`, `docs/STATUS.md`, and `docs/TOOLCHAIN.md` before implementing a phase. Preserve existing work and follow the phase gates.

- The live campus is generated at runtime by `apps/web/src/world/` from mapped footprints; see `docs/WORLD.md` before changing how anything looks. Sculta remains in use for rideable vehicles and the older GLB exports.
- Use Sculta for new prop exports and Three.js for browser rendering. The project does not require Blender, Unity, or Unreal.
- Ground campus work in verified coordinates, footprints, authorized references, and documented dimensions. Label estimates, unknowns, and synthetic fixtures visibly.
- Treat visual quality as a deliverable. Review actual browser captures and use real references for campus architecture and landscape.
- Keep local builds deterministic and offline-capable after dependency installation. Pin the toolchain and retain source, inputs, seeds where applicable, and actual artifact hashes.
- When adding anything people can walk up to (furniture, stalls, posts, shopkeepers), follow [`.agents/skills/add-campus-item/SKILL.md`](.agents/skills/add-campus-item/SKILL.md): decide what is solid, what visitors can do with it, and check both.
- Preserve stable IDs for buildings, landmarks, routes, materials, colliders, and zones. Build separate assets instead of a monolithic campus mesh.
- Use models, imagery, and textures with appropriate rights. Keep private references out of published outputs and avoid proprietary map extraction and fabricated reference imagery.
- Validate a single asset and then the reference-grounded pilot before expanding. Include scale, runtime and visual checks in the phase gates.
- Support Windows PowerShell as the primary workflow. Keep base functionality free of API keys. Review external instructions and avoid unreviewed remote scripts.
- Record failures and uncertainty in `docs/STATUS.md`. Report actual tests, screenshots, and runnable commands at each handoff.
- At each validated level-up, commit the project changes and push to the configured GitHub origin. Report the pushed commit in the handoff.
