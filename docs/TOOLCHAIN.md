# Toolchain

Phase 0 was qualified on Windows x64 with Node.js 22.21.1, npm 10.9.4 and Git 2.44.0.windows.1. The lockfile pins all transitive dependencies. Source files, the lockfile and the local Sculta WASM package are sufficient to rebuild the fixtures offline after installation.

| Tool | Version |
| --- | --- |
| Sculta WASM CLI | 0.4.7 |
| glTF Transform CLI | 4.5.1 |
| Khronos glTF validator | 2.0.0-dev.3.10 |
| React and React DOM | 19.3.1 |
| React Three Fiber | 9.8.2 |
| Three.js | 0.187.0 |
| Vite | 8.4.4 |
| TypeScript | 7.0.2 |
| Playwright | 1.66.0 |
| Proj4js | 2.20.9 |
| polygon-clipping | 0.15.7 |

The asset scripts invoke the pinned Node entry point directly with argument arrays. The project-local [Sculta skill](../.agents/skills/sculta/SKILL.md) is the verbatim upstream `v0.4.7` file from release commit `72f85d5`, with SHA-256 `5efce4f7f1d61d13f17c56e0e3176bc5cbe9826de8dcb174833c0fea2a9c6a27`. The upstream license is alongside it. The installed `spec` was used to confirm syntax.

Sculta authors models in Z-up and the exporter converts them to glTF Y-up. The measured placement fixture transforms a millimetre-authored box and lands at X `0.95…1.45`, Y `0…3`, Z `−0.1…1.5` metres in the Three.js scene. The viewer applies the GLB transforms directly. The exported color factors are linear RGB derived from the Sculta sRGB values. The contract verifies these factors, metallic and roughness values, and material names after Three.js loads each GLB.

- [Sculta release, including the Windows native fallback](https://github.com/wrong-nebula/sculta/releases/tag/v0.4.7)
- [Sculta agent setup](https://github.com/wrong-nebula/sculta/blob/v0.4.7/docs/agent-setup.md)
- [Sculta language and format reference](https://github.com/wrong-nebula/sculta/blob/v0.4.7/docs/reference/language-and-formats.md)
- [React Three Fiber compatibility](https://r3f.docs.pmnd.rs/getting-started/installation)
- [Three.js GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html)
- [Vite setup and Node requirements](https://vite.dev/guide/)
- [Proj4js coordinate transforms](https://proj4js.org/)
