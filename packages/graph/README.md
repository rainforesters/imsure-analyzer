# graph

Visualization frontend for Data Flow Relationship Graph — Display data flow, dependencies, and impact relationships in your codebase

## Features

- **Type Visualization** — Clear display of type references and dependencies
- **Data Flow Tracking** — Track field assignments and data flow paths
- **Impact Analysis** — Analyze the impact scope of field changes
- **Real-time Interaction** — Drag, zoom, highlight and rich interactions
- **Multi-dimension Filter** — Filter nodes by type, relationship and more
- **Full-text Search** — Quickly locate types, fields and rules

## Quick Start

```bash
# Development mode
pnpm dev

# Build
pnpm build

# Preview build output
pnpm preview
```

## Usage with CLI

```bash
# 1. Analyze code with CLI and export JSON
pnpm cli analyze [project-path] -o output.json

# 2. Import output.json into frontend for visualization
# Frontend supports file upload
```
