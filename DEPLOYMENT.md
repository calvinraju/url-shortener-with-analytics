# Deployment Guide

## Prerequisites Checklist

- [ ] Node.js 20+ installed
- [ ] npm 9+ installed (comes with Node.js)
- [ ] AWS CLI configured with credentials
- [ ] AWS CDK installed (`npm install -g aws-cdk`)
- [ ] (Optional) Route53 hosted zone for custom domain

## Step-by-Step Deployment

### 1. Verify Node.js and npm

```bash
node --version  # Should be v20.x.x or higher
npm --version   # Should be 9.x.x or higher
```

### 2. Install Dependencies

```bash
npm install
```

This will install dependencies for all workspaces (infra, services, packages, scripts).

### 3. Build All Packages

```bash
npm run build
```

This compiles TypeScript to JavaScript for:
- Shared library (`packages/lib`)
- Lambda handlers (`services/*`)
- CDK infrastructure (`infra`)
- Utility scripts (`scripts`)

### 4. Run Tests (Optional but Recommended)

```bash
# Run unit tests
npm run test

# Run tests in watch mode
npm run test:watch
```

### 5. Bootstrap CDK (First Time Only)

```bash
cd infra
npx cdk bootstrap
cd ..
```

This creates the necessary S3 buckets and IAM roles for CDK deployments.

### 6. Configure Environment (Optional)

For custom domain and CORS:

```bash
export DOMAIN_NAME=short.example.com
export HOSTED_ZONE_ID=Z1234567890ABC
export ALLOWED_ORIGINS=https://example.com
```

### 7. Deploy to AWS

Option A: Deploy all stacks at once
```bash
npm run deploy
```

Option B: Deploy stacks individually
```bash
cd infra

# Deploy database tables
npx cdk deploy UrlShortenerDataStack

# Deploy API and Lambda functions
npx cdk deploy UrlShortenerApiStack

# Deploy CloudFront and WAF (requires us-east-1)
npx cdk deploy UrlShortenerEdgeStack

# Deploy monitoring
npx cdk deploy UrlShortenerMonitoringStack
```

### 8. Retrieve API Key

After deployment:

```bash
aws apigateway get-api-keys --include-values \
  --query "items[?name=='UrlShortenerApiKey'].value" \
  --output text
```

Save this key - you'll need it to create URLs and view analytics.

### 9. Test the Deployment

```bash
# Get the API URL from stack outputs
API_URL=$(aws cloudformation describe-stacks \
  --stack-name UrlShortenerApiStack \
  --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" \
  --output text)

# Create a short URL
curl -X POST "${API_URL}links" \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: YOUR_API_KEY" \
  -d '{"longUrl": "https://example.com"}'

# Test redirect (replace abc123 with your short code)
curl -L "${API_URL}r/abc123"
```

### 10. Seed Sample Data (Optional)

```bash
TABLE_NAME=Links npm run seed
```

This creates 10 sample short URLs for testing.

## Post-Deployment Configuration

### Custom Domain (If Configured)

1. Wait for certificate validation (5-30 minutes)
2. Wait for CloudFront deployment (15-30 minutes)
3. Test DNS resolution:
```bash
dig short.example.com
```

### Setup Alarm Notifications

Subscribe to the SNS topic to receive alarm notifications:

```bash
TOPIC_ARN=$(aws cloudformation describe-stacks \
  --stack-name UrlShortenerMonitoringStack \
  --query "Stacks[0].Outputs[?OutputKey=='AlarmTopicArn'].OutputValue" \
  --output text)

aws sns subscribe \
  --topic-arn $TOPIC_ARN \
  --protocol email \
  --notification-endpoint your-email@example.com
```

Confirm the subscription via email.

### View Dashboard

```bash
# Get dashboard URL
aws cloudformation describe-stacks \
  --stack-name UrlShortenerMonitoringStack \
  --query "Stacks[0].Outputs[?OutputKey=='DashboardUrl'].OutputValue" \
  --output text
```

## Common Issues

### Issue: npm version too old

**Solution**: Update Node.js to get the latest npm
```bash
node --version  # Should be v20.x.x
npm --version   # Should be 9.x.x or higher
```

### Issue: CDK bootstrap required

**Solution**:
```bash
cd infra
npx cdk bootstrap
```

### Issue: Build fails with TypeScript errors

**Solution**: Ensure Node.js 20+ is installed and clean install
```bash
node --version  # Should be v20.x.x
rm -rf node_modules package-lock.json
npm install
```

### Issue: API key not working

**Solution**: Verify the key is correct and associated with the usage plan
```bash
aws apigateway get-api-keys --include-values
aws apigateway get-usage-plans
```

### Issue: Certificate validation stuck

**Solution**: Check DNS records are correct
```bash
aws acm describe-certificate --certificate-arn YOUR_CERT_ARN
```

## Updating the Deployment

```bash
# Pull latest changes
git pull

# Install any new dependencies
npm install

# Rebuild
npm run build

# Deploy updates
npm run deploy
```

## Tearing Down

To delete all resources:

```bash
cd infra

# Delete all stacks in reverse order
npx cdk destroy UrlShortenerMonitoringStack
npx cdk destroy UrlShortenerEdgeStack
npx cdk destroy UrlShortenerApiStack
npx cdk destroy UrlShortenerDataStack
```

**Warning**: This will delete all data in DynamoDB tables. The tables have `RETAIN` policy, so you'll need to manually delete them from the AWS Console if desired.

## Load Testing

After deployment, run a load test:

```bash
# Install k6 (macOS)
brew install k6

# Or download from https://k6.io/docs/getting-started/installation/

# Run load test
BASE_URL=https://short.example.com \
API_KEY=your-api-key \
k6 run scripts/load-test.js
```

## CI/CD Setup

See `.github/workflows/ci-cd.yml` for the GitHub Actions workflow.

Required GitHub secrets:
- `AWS_ROLE_ARN` - IAM role for OIDC
- `DOMAIN_NAME` - (Optional) Custom domain
- `HOSTED_ZONE_ID` - (Optional) Route53 hosted zone ID
- `ALLOWED_ORIGINS` - (Optional) CORS origins

Create a release tag to trigger deployment:
```bash
git tag v1.0.0
git push origin v1.0.0
```

## Support

For issues, check:
1. CloudWatch Logs for Lambda functions
2. X-Ray traces for performance issues
3. API Gateway execution logs
4. GitHub Issues

## Next Steps

- [ ] Subscribe to alarm notifications
- [ ] Set up monitoring dashboard
- [ ] Configure CloudWatch log retention
- [ ] Set up backup/restore procedures
- [ ] Document custom domain setup for team
- [ ] Create runbooks for common operations

