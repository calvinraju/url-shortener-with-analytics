import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, UpdateCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { Logger } from '@aws-lambda-powertools/logger';
import { Tracer } from '@aws-lambda-powertools/tracer';
import { Metrics, MetricUnits } from '@aws-lambda-powertools/metrics';
import { randomBytes } from 'crypto';
import { redirectResponse, Errors, loadConfig } from '@urlsa/lib';

// Robust environment variable reading with fallbacks
const LINKS_TABLE = process.env.LINKS_TABLE ?? process.env.TABLE_NAME!;
const CLICKS_TABLE = process.env.CLICKS_TABLE_NAME ?? process.env.CLICKS_TABLE!;

const logger = new Logger({ serviceName: 'resolveRedirect' });
const tracer = new Tracer({ serviceName: 'resolveRedirect' });
const metrics = new Metrics({ namespace: 'UrlShortener', serviceName: 'resolveRedirect' });

const client = tracer.captureAWSv3Client(new DynamoDBClient({}));
const docClient = DynamoDBDocumentClient.from(client);

export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const config = loadConfig();

  try {
    // Defensive extraction of code from multiple sources
    const code =
      event.pathParameters?.code ??
      event.path?.split('/').pop() ??
      event.queryStringParameters?.code ??
      null;
    
    if (!code) {
      logger.warn('Short code missing from request', { 
        pathParameters: event.pathParameters,
        path: event.path 
      });
      metrics.addMetric('InvalidRequest', MetricUnits.Count, 1);
      return Errors.badRequest('Short code is required');
    }

    const shortCode = code;

    logger.info('Resolving redirect', { shortCode });
    metrics.addMetric('RedirectRequest', MetricUnits.Count, 1);

    // Get the link from DynamoDB
    const result = await docClient.send(
      new GetCommand({
        TableName: LINKS_TABLE,
        Key: { shortCode },
      })
    );

    if (!result.Item) {
      logger.warn('Short code not found', { shortCode });
      metrics.addMetric('NotFound', MetricUnits.Count, 1);
      return Errors.notFound('Short URL not found');
    }

    const longUrl = result.Item.longUrl;

    // Extract analytics data from headers
    const country = event.headers['CloudFront-Viewer-Country'] || 
                    event.headers['cloudfront-viewer-country'] || 
                    'Unknown';
    const userAgent = event.headers['User-Agent'] || 
                      event.headers['user-agent'] || 
                      'Unknown';
    const ip = event.headers['X-Forwarded-For']?.split(',')[0]?.trim() || 
               event.requestContext?.identity?.sourceIp || 
               'Unknown';

    // Increment click count atomically
    await docClient.send(
      new UpdateCommand({
        TableName: LINKS_TABLE,
        Key: { shortCode },
        UpdateExpression: 'ADD totalClicks :one',
        ExpressionAttributeValues: {
          ':one': 1,
        },
      })
    );

    // Record click event
    const requestId = randomBytes(8).toString('hex');
    const timestamp = new Date().toISOString();
    const date = timestamp.split('T')[0];

    await docClient.send(
      new PutCommand({
        TableName: CLICKS_TABLE,
        Item: {
          pk: `${shortCode}#${date}`,
          sk: requestId,
          shortCode,
          requestId,
          timestamp,
          country,
          userAgent,
          ip,
        },
      })
    );

    logger.info('Redirect successful', { shortCode, longUrl, country });
    metrics.addMetric('RedirectSuccess', MetricUnits.Count, 1);
    metrics.addMetric(`Country_${country}`, MetricUnits.Count, 1);

    return redirectResponse(longUrl, true);
  } catch (error) {
    logger.error('Error resolving redirect', error as Error);
    metrics.addMetric('Error', MetricUnits.Count, 1);
    return Errors.internalError('Failed to resolve redirect');
  } finally {
    metrics.publishStoredMetrics();
  }
};

