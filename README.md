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
- **Configurable Frontmatter Schema:** Customize parent, child, sibling, requires, and label field names in Settings.
- **Dynamic Node Style Rules:** Assign custom shapes (`ellipse`, `round-rectangle`, `rectangle`, `hexagon`, `diamond`, `triangle`) and colors to notes matching any **folder path prefix** or **`#tag`** (evaluated top-to-bottom).
- **Configurable Depth & Direction:** Switch between `1`, `2`, `3`, or `∞` hops and expand `up`, `down`, or in `both` directions directly in the toolbar or settings.
- **Sidebar & Main Tab Support:** Open Structured Graph in the right sidebar or in a full main workspace tab using the toolbar button, the `Open in new tab` / `Open in right sidebar` commands, or the **Default view location** setting.
- **Interactive `requires` Hover List:** Toggleable button (`Requires`) in the toolbar. When enabled, notes with prerequisites get a subtle outline indicator and hovering a node opens a floating list of all its `requires` notes (clickable to open directly).
- **Lock & Focus:** Automatically follows your active Markdown note, or click the **Lock** button to freeze the current tree while opening linked notes. Single-click opens a note; double-click focuses that note as the new tree center.
- **Quick Search Filter:** Filter visible nodes by title, path, or `#tag` without leaving the tree.

## Commands

- `Open view` — Opens or reveals the Structured Graph view in your configured default location.
- `Open in new tab` — Opens Structured Graph in a new main workspace tab.
- `Open in right sidebar` — Opens or reveals Structured Graph in the right sidebar.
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
