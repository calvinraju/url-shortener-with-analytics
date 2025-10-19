import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import * as path from 'path';

export interface ApiStackProps extends cdk.StackProps {
  linksTable: dynamodb.Table;
  clicksTable: dynamodb.Table;
  shortDomain: string;
  allowedOrigins: string;
}

export class ApiStack extends cdk.Stack {
  public readonly createShortUrlFunction: lambda.Function;
  public readonly resolveRedirectFunction: lambda.Function;
  public readonly getAnalyticsFunction: lambda.Function;
  public readonly restApi: apigateway.RestApi;
  public readonly apiUrl: string;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);

    const { linksTable, clicksTable, shortDomain, allowedOrigins } = props;

    // Calculate paths from repo root (infra/dist/lib -> repo root)
    const repoRoot = path.resolve(__dirname, '../../..');

    // Common Lambda environment variables (with both naming conventions for robustness)
    const commonEnv = {
      LINKS_TABLE: linksTable.tableName,
      TABLE_NAME: linksTable.tableName,
      CLICKS_TABLE: clicksTable.tableName,
      CLICKS_TABLE_NAME: clicksTable.tableName,
      SHORT_DOMAIN: shortDomain,
      ALLOWED_ORIGINS: allowedOrigins,
      ENVIRONMENT: 'production',
      POWERTOOLS_SERVICE_NAME: 'url-shortener',
      POWERTOOLS_METRICS_NAMESPACE: 'UrlShortener',
      LOG_LEVEL: 'INFO',
    };

    // Common bundling configuration
    const commonBundling = {
      minify: true,
      sourceMap: true,
      target: 'node20',
    };

    // Create Short URL Lambda
    this.createShortUrlFunction = new NodejsFunction(this, 'CreateShortUrlFunction', {
      runtime: lambda.Runtime.NODEJS_20_X,
      entry: path.join(repoRoot, 'services', 'createShortUrl', 'src', 'index.ts'),
      handler: 'handler',
      functionName: 'UrlShortener-CreateShortUrl',
      description: 'Create short URLs',
      memorySize: 512,
      timeout: cdk.Duration.seconds(10),
      tracing: lambda.Tracing.ACTIVE,
      logRetention: logs.RetentionDays.ONE_WEEK,
      environment: commonEnv,
      bundling: {
        ...commonBundling,
        tsconfig: path.join(repoRoot, 'services', 'createShortUrl', 'tsconfig.json'),
      },
    });

    linksTable.grantReadWriteData(this.createShortUrlFunction);

    // Resolve Redirect Lambda
    this.resolveRedirectFunction = new NodejsFunction(this, 'ResolveRedirectFunction', {
      runtime: lambda.Runtime.NODEJS_20_X,
      entry: path.join(repoRoot, 'services', 'resolveRedirect', 'src', 'index.ts'),
      handler: 'handler',
      functionName: 'UrlShortener-ResolveRedirect',
      description: 'Resolve short URLs and redirect',
      memorySize: 512,
      timeout: cdk.Duration.seconds(10),
      tracing: lambda.Tracing.ACTIVE,
      logRetention: logs.RetentionDays.ONE_WEEK,
      environment: commonEnv,
      bundling: {
        ...commonBundling,
        tsconfig: path.join(repoRoot, 'services', 'resolveRedirect', 'tsconfig.json'),
      },
    });

    linksTable.grantReadWriteData(this.resolveRedirectFunction);
    clicksTable.grantWriteData(this.resolveRedirectFunction);

    // Get Analytics Lambda
    this.getAnalyticsFunction = new NodejsFunction(this, 'GetAnalyticsFunction', {
      runtime: lambda.Runtime.NODEJS_20_X,
      entry: path.join(repoRoot, 'services', 'getAnalytics', 'src', 'index.ts'),
      handler: 'handler',
      functionName: 'UrlShortener-GetAnalytics',
      description: 'Get analytics for short URLs',
      memorySize: 512,
      timeout: cdk.Duration.seconds(10),
      tracing: lambda.Tracing.ACTIVE,
      logRetention: logs.RetentionDays.ONE_WEEK,
      environment: commonEnv,
      bundling: {
        ...commonBundling,
        tsconfig: path.join(repoRoot, 'services', 'getAnalytics', 'tsconfig.json'),
      },
    });

    linksTable.grantReadData(this.getAnalyticsFunction);
    clicksTable.grantReadData(this.getAnalyticsFunction);

    // API Gateway
    const logGroup = new logs.LogGroup(this, 'ApiGatewayLogs', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.restApi = new apigateway.RestApi(this, 'UrlShortenerApi', {
      restApiName: 'UrlShortenerApi',
      description: 'URL Shortener REST API',
      deployOptions: {
        stageName: 'prod',
        tracingEnabled: true,
        accessLogDestination: new apigateway.LogGroupLogDestination(logGroup),
        accessLogFormat: apigateway.AccessLogFormat.jsonWithStandardFields({
          caller: true,
          httpMethod: true,
          ip: true,
          protocol: true,
          requestTime: true,
          resourcePath: true,
          responseLength: true,
          status: true,
          user: true,
        }),
        throttlingBurstLimit: 2000,
        throttlingRateLimit: 1000,
      },
      defaultCorsPreflightOptions: {
        allowOrigins: allowedOrigins === '*' ? apigateway.Cors.ALL_ORIGINS : allowedOrigins.split(','),
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: ['Content-Type', 'X-Api-Key', 'Authorization'],
      },
    });

    // API Key for authenticated endpoints
    const apiKey = this.restApi.addApiKey('ApiKey', {
      apiKeyName: 'UrlShortenerApiKey',
      description: 'API Key for URL Shortener',
    });

    // Usage plan
    const usagePlan = this.restApi.addUsagePlan('UsagePlan', {
      name: 'UrlShortenerUsagePlan',
      description: 'Usage plan for URL Shortener API',
      throttle: {
        rateLimit: 100,
        burstLimit: 200,
      },
      quota: {
        limit: 10000,
        period: apigateway.Period.DAY,
      },
    });

    usagePlan.addApiKey(apiKey);
    usagePlan.addApiStage({
      stage: this.restApi.deploymentStage,
    });

    // API Routes
    // POST /links - Create short URL (requires API key)
    const links = this.restApi.root.addResource('links');
    links.addMethod('POST', new apigateway.LambdaIntegration(this.createShortUrlFunction, {
      proxy: true,
    }), {
      apiKeyRequired: true,
    });

    // GET /r/{code} - Resolve redirect (public)
    const r = this.restApi.root.addResource('r');
    const code = r.addResource('{code}');
    code.addMethod('GET', new apigateway.LambdaIntegration(this.resolveRedirectFunction, {
      proxy: true,
    }), {
      apiKeyRequired: false,
      authorizationType: apigateway.AuthorizationType.NONE,
    });
    
    // HEAD /r/{code} - Check redirect without following (for curl -I)
    code.addMethod('HEAD', new apigateway.LambdaIntegration(this.resolveRedirectFunction, {
      proxy: true,
    }), {
      apiKeyRequired: false,
      authorizationType: apigateway.AuthorizationType.NONE,
    });

    // GET /links/{code}/analytics - Get analytics (requires API key)
    const analyticsResource = links.addResource('{code}').addResource('analytics');
    analyticsResource.addMethod('GET', new apigateway.LambdaIntegration(this.getAnalyticsFunction, {
      proxy: true,
    }), {
      apiKeyRequired: true,
    });

    this.apiUrl = this.restApi.url;

    // Outputs
    new cdk.CfnOutput(this, 'ApiUrl', {
      value: this.apiUrl,
      description: 'API Gateway URL',
      exportName: 'ApiUrl',
    });

    new cdk.CfnOutput(this, 'RestApiId', {
      value: this.restApi.restApiId,
      description: 'REST API ID',
    });

    new cdk.CfnOutput(this, 'StageName', {
      value: this.restApi.deploymentStage.stageName,
      description: 'API Stage Name',
    });

    new cdk.CfnOutput(this, 'ApiRegion', {
      value: this.region,
      description: 'API Region',
    });

    new cdk.CfnOutput(this, 'ApiKeyId', {
      value: apiKey.keyId,
      description: 'API Key ID',
      exportName: 'ApiKeyId',
    });
  }
}

