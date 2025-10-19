#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { DataStack } from '../lib/data-stack';
import { ApiStack } from '../lib/api-stack';
import { EdgeStack } from '../lib/edge-stack';
import { MonitoringStack } from '../lib/monitoring-stack';

const app = new cdk.App();

// Explicit region configuration
const account = process.env.CDK_DEFAULT_ACCOUNT!;
const appRegion = process.env.REGION || process.env.CDK_DEFAULT_REGION || 'us-west-2';
const edgeRegion = 'us-east-1';

// Optional custom domain configuration
const allowedOrigins = process.env.ALLOWED_ORIGINS || '*';

// Data Stack - DynamoDB tables
const dataStack = new DataStack(app, 'UrlShortenerDataStack', {
  env: { account, region: appRegion },
  description: 'DynamoDB tables for URL Shortener',
});

// API Stack - Lambda functions and API Gateway
const apiStack = new ApiStack(app, 'UrlShortenerApiStack', {
  env: { account, region: appRegion },
  description: 'API Gateway and Lambda functions for URL Shortener',
  linksTable: dataStack.linksTable,
  clicksTable: dataStack.clicksTable,
  shortDomain: process.env.DOMAIN_NAME || `${account}.execute-api.${appRegion}.amazonaws.com`,
  allowedOrigins,
});

// Edge Stack - CloudFront distribution and WAF (no construct dependencies)
// Read from context (set via -c or cdk.json context)
const restApiId = app.node.tryGetContext('restApiId');
const stageName = app.node.tryGetContext('stageName') ?? 'prod';
const domainName = app.node.tryGetContext('domainName') || process.env.DOMAIN_NAME;
const hostedZoneId = app.node.tryGetContext('hostedZoneId') || process.env.HOSTED_ZONE_ID;

const edgeStack = new EdgeStack(app, 'UrlShortenerEdgeStack', {
  env: { account, region: edgeRegion },
  description: 'CloudFront distribution and WAF for URL Shortener',
  restApiId,
  apiRegion: appRegion,
  stageName,
  domainName,
  hostedZoneId,
});

// Monitoring Stack - CloudWatch dashboards and alarms
const monitoringStack = new MonitoringStack(app, 'UrlShortenerMonitoringStack', {
  env: { account, region: appRegion },
  description: 'CloudWatch dashboards and alarms for URL Shortener',
  createShortUrlFunction: apiStack.createShortUrlFunction,
  resolveRedirectFunction: apiStack.resolveRedirectFunction,
  getAnalyticsFunction: apiStack.getAnalyticsFunction,
  restApi: apiStack.restApi,
  linksTable: dataStack.linksTable,
  clicksTable: dataStack.clicksTable,
});

// Add dependencies
apiStack.addDependency(dataStack);
// Edge stack is independent - no dependency on API stack
monitoringStack.addDependency(apiStack);
monitoringStack.addDependency(dataStack);

// Tags
cdk.Tags.of(app).add('Project', 'UrlShortener');
cdk.Tags.of(app).add('ManagedBy', 'CDK');

