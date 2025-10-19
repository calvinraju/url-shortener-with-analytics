# URL Shortener with Analytics

A production-ready URL shortener service built on AWS with comprehensive analytics, observability, and high availability.

## 🏗️ Architecture

```
┌─────────────┐
│   Route53   │ (Optional custom domain)
└──────┬──────┘
       │
┌──────▼──────────┐
│   CloudFront    │ HTTPS, WAF, Geo headers
└──────┬──────────┘
       │
┌──────▼──────────┐
│  API Gateway    │ REST API, Rate limiting, API keys
└──────┬──────────┘
       │
       ├─────────────────┬─────────────────┬──────────────────┐
       │                 │                 │                  │
┌──────▼──────┐  ┌───────▼───────┐  ┌─────▼─────────┐  ┌────▼─────────┐
│  Lambda     │  │   Lambda      │  │    Lambda     │  │  CloudWatch  │
│CreateShortUrl│  │ResolveRedirect│  │ GetAnalytics  │  │ Monitoring   │
└──────┬──────┘  └───────┬───────┘  └─────┬─────────┘  └──────────────┘
       │                 │                 │
       └─────────────────┴─────────────────┘
                         │
                ┌────────▼─────────┐
                │   DynamoDB       │
                │ ┌──────────────┐ │
                │ │ Links Table  │ │
                │ │ Clicks Table │ │
                │ └──────────────┘ │
                └──────────────────┘
```

## ✨ Features

- **URL Shortening**: Generate short URLs with 7-character base62 codes
- **Custom Aliases**: Support for custom short codes (3-20 characters)
- **Idempotency**: Same URL always returns the same short code
- **Analytics**: Track clicks with geolocation, user agent, and timestamps
- **High Availability**: Serverless architecture with auto-scaling
- **Security**: API key authentication, WAF protection, HTTPS only
- **Observability**: Structured logging, X-Ray tracing, CloudWatch dashboards
- **Rate Limiting**: API Gateway usage plans to prevent abuse
- **CloudFront CDN**: Global edge caching for fast redirects

## 📋 Prerequisites

- **Node.js** 20+ and **npm** 9+
- **AWS Account** with appropriate permissions
- **AWS CLI** configured
- **CDK** bootstrapped in target account/region
- **(Optional)** Route53 hosted zone for custom domain
- **(Optional)** k6 for load testing

## 🚀 Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Build All Packages

```bash
npm run build
```

### 3. Run Tests

```bash
# Unit tests
npm run test

# Integration tests (requires LocalStack)
npm run test:integration
```

### 4. Deploy to AWS

```bash
# Bootstrap CDK (first time only)
cd infra
npm run cdk bootstrap

# Deploy all stacks
cd ..
npm run deploy

# Or deploy individual stacks
cd infra
npm run cdk deploy UrlShortenerDataStack
npm run cdk deploy UrlShortenerApiStack
npm run cdk deploy UrlShortenerEdgeStack
npm run cdk deploy UrlShortenerMonitoringStack
```

### 5. Configure Custom Domain (Optional)

Set environment variables before deployment:

```bash
export DOMAIN_NAME=short.example.com
export HOSTED_ZONE_ID=Z1234567890ABC
export ALLOWED_ORIGINS=https://example.com,https://app.example.com
```

Or pass during deployment:

```bash
DOMAIN_NAME=short.example.com HOSTED_ZONE_ID=Z123... pnpm run deploy
```

### 6. Get API Key

After deployment, retrieve your API key:

```bash
aws apigateway get-api-keys --include-values \
  --query "items[?name=='UrlShortenerApiKey'].value" \
  --output text
```

Or from AWS Console:
- Navigate to API Gateway → API Keys → `UrlShortenerApiKey`
- Click "Show" to reveal the key

## 📚 API Usage

### Create a Short URL

```bash
curl -X POST https://short.example.com/links \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: YOUR_API_KEY" \
  -d '{
    "longUrl": "https://example.com/very/long/path"
  }'
```

Response:
```json
{
  "shortCode": "abc123",
  "shortUrl": "https://short.example.com/r/abc123",
  "longUrl": "https://example.com/very/long/path",
  "createdAt": "2024-01-15T10:30:00.000Z"
}
```

### Create with Custom Alias

```bash
curl -X POST https://short.example.com/links \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: YOUR_API_KEY" \
  -d '{
    "longUrl": "https://example.com/article",
    "customAlias": "my-article"
  }'
```

### Resolve Short URL

```bash
curl -L https://short.example.com/r/abc123
```

Returns a `301` redirect to the original URL.

### Get Analytics

```bash
curl https://short.example.com/links/abc123/analytics?from=2024-01-01&to=2024-01-31 \
  -H "X-Api-Key: YOUR_API_KEY"
```

Response:
```json
{
  "shortCode": "abc123",
  "longUrl": "https://example.com",
  "createdAt": "2024-01-01T00:00:00.000Z",
  "dateRange": {
    "from": "2024-01-01",
    "to": "2024-01-31"
  },
  "totalClicks": 1234,
  "dailyBreakdown": [
    { "date": "2024-01-15", "clicks": 42 },
    { "date": "2024-01-16", "clicks": 38 }
  ],
  "topCountries": [
    { "country": "US", "clicks": 500 },
    { "country": "GB", "clicks": 300 }
  ],
  "recentClicks": [
    {
      "requestId": "a1b2c3",
      "timestamp": "2024-01-15T10:30:00.000Z",
      "country": "US",
      "userAgent": "Mozilla/5.0...",
      "ip": "203.0.113.42"
    }
  ]
}
```

## 🧪 Development

### Project Structure

```
.
├── infra/                  # CDK infrastructure code
│   ├── bin/
│   │   └── app.ts         # CDK app entry point
│   └── lib/
│       ├── data-stack.ts   # DynamoDB tables
│       ├── api-stack.ts    # API Gateway + Lambdas
│       ├── edge-stack.ts   # CloudFront + WAF
│       └── monitoring-stack.ts  # Dashboards + Alarms
├── packages/
│   └── lib/               # Shared utilities
│       └── src/
│           ├── base62.ts
│           ├── validators.ts
│           ├── analytics.ts
│           ├── responses.ts
│           └── config.ts
├── services/
│   ├── createShortUrl/    # Create short URL Lambda
│   ├── resolveRedirect/   # Redirect Lambda
│   └── getAnalytics/      # Analytics Lambda
├── scripts/
│   ├── seed.ts           # Seed sample data
│   └── load-test.js      # k6 load test
├── tests/
│   ├── unit/             # Unit tests
│   └── integration/      # Integration tests
└── openapi.yaml          # API specification
```

### Seeding Data

```bash
# Seed sample links
TABLE_NAME=Links npm run seed
```

### Load Testing

```bash
# Run load test with k6
BASE_URL=https://short.example.com \
API_KEY=your-api-key \
npm run load-test
```

### Linting and Formatting

```bash
# Lint code
npm run lint

# Format code
npm run format

# Check formatting
npm run format:check
```

## 📊 Monitoring

### CloudWatch Dashboard

Access the dashboard:
- AWS Console → CloudWatch → Dashboards → `UrlShortener`

Metrics included:
- Lambda invocations, errors, duration (p50/p95)
- API Gateway requests, 4xx/5xx errors, latency
- DynamoDB read/write capacity
- Business metrics (links created, redirects)

### Alarms

SNS topic: `UrlShortenerAlarms`

Alarms configured:
- Lambda errors > 0
- Lambda p95 latency > 500ms
- API 5xx errors > 1%

Subscribe to alarm notifications:

```bash
aws sns subscribe \
  --topic-arn arn:aws:sns:us-east-1:ACCOUNT_ID:UrlShortenerAlarms \
  --protocol email \
  --notification-endpoint your-email@example.com
```

### X-Ray Tracing

View traces:
- AWS Console → X-Ray → Traces

All Lambda functions have X-Ray tracing enabled.

## 🔐 Security

- **API Key Authentication**: Required for create and analytics endpoints
- **WAF Protection**: AWS Managed Rules (Common, Known Bad Inputs)
- **HTTPS Only**: Enforced via CloudFront
- **Input Validation**: URL, alias, and date validation
- **Rate Limiting**: API Gateway usage plans
- **Least Privilege IAM**: Minimal permissions for each Lambda
- **Private IPs Blocked**: Localhost and private IP ranges rejected

## 🧩 DynamoDB Schema

### Links Table

```
PK: shortCode (String)
Attributes:
  - longUrl (String)
  - createdAt (ISO 8601 timestamp)
  - owner (String)
  - totalClicks (Number)

GSI1:
  PK: owner
  SK: createdAt
```

### Clicks Table

```
PK: shortCode#yyyy-mm-dd (String)
SK: requestId (String)
Attributes:
  - shortCode (String)
  - timestamp (ISO 8601 timestamp)
  - country (String)
  - userAgent (String)
  - ip (String)
  - ttl (Number, optional for auto-deletion)
```

## 🚢 CI/CD

GitHub Actions workflow (`.github/workflows/ci-cd.yml`):

**On Pull Request:**
- Lint and format check
- Run unit tests
- Build all packages

**On Tag Push (`v*`):**
- All PR checks
- CDK synth
- CDK deploy to AWS

### Setup

1. Configure AWS OIDC for GitHub Actions
2. Add secrets to GitHub repository:
   - `AWS_ROLE_ARN`
   - `DOMAIN_NAME` (optional)
   - `HOSTED_ZONE_ID` (optional)
   - `ALLOWED_ORIGINS` (optional)

3. Create a release tag:
```bash
git tag v1.0.0
git push origin v1.0.0
```

## 📈 Performance

- **Cold start**: < 500ms (Node.js 20, esbuild bundle)
- **Warm latency**: < 50ms p95
- **Throughput**: 1000 req/s sustained (API Gateway limit)
- **Availability**: 99.95% (SLA from AWS services)

## 💰 Cost Estimation

For 1M requests/month:

- **API Gateway**: ~$3.50
- **Lambda**: ~$0.20 (128MB, 100ms avg)
- **DynamoDB**: ~$1.25 (on-demand)
- **CloudFront**: ~$0.85
- **CloudWatch**: ~$3.00
- **Total**: ~$9/month

## 🛠️ Troubleshooting

### API Key Not Working

1. Verify key is associated with usage plan:
```bash
aws apigateway get-api-keys --include-values
aws apigateway get-usage-plans
```

2. Check header name: `X-Api-Key` (case-sensitive)

### 404 on Custom Domain

1. Verify certificate is issued:
```bash
aws acm list-certificates --region us-east-1
```

2. Check Route53 DNS:
```bash
dig short.example.com
```

3. Wait for CloudFront deployment (15-30 minutes)

### High Latency

1. Check CloudWatch logs for cold starts
2. Review X-Ray traces for bottlenecks
3. Consider increasing Lambda memory
4. Verify DynamoDB isn't throttled

## 📝 License

ISC

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Run `pnpm run lint` and `pnpm run test`
6. Submit a pull request

## 📞 Support

For issues and questions:
- GitHub Issues: [Create an issue](https://github.com/yourorg/url-shortener/issues)
- Email: support@example.com

## 🗺️ Roadmap

- [ ] Bulk URL creation API
- [ ] QR code generation
- [ ] Link expiration
- [ ] Password-protected links
- [ ] Admin dashboard (React SPA)
- [ ] Link preview API
- [ ] Webhook notifications
- [ ] API rate limiting per user
- [ ] Multi-region deployment
- [ ] Link click fraud detection

---

Built with ❤️ using AWS CDK, TypeScript, and Node.js 20

