# Structured Graph for Obsidian

A standalone, Cytoscape-based Obsidian graph view that visualizes your notes as a deterministic **top-down tree hierarchy** with an interactive **`requires` hover list**.

Unlike plugins that monkey-patch Obsidian's internal PixiJS graph renderer, **Structured Graph** runs in its own dedicated Obsidian view, keeping layouts predictable and stable across Obsidian updates.

## Recommended Vault Structure

This plugin works best when your vault is organized in a **hierarchical structure using typed YAML frontmatter fields** — similar to the workflow used by the [Breadcrumbs](https://github.com/SkepticMystic/breadcrumbs) plugin.

All frontmatter field names are **fully configurable in the plugin settings**. By default, the plugin recognizes:

| Relation | Default Frontmatter Keys | Placement in Tree |
|---|---|---|
| **Parent** | `up`, `parent`, `parents` | Above the current note |
| **Sibling** | `sibling`, `siblings` | Same horizontal level (dashed edge) |
| **Child** | `down`, `child`, `childs` | Below the current note |
| **Prerequisites** | `requires` | Shown as an interactive hover list (not drawn as tree edges) |
| **Display Label** | `aliases` | Used as the node label instead of raw filenames |
| **Boolean Status** | *(optional, empty by default)* | Renders green/red border for `true`/`false` (e.g. `reviewed`, `correct`) |

**Implied reverse relations are supported automatically:** if Note B has `up: [[Note A]]`, opening Note A will automatically display Note B as its child below it, even if Note A does not list `down: [[Note B]]`.

### Example Frontmatter

```yaml
---
aliases:
  - Fourier Transform
up:
  - "[[Signal Processing]]"
siblings:
  - "[[Laplace Transform]]"
down:
  - "[[Discrete Fourier Transform]]"
requires:
  - "[[Complex Numbers]]"
  - "[[Integration]]"
---
```

## Features

- **Deterministic Tree Hierarchy:** Parents above, siblings side-by-side on the same level, children below — anchored on your active note.
- **Configurable Frontmatter Schema:** Customize parent, child, sibling, requires, label, and optional boolean status field names in Settings.
- **Dynamic Node Style Rules:** Assign custom shapes (`ellipse`, `round-rectangle`, `rectangle`, `hexagon`, `diamond`, `triangle`) and colors to notes matching any **folder path prefix** or **`#tag`** (evaluated top-to-bottom).
- **Configurable Depth:** Switch between `1`, `2`, `3`, or `∞` (full connected hierarchy) hops directly in the toolbar.
- **Interactive `requires` Hover List:** Toggleable button (`Requires`) in the toolbar. When enabled, notes with prerequisites get a subtle outline indicator and hovering a node opens a floating list of all its `requires` notes (clickable to open directly).
- **Lock & Focus:** Automatically follows your active Markdown note, or click the **Lock** button to freeze the current tree while opening linked notes. Single-click opens a note; double-click focuses that note as the new tree center.
- **Quick Search Filter:** Filter visible nodes by title, path, or `#tag` without leaving the tree.

## Commands

- `Open Structured Graph` — Opens or reveals the Structured Graph view.
- `Toggle requires hover list` — Toggles the `requires` hover overlay.

## Development & Build

```bash
npm install
npm run build
```

To deploy directly into a local vault:

```bash
OBSIDIAN_VAULT="/path/to/your/vault" npm run deploy
```

## License

MIT
