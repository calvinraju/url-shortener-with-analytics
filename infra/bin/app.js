#!/usr/bin/env node
"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
require("source-map-support/register");
const cdk = __importStar(require("aws-cdk-lib"));
const data_stack_1 = require("../lib/data-stack");
const api_stack_1 = require("../lib/api-stack");
const edge_stack_1 = require("../lib/edge-stack");
const monitoring_stack_1 = require("../lib/monitoring-stack");
const app = new cdk.App();
const env = {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION || 'us-east-1',
};
// Optional custom domain configuration
const domainName = process.env.DOMAIN_NAME; // e.g., short.example.com
const hostedZoneId = process.env.HOSTED_ZONE_ID;
const allowedOrigins = process.env.ALLOWED_ORIGINS || '*';
// Data Stack - DynamoDB tables
const dataStack = new data_stack_1.DataStack(app, 'UrlShortenerDataStack', {
    env,
    description: 'DynamoDB tables for URL Shortener',
});
// API Stack - Lambda functions and API Gateway
const apiStack = new api_stack_1.ApiStack(app, 'UrlShortenerApiStack', {
    env,
    description: 'API Gateway and Lambda functions for URL Shortener',
    linksTable: dataStack.linksTable,
    clicksTable: dataStack.clicksTable,
    shortDomain: domainName || `${env.account}.execute-api.${env.region}.amazonaws.com`,
    allowedOrigins,
});
// Edge Stack - CloudFront distribution and WAF
const edgeStack = new edge_stack_1.EdgeStack(app, 'UrlShortenerEdgeStack', {
    env: {
        ...env,
        region: 'us-east-1', // CloudFront and WAF v2 must be in us-east-1
    },
    description: 'CloudFront distribution and WAF for URL Shortener',
    apiGatewayUrl: apiStack.apiUrl,
    domainName,
    hostedZoneId,
});
// Monitoring Stack - CloudWatch dashboards and alarms
const monitoringStack = new monitoring_stack_1.MonitoringStack(app, 'UrlShortenerMonitoringStack', {
    env,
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
edgeStack.addDependency(apiStack);
monitoringStack.addDependency(apiStack);
monitoringStack.addDependency(dataStack);
// Tags
cdk.Tags.of(app).add('Project', 'UrlShortener');
cdk.Tags.of(app).add('ManagedBy', 'CDK');
//# sourceMappingURL=app.js.map