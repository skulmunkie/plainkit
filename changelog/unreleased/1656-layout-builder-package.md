---
type: breaking
issue: 1656
---
The layout builder (`modules/layout-builder/` and its model, schema, validation, operations and tree files) ships in its own optional package, `plainkit.builder` (zip, Pages folder `packages/plainkit.builder/`; it requires `plainkit.tools`), and no longer in `plainkit.tools`, which has room to grow again. Breaking for a lean setup: a project that took `plainkit.tools` and used `mountLayoutBuilder` (or the Layout builder tab of the dev tools) must also unzip `plainkit.builder` over the plainkit folder. The full zip, `dist/`, the modules unit zip and the default Blazor options are unchanged.
