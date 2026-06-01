# AST Analyzer

TypeScript AST analyzer for typedef and ruledef analysis

## Build

```bash
pnpm build
```

## Usage

### CLI

```bash
# Analyze files
pnpm cli analyze [project-path] -o output.json

# Show help
pnpm cli --help
pnpm cli analyze --help
```

### Code

```ts
import { analyze } from 'ast-analyzer'

const result = await analyze(['src'])
```
