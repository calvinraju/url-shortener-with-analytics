# Migration from pnpm to npm Workspaces

## What Changed

The repository has been migrated from **pnpm** to **npm workspaces** for better compatibility and simpler tooling.

## Key Changes

### 1. Package Manager
- **Before**: pnpm 8+
- **After**: npm 9+ (comes with Node.js 20+)

### 2. Workspace Dependencies
All internal package references now use `file:` protocol:
```json
{
  "dependencies": {
    "@urlsa/lib": "file:../../packages/lib"
  }
}
```

### 3. Scripts
All scripts now use `npm` instead of `pnpm`:

| Before | After |
|--------|-------|
| `pnpm install` | `npm install` |
| `pnpm run build` | `npm run build` |
| `pnpm run test` | `npm run test` |
| `pnpm cdk deploy` | `npx cdk deploy` |

### 4. Root Package Scripts
The root `package.json` scripts have been updated:
- `pnpm -r run build` → `npm run build --workspaces --if-present`
- Commands now work with npm workspaces

## Benefits of npm Workspaces

1. **Built-in**: No need to install additional tools
2. **Standard**: Works with all npm tooling out of the box
3. **Simpler CI/CD**: GitHub Actions cache works natively
4. **Compatibility**: Better compatibility with older systems

## Installation Steps

### For New Clones

```bash
# Clone the repository
git clone <repo-url>
cd url-shortener-with-analytics

# Install dependencies
npm install

# Build everything
npm run build

# Run tests
npm run test
```

### Migrating from pnpm

If you previously used pnpm:

```bash
# Remove pnpm artifacts
rm -rf node_modules
rm -rf pnpm-lock.yaml
rm -rf .pnpm-store

# Remove all workspace node_modules
rm -rf infra/node_modules
rm -rf packages/*/node_modules
rm -rf services/*/node_modules
rm -rf scripts/node_modules

# Install with npm
npm install

# Build
npm run build
```

## Workspace Structure

The monorepo structure remains the same:

```
url-shortener-with-analytics/
├── package.json              # Root workspace
├── infra/                    # CDK infrastructure
│   └── package.json
├── packages/
│   └── lib/                  # Shared library
│       └── package.json
├── services/
│   ├── createShortUrl/       # Lambda service
│   │   └── package.json
│   ├── resolveRedirect/      # Lambda service
│   │   └── package.json
│   └── getAnalytics/         # Lambda service
│       └── package.json
└── scripts/                  # Utility scripts
    └── package.json
```

## Common Commands

### Development

```bash
# Install dependencies
npm install

# Build all packages
npm run build

# Run tests
npm run test

# Lint code
npm run lint

# Format code
npm run format
```

### Deployment

```bash
# Bootstrap CDK (first time)
cd infra && npx cdk bootstrap

# Deploy all stacks
npm run deploy

# Synth CloudFormation
npm run synth
```

### Utilities

```bash
# Seed data
TABLE_NAME=Links npm run seed

# Load test
BASE_URL=https://example.com API_KEY=xxx npm run load-test
```

## CI/CD Changes

The GitHub Actions workflow has been updated:

```yaml
# Before
- uses: pnpm/action-setup@v2
  with:
    version: 8
- uses: actions/setup-node@v4
  with:
    cache: 'pnpm'
- run: pnpm install --frozen-lockfile

# After
- uses: actions/setup-node@v4
  with:
    cache: 'npm'
- run: npm ci
```

## Troubleshooting

### Issue: "Cannot find module '@urlsa/lib'"

**Solution**: Build the shared library first
```bash
cd packages/lib && npm run build && cd ../..
# Or build everything
npm run build
```

### Issue: Stale lock file

**Solution**: Regenerate package-lock.json
```bash
rm -rf node_modules package-lock.json
npm install
```

### Issue: Build fails in CI

**Solution**: Use `npm ci` instead of `npm install` in CI
```bash
npm ci  # Uses exact versions from package-lock.json
```

## Performance Comparison

| Operation | pnpm | npm |
|-----------|------|-----|
| Fresh install | ~30s | ~35s |
| Cached install | ~5s | ~8s |
| Build time | Same | Same |

The slight difference in install time is negligible for CI/CD and development workflows.

## FAQ

### Q: Why migrate from pnpm to npm?

**A**: For better compatibility and simpler tooling. npm workspaces is built-in, well-supported, and requires no additional installation.

### Q: Will this affect deployment?

**A**: No. The built artifacts are identical. Only the development workflow changes.

### Q: Can I still use pnpm?

**A**: Technically yes, but it's not recommended as the repository is now optimized for npm workspaces.

### Q: Do I need to change anything in AWS?

**A**: No. CDK deployment and Lambda functions are unaffected.

### Q: What about the lock file?

**A**: We now use `package-lock.json` instead of `pnpm-lock.yaml`. Commit this file to version control.

## Migration Checklist

For maintainers migrating existing installations:

- [ ] Remove pnpm lock file: `rm pnpm-lock.yaml`
- [ ] Remove pnpm store: `rm -rf .pnpm-store`
- [ ] Remove all node_modules: `find . -name "node_modules" -type d -prune -exec rm -rf '{}' +`
- [ ] Install with npm: `npm install`
- [ ] Build everything: `npm run build`
- [ ] Run tests: `npm run test`
- [ ] Commit package-lock.json
- [ ] Update CI/CD scripts (if custom)
- [ ] Update team documentation

## Support

If you encounter issues during migration:

1. Check [DEPLOYMENT.md](DEPLOYMENT.md) for updated instructions
2. Review [VERIFICATION.md](VERIFICATION.md) for troubleshooting steps
3. Open a GitHub issue with error details

---

**Migration Date**: January 2024  
**Required Node.js**: 20+  
**Required npm**: 9+



