# Project Verification Checklist

This document helps you verify that all components are correctly set up before deployment.

## ✅ File Structure Verification

Run this command to verify all files exist:

```bash
ls -la && \
ls -la infra/ && \
ls -la infra/lib/ && \
ls -la packages/lib/src/ && \
ls -la services/createShortUrl/src/ && \
ls -la services/resolveRedirect/src/ && \
ls -la services/getAnalytics/src/ && \
ls -la scripts/src/ && \
ls -la tests/unit/ && \
ls -la tests/integration/
```

## ✅ Required Files Present

### Root Level
- [ ] `package.json` - Root workspace configuration
- [ ] `tsconfig.json` - TypeScript base configuration
- [ ] `vitest.config.ts` - Unit test configuration
- [ ] `vitest.integration.config.ts` - Integration test configuration
- [ ] `.eslintrc.json` - Linting rules
- [ ] `.prettierrc.json` - Formatting rules
- [ ] `.gitignore` - Git ignore patterns
- [ ] `README.md` - Main documentation
- [ ] `ARCHITECTURE.md` - Architecture documentation
- [ ] `DEPLOYMENT.md` - Deployment guide
- [ ] `PROJECT_SUMMARY.md` - Project overview
- [ ] `openapi.yaml` - API specification

### Infrastructure (infra/)
- [ ] `bin/app.ts` - CDK app entry point
- [ ] `lib/data-stack.ts` - DynamoDB stack
- [ ] `lib/api-stack.ts` - API Gateway stack
- [ ] `lib/edge-stack.ts` - CloudFront stack
- [ ] `lib/monitoring-stack.ts` - Monitoring stack
- [ ] `lib/index.ts` - Stack exports
- [ ] `cdk.json` - CDK configuration
- [ ] `package.json` - CDK dependencies
- [ ] `tsconfig.json` - CDK TypeScript config

### Shared Library (packages/lib/)
- [ ] `src/base62.ts` - Base62 encoding utilities
- [ ] `src/validators.ts` - Input validation
- [ ] `src/analytics.ts` - Analytics aggregation
- [ ] `src/responses.ts` - HTTP response helpers
- [ ] `src/config.ts` - Runtime configuration
- [ ] `src/index.ts` - Library exports
- [ ] `package.json` - Library dependencies
- [ ] `tsconfig.json` - Library TypeScript config

### Lambda Services
- [ ] `services/createShortUrl/src/index.ts`
- [ ] `services/createShortUrl/package.json`
- [ ] `services/createShortUrl/tsconfig.json`
- [ ] `services/resolveRedirect/src/index.ts`
- [ ] `services/resolveRedirect/package.json`
- [ ] `services/resolveRedirect/tsconfig.json`
- [ ] `services/getAnalytics/src/index.ts`
- [ ] `services/getAnalytics/package.json`
- [ ] `services/getAnalytics/tsconfig.json`

### Scripts
- [ ] `scripts/src/seed.ts` - Data seeding script
- [ ] `scripts/load-test.js` - k6 load test
- [ ] `scripts/package.json`
- [ ] `scripts/tsconfig.json`

### Tests
- [ ] `tests/unit/base62.test.ts`
- [ ] `tests/unit/validators.test.ts`
- [ ] `tests/unit/analytics.test.ts`
- [ ] `tests/integration/api.test.ts`

### CI/CD
- [ ] `.github/workflows/ci-cd.yml`

## ✅ Build Verification

### 1. Install Dependencies

```bash
# Verify Node.js and npm versions
node --version  # Should be v20.x.x
npm --version   # Should be 9.x.x or higher

# Install project dependencies
npm install
```

**Expected**: No errors, all workspaces installed

### 2. Type Check

```bash
# Shared library
cd packages/lib && npx tsc --noEmit && cd ../..

# Lambda services
cd services/createShortUrl && npx tsc --noEmit && cd ../..
cd services/resolveRedirect && npx tsc --noEmit && cd ../..
cd services/getAnalytics && npx tsc --noEmit && cd ../..

# Infrastructure
cd infra && npx tsc --noEmit && cd ..
```

**Expected**: No TypeScript errors

### 3. Build All Packages

```bash
npm run build
```

**Expected**: 
- `packages/lib/dist/` contains compiled JavaScript
- `services/*/dist/` contain compiled Lambda handlers
- `infra/dist/` contains CDK application
- `scripts/dist/` contains utility scripts

### 4. Run Tests

```bash
npm run test
```

**Expected**: All unit tests pass

### 5. Lint Check

```bash
npm run lint
```

**Expected**: No linting errors

### 6. Format Check

```bash
npm run format:check
```

**Expected**: No formatting issues

### 7. CDK Synth

```bash
npm run synth
```

**Expected**: 
- CDK synthesizes successfully
- `infra/cdk.out/` directory created
- CloudFormation templates generated

## ✅ Pre-Deployment Checklist

### AWS Account Setup
- [ ] AWS account created
- [ ] AWS CLI installed and configured
- [ ] AWS credentials set up (`aws configure`)
- [ ] Sufficient permissions for CDK deployment

### CDK Bootstrap
- [ ] CDK CLI available (installed globally or via npx)
- [ ] CDK bootstrapped in target region

### Environment Variables (Optional)
- [ ] `DOMAIN_NAME` set (if using custom domain)
- [ ] `HOSTED_ZONE_ID` set (if using custom domain)
- [ ] `ALLOWED_ORIGINS` set (if restricting CORS)

### Deployment Commands Ready
```bash
# Bootstrap (first time only)
cd infra && npx cdk bootstrap

# Deploy
npm run deploy
```

## ✅ Post-Deployment Verification

### 1. Check Stack Outputs

```bash
aws cloudformation describe-stacks \
  --stack-name UrlShortenerApiStack \
  --query 'Stacks[0].Outputs'
```

**Expected outputs**:
- `ApiUrl` - API Gateway URL
- `ApiKeyId` - API Key ID

### 2. Retrieve API Key

```bash
aws apigateway get-api-keys --include-values \
  --query "items[?name=='UrlShortenerApiKey'].value" \
  --output text
```

**Expected**: API key value printed

### 3. Test Create Short URL

```bash
API_URL=$(aws cloudformation describe-stacks \
  --stack-name UrlShortenerApiStack \
  --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" \
  --output text)

API_KEY=$(aws apigateway get-api-keys --include-values \
  --query "items[?name=='UrlShortenerApiKey'].value" \
  --output text)

curl -X POST "${API_URL}links" \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: ${API_KEY}" \
  -d '{"longUrl": "https://example.com"}'
```

**Expected**: JSON response with `shortCode`, `shortUrl`, `longUrl`, `createdAt`

### 4. Test Redirect

```bash
# Use the shortCode from previous response
SHORT_CODE="abc123"  # Replace with actual code

curl -I "${API_URL}r/${SHORT_CODE}"
```

**Expected**: 
- HTTP 301 response
- `Location` header with original URL

### 5. Test Analytics

```bash
curl "${API_URL}links/${SHORT_CODE}/analytics?from=2024-01-01&to=2024-12-31" \
  -H "X-Api-Key: ${API_KEY}"
```

**Expected**: JSON response with analytics data

### 6. Check CloudWatch Dashboard

```bash
DASHBOARD_URL=$(aws cloudformation describe-stacks \
  --stack-name UrlShortenerMonitoringStack \
  --query "Stacks[0].Outputs[?OutputKey=='DashboardUrl'].OutputValue" \
  --output text)

echo "Dashboard URL: ${DASHBOARD_URL}"
```

**Expected**: Dashboard URL printed, can be opened in browser

### 7. Check X-Ray Traces

Visit: AWS Console → X-Ray → Traces

**Expected**: See traces for your API calls

## ✅ Common Issues and Solutions

### Issue: npm version too old
**Solution**: 
```bash
# Update Node.js to get latest npm
node --version  # Should be v20.x.x
npm --version   # Should be 9.x.x or higher
```

### Issue: TypeScript errors during build
**Solution**: 
```bash
# Check Node version (should be 20+)
node --version

# Clean and rebuild
rm -rf node_modules package-lock.json
npm install
npm run build
```

### Issue: CDK bootstrap required
**Solution**:
```bash
cd infra
npx cdk bootstrap
```

### Issue: API returns 403 Forbidden
**Solution**: Check API key is correct and included in header:
```bash
curl -H "X-Api-Key: YOUR_KEY" ...
```

### Issue: CloudFront domain not resolving
**Solution**: Wait 15-30 minutes for CloudFront deployment to complete

### Issue: Certificate validation pending
**Solution**: Wait for DNS propagation (5-30 minutes), then check:
```bash
aws acm describe-certificate --certificate-arn YOUR_ARN
```

## ✅ Code Quality Metrics

After successful build and test:

```bash
# Count lines of code
find . -name "*.ts" -not -path "*/node_modules/*" -not -path "*/dist/*" | xargs wc -l

# Count test files
find tests -name "*.test.ts" | wc -l

# Check test coverage (if available)
pnpm run test -- --coverage
```

**Expected**:
- ~2000+ lines of TypeScript code
- 4+ test files
- >80% test coverage

## ✅ Security Verification

- [ ] No hardcoded secrets in code
- [ ] API key required for authenticated endpoints
- [ ] HTTPS enforced (CloudFront)
- [ ] WAF enabled with managed rules
- [ ] Input validation implemented
- [ ] IAM roles follow least-privilege
- [ ] DynamoDB encryption enabled
- [ ] Private IP addresses blocked

## ✅ Production Readiness Score

Count the checkmarks above:
- **90-100%**: Ready for production ✅
- **75-89%**: Minor issues to address ⚠️
- **Below 75%**: Review and fix issues before deploying ❌

## 🎉 Success Criteria

Your deployment is successful when:

1. ✅ All tests pass
2. ✅ Build completes without errors
3. ✅ CDK synth generates templates
4. ✅ All 4 stacks deploy successfully
5. ✅ API endpoints respond correctly
6. ✅ CloudWatch dashboard shows metrics
7. ✅ X-Ray traces are visible
8. ✅ Alarms are configured

## 📞 Support

If verification fails:

1. Check the error message carefully
2. Review [DEPLOYMENT.md](DEPLOYMENT.md) for detailed steps
3. Check CloudWatch Logs for Lambda errors
4. Review [README.md](README.md) troubleshooting section
5. Open a GitHub issue with error details

---

**Next Steps**: If all checks pass, proceed with [DEPLOYMENT.md](DEPLOYMENT.md) for full deployment instructions.

