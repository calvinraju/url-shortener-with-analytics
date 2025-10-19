# Architecture Documentation

## Overview

This document describes the architecture of the URL Shortener with Analytics service, a production-ready serverless application built on AWS.

## High-Level Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                          Internet                                 │
└───────────────────────────────┬──────────────────────────────────┘
                                │
                    ┌───────────▼────────────┐
                    │      Route53           │
                    │  (Optional Domain)     │
                    └───────────┬────────────┘
                                │
                    ┌───────────▼────────────┐
                    │    CloudFront CDN      │
                    │  - HTTPS termination   │
                    │  - WAF protection      │
                    │  - Geo headers         │
                    └───────────┬────────────┘
                                │
                    ┌───────────▼────────────┐
                    │   API Gateway REST     │
                    │  - Rate limiting       │
                    │  - API key auth        │
                    │  - Request validation  │
                    └───────────┬────────────┘
                                │
                ┌───────────────┼───────────────┐
                │               │               │
        ┌───────▼──────┐ ┌─────▼──────┐ ┌─────▼────────┐
        │   Lambda     │ │  Lambda    │ │   Lambda     │
        │ CreateShort  │ │  Resolve   │ │  Analytics   │
        │   URL        │ │  Redirect  │ │              │
        └───────┬──────┘ └─────┬──────┘ └─────┬────────┘
                │               │               │
                └───────────────┼───────────────┘
                                │
                    ┌───────────▼────────────┐
                    │      DynamoDB          │
                    │  ┌─────────────────┐   │
                    │  │  Links Table    │   │
                    │  └─────────────────┘   │
                    │  ┌─────────────────┐   │
                    │  │  Clicks Table   │   │
                    │  └─────────────────┘   │
                    └────────────────────────┘
                                │
                    ┌───────────▼────────────┐
                    │    CloudWatch          │
                    │  - Logs                │
                    │  - Metrics             │
                    │  - Dashboards          │
                    │  - Alarms              │
                    └────────────────────────┘
                                │
                    ┌───────────▼────────────┐
                    │      X-Ray             │
                    │  - Distributed tracing │
                    │  - Performance insights│
                    └────────────────────────┘
```

## Components

### 1. CloudFront Distribution

**Purpose**: Global CDN and edge security

**Features**:
- HTTPS enforcement
- Custom domain support (via ACM certificate)
- WAF v2 integration
- Viewer country header injection
- Request/response caching policies

**Cache Policy**:
- Redirect endpoint: 0s TTL (no cache) to ensure click tracking
- Headers forwarded: CloudFront-Viewer-Country, User-Agent, X-Forwarded-For, Via

### 2. AWS WAF v2

**Purpose**: Web application firewall for security

**Rules**:
- AWS Managed Rules - Common Rule Set
- AWS Managed Rules - Known Bad Inputs

**Protection Against**:
- SQL injection
- Cross-site scripting (XSS)
- Common web exploits
- Malicious user agents

### 3. API Gateway REST API

**Purpose**: HTTP API endpoint and traffic management

**Features**:
- RESTful endpoints
- API key authentication
- Usage plans and quotas
- Request throttling
- CORS configuration
- Access logging
- X-Ray tracing

**Endpoints**:
- `POST /links` - Create short URL (authenticated)
- `GET /r/{code}` - Resolve and redirect (public)
- `GET /links/{code}/analytics` - Get analytics (authenticated)

**Rate Limits**:
- Default: 1000 req/s, burst 2000
- Per-key: 100 req/s, burst 200
- Daily quota: 10,000 requests per key

### 4. Lambda Functions

#### CreateShortUrl Function

**Runtime**: Node.js 20  
**Memory**: 512 MB  
**Timeout**: 10 seconds

**Flow**:
1. Validate request body
2. Validate URL format and safety
3. Check for custom alias or generate code
4. Generate idempotency hash from URL
5. Check if short code exists
6. Create DynamoDB item
7. Return short URL

**Error Handling**:
- 400: Invalid URL, invalid alias
- 409: Alias conflict
- 500: Database errors

#### ResolveRedirect Function

**Runtime**: Node.js 20  
**Memory**: 512 MB  
**Timeout**: 10 seconds

**Flow**:
1. Extract short code from path
2. Get link from DynamoDB
3. Extract analytics headers (country, UA, IP)
4. Atomically increment click count
5. Write click event to Clicks table
6. Return 301 redirect

**Error Handling**:
- 404: Short code not found
- 500: Database errors

#### GetAnalytics Function

**Runtime**: Node.js 20  
**Memory**: 512 MB  
**Timeout**: 10 seconds

**Flow**:
1. Validate short code
2. Parse and validate date range
3. Get link metadata
4. Query clicks for date range
5. Aggregate data (daily, countries, recent)
6. Return analytics response

**Error Handling**:
- 400: Invalid date range
- 404: Short code not found
- 500: Database errors

### 5. DynamoDB Tables

#### Links Table

**Billing**: On-demand (pay per request)  
**Encryption**: AWS managed  
**Backup**: Point-in-time recovery enabled  
**Deletion**: Retain (not deleted with stack)

**Schema**:
```
PK: shortCode (String)
Attributes:
  - longUrl: String
  - createdAt: String (ISO 8601)
  - owner: String
  - totalClicks: Number

GSI1:
  PK: owner (String)
  SK: createdAt (String)
  Projection: ALL
```

**Access Patterns**:
- Get link by short code (primary key)
- Query links by owner (GSI1)
- Update click count (atomic increment)

#### Clicks Table

**Billing**: On-demand (pay per request)  
**Encryption**: AWS managed  
**Backup**: Point-in-time recovery enabled  
**TTL**: Enabled (optional cleanup)

**Schema**:
```
PK: shortCode#yyyy-mm-dd (String)
SK: requestId (String)
Attributes:
  - shortCode: String
  - timestamp: String (ISO 8601)
  - country: String
  - userAgent: String
  - ip: String
  - ttl: Number (optional)
```

**Access Patterns**:
- Query clicks by short code and date range
- Insert click events (high write throughput)

**Composite Key Design**:
- Enables efficient date-based queries
- Prevents hot partitions
- Supports data retention via TTL

### 6. CloudWatch Monitoring

#### Logs
- Lambda execution logs (7-day retention)
- API Gateway access logs (7-day retention)
- Structured JSON logging via Powertools

#### Metrics
- Lambda: Invocations, Errors, Duration, Throttles
- API Gateway: Count, 4xx, 5xx, Latency
- DynamoDB: Consumed capacity, throttles
- Custom: LinkCreated, RedirectSuccess, Country_*

#### Dashboard
- Lambda performance (invocations, errors, p50/p95)
- API Gateway health (requests, errors, latency)
- DynamoDB capacity usage
- Business metrics (links created, clicks tracked)

#### Alarms
- Lambda errors > 0 (CreateShortUrl)
- Lambda errors > 10 in 10 min (ResolveRedirect)
- Lambda p95 > 500ms
- API 5xx rate > 1%

### 7. X-Ray Tracing

**Coverage**: All Lambda functions and API Gateway

**Insights**:
- End-to-end request tracing
- Service dependency map
- Performance bottleneck identification
- Error rate tracking

## Data Flow

### Create Short URL Flow

```
1. Client → CloudFront → API Gateway (POST /links)
2. API Gateway validates API key
3. Lambda validates URL and alias
4. Lambda generates or checks short code
5. Lambda writes to Links table
6. Lambda returns short URL
7. Response → API Gateway → CloudFront → Client
```

### Redirect Flow

```
1. User clicks short link
2. Request → CloudFront → API Gateway (GET /r/{code})
3. Lambda gets link from Links table
4. Lambda extracts geo/UA headers from CloudFront
5. Lambda increments click count (atomic)
6. Lambda writes click event to Clicks table
7. Lambda returns 301 redirect
8. CloudFront forwards redirect to client
9. Client browser follows redirect to long URL
```

### Analytics Flow

```
1. Client → CloudFront → API Gateway (GET /links/{code}/analytics)
2. API Gateway validates API key
3. Lambda validates date range
4. Lambda gets link from Links table
5. Lambda queries Clicks table for date range
6. Lambda aggregates data:
   - Daily breakdown
   - Country stats
   - Recent clicks
7. Lambda returns analytics JSON
8. Response → API Gateway → CloudFront → Client
```

## Security Architecture

### Defense in Depth

**Layer 1 - Edge**:
- CloudFront HTTPS only
- WAF managed rules
- DDoS protection (AWS Shield Standard)

**Layer 2 - API Gateway**:
- API key authentication
- Usage plans and throttling
- CORS restrictions
- Request size limits

**Layer 3 - Lambda**:
- Input validation
- URL safety checks
- IAM execution roles (least privilege)
- No public internet access

**Layer 4 - Data**:
- DynamoDB encryption at rest
- Encryption in transit (TLS)
- IAM permissions (principle of least privilege)

### IAM Roles

**CreateShortUrl Lambda**:
- `dynamodb:GetItem` on Links table
- `dynamodb:PutItem` on Links table

**ResolveRedirect Lambda**:
- `dynamodb:GetItem` on Links table
- `dynamodb:UpdateItem` on Links table
- `dynamodb:PutItem` on Clicks table

**GetAnalytics Lambda**:
- `dynamodb:GetItem` on Links table
- `dynamodb:Query` on Clicks table

## Scalability

### Horizontal Scaling

- **Lambda**: Auto-scales to 1000 concurrent executions (default)
- **DynamoDB**: On-demand billing scales automatically
- **API Gateway**: 10,000 RPS per region (soft limit)
- **CloudFront**: Global edge network

### Performance Optimizations

- **Cold Start Mitigation**: Node.js 20 (faster startup), esbuild bundling
- **Connection Reuse**: AWS SDK client instantiation outside handler
- **Atomic Operations**: DynamoDB conditional writes and atomic counters
- **Efficient Queries**: Composite keys for date-based queries

### Capacity Planning

For 1M redirects/day:
- **Lambda executions**: ~1M
- **DynamoDB writes**: ~1M to Clicks, ~1M updates to Links
- **DynamoDB reads**: ~1M from Links
- **API Gateway requests**: ~1M
- **CloudFront requests**: ~1M

Estimated cost: ~$30-50/month

## High Availability

### Service SLAs

- **CloudFront**: 99.9%
- **API Gateway**: 99.95%
- **Lambda**: 99.95%
- **DynamoDB**: 99.99% (Global Tables: 99.999%)

### Design for HA

- **Multi-AZ**: DynamoDB and Lambda run in multiple AZs
- **Regional**: All services are regional (can be multi-region)
- **No SPOF**: Fully managed services, no single points of failure
- **Graceful Degradation**: Analytics queries have date limits

### Disaster Recovery

**RTO**: < 1 hour (re-deploy CDK stacks)  
**RPO**: 0 (DynamoDB point-in-time recovery)

**Backup Strategy**:
1. Enable DynamoDB point-in-time recovery (done)
2. Store CDK code in Git (done)
3. Export CloudWatch dashboards (done)
4. Document manual recovery procedures (this doc)

## Observability

### Logging Strategy

**Structured Logging**:
- JSON format
- Correlation IDs
- Trace IDs from X-Ray
- Contextual metadata

**Log Levels**:
- INFO: Normal operations
- WARN: Validation failures, not found
- ERROR: Unexpected errors, database failures

### Monitoring Strategy

**Metrics to Watch**:
- Error rate > 1%
- P95 latency > 500ms
- Throttles > 0
- DynamoDB consumed capacity approaching limits

**Alerting**:
- SNS topic for alarms
- Email notifications (configured post-deployment)
- Integration with PagerDuty/Slack (future)

## Cost Optimization

### Current Optimizations

- **On-demand DynamoDB**: Pay only for what you use
- **Lambda right-sizing**: 512MB memory (balanced cost/performance)
- **CloudWatch log retention**: 7 days (not forever)
- **No NAT Gateway**: Lambdas don't need internet access

### Future Optimizations

- **Reserved DynamoDB capacity**: If traffic becomes predictable
- **Lambda reserved concurrency**: If cold starts become an issue
- **CloudWatch Logs insights**: Query logs instead of exporting
- **S3 log archival**: Move old access logs to Glacier

## Future Enhancements

### Phase 2
- [ ] Link expiration
- [ ] Password-protected links
- [ ] QR code generation
- [ ] Link preview API

### Phase 3
- [ ] Multi-region deployment (Global Tables)
- [ ] Real-time analytics (Kinesis + Lambda)
- [ ] Admin dashboard (React SPA + S3 + CloudFront)
- [ ] User authentication (Cognito)

### Phase 4
- [ ] API versioning
- [ ] GraphQL API
- [ ] Webhook notifications
- [ ] Link click fraud detection
- [ ] A/B testing support

## Appendix

### Technology Stack

- **Language**: TypeScript
- **Runtime**: Node.js 20
- **Framework**: AWS CDK
- **Testing**: Vitest
- **Load Testing**: k6
- **CI/CD**: GitHub Actions
- **Observability**: AWS Powertools for Lambda

### Service Limits

- **Lambda**: 1000 concurrent executions (default)
- **API Gateway**: 10,000 RPS (soft limit)
- **DynamoDB**: Unlimited reads/writes (on-demand)
- **CloudFront**: No limits
- **WAF**: 1500 WCUs per region

### Related Documentation

- [README.md](README.md) - Getting started
- [DEPLOYMENT.md](DEPLOYMENT.md) - Deployment guide
- [openapi.yaml](openapi.yaml) - API specification
- [AWS Well-Architected Framework](https://aws.amazon.com/architecture/well-architected/)



