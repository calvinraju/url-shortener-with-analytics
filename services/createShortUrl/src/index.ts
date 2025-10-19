import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { Logger } from '@aws-lambda-powertools/logger';
import { Tracer } from '@aws-lambda-powertools/tracer';
import { Metrics, MetricUnits } from '@aws-lambda-powertools/metrics';
import {
  generateShortCode,
  generateIdempotencyHash,
  validateUrl,
  validateCustomAlias,
  isValidAlias,
  successResponse,
  Errors,
  loadConfig,
  getCorsHeaders,
} from '@urlsa/lib';

// Robust environment variable reading with fallbacks
const LINKS_TABLE = process.env.LINKS_TABLE ?? process.env.TABLE_NAME!;
const CLICKS_TABLE = process.env.CLICKS_TABLE ?? process.env.CLICKS_TABLE_NAME!;

const logger = new Logger({ serviceName: 'createShortUrl' });
const tracer = new Tracer({ serviceName: 'createShortUrl' });
const metrics = new Metrics({ namespace: 'UrlShortener', serviceName: 'createShortUrl' });

const client = tracer.captureAWSv3Client(new DynamoDBClient({}));
const docClient = DynamoDBDocumentClient.from(client);

interface CreateLinkRequest {
  longUrl: string;
  alias?: string;
  forceNew?: boolean;
  owner?: string;
}

interface CreateLinkResponse {
  shortCode: string;
  shortUrl: string;
  longUrl: string;
  createdAt: string;
}

export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const config = loadConfig();
  const corsHeaders = getCorsHeaders(
    event.headers.origin || event.headers.Origin,
    config.allowedOrigins
  );

  try {
    logger.info('Creating short URL', { path: event.path, method: event.httpMethod });
    metrics.addMetric('CreateLinkRequest', MetricUnits.Count, 1);

    // Handle OPTIONS for CORS
    if (event.httpMethod === 'OPTIONS') {
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: '',
      };
    }

    // Parse request body
    if (!event.body) {
      metrics.addMetric('ValidationError', MetricUnits.Count, 1);
      return {
        ...Errors.badRequest('Request body is required'),
        headers: { ...Errors.badRequest('').headers, ...corsHeaders },
      };
    }

    let request: CreateLinkRequest;
    try {
      request = JSON.parse(event.body);
    } catch (e) {
      metrics.addMetric('ValidationError', MetricUnits.Count, 1);
      return {
        ...Errors.badRequest('Invalid JSON in request body'),
        headers: { ...Errors.badRequest('').headers, ...corsHeaders },
      };
    }

    // Validate URL
    const urlValidation = validateUrl(request.longUrl);
    if (!urlValidation.valid) {
      metrics.addMetric('ValidationError', MetricUnits.Count, 1);
      return {
        ...Errors.badRequest(urlValidation.error || 'Invalid URL'),
        headers: { ...Errors.badRequest('').headers, ...corsHeaders },
      };
    }

    // Validate alias if provided
    if (request.alias) {
      if (!isValidAlias(request.alias)) {
        metrics.addMetric('ValidationError', MetricUnits.Count, 1);
        return {
          ...Errors.badRequest('Alias must be 3-32 characters, alphanumeric and dashes only'),
          headers: { ...Errors.badRequest('').headers, ...corsHeaders },
        };
      }
    }

    // Determine short code based on request parameters
    let shortCode: string;
    let isCustomAlias = false;

    if (request.alias) {
      // Use provided alias
      shortCode = request.alias;
      isCustomAlias = true;
    } else if (request.forceNew) {
      // Generate random code for forceNew
      shortCode = generateShortCode(7);
    } else {
      // Generate deterministic code for idempotency
      shortCode = generateIdempotencyHash(request.longUrl);
    }

    // Handle idempotency and conflicts based on request type
    if (request.alias) {
      // For alias requests, check if alias is already taken
      const existingItem = await docClient.send(
        new GetCommand({
          TableName: LINKS_TABLE,
          Key: { shortCode },
        })
      );

      if (existingItem.Item) {
        logger.warn('Alias already exists', { alias: request.alias });
        metrics.addMetric('AliasConflict', MetricUnits.Count, 1);
        return {
          statusCode: 409,
          headers: {
            'Content-Type': 'application/problem+json',
            ...corsHeaders,
          },
          body: JSON.stringify({
            type: 'https://example.com/problems/alias-conflict',
            title: 'AliasConflict',
            detail: 'Alias already in use',
            alias: request.alias,
          }),
        };
      }
    } else if (!request.forceNew) {
      // For regular requests (no alias, no forceNew), check for idempotency via longUrl GSI
      const existingItem = await docClient.send(
        new GetCommand({
          TableName: LINKS_TABLE,
          Key: { shortCode },
        })
      );

      if (existingItem.Item && existingItem.Item.longUrl === request.longUrl) {
        logger.info('Returning existing short code for URL', { shortCode });
        metrics.addMetric('IdempotentRequest', MetricUnits.Count, 1);
        
        // Build short URL with fallback logic
        let shortUrl: string;
        if (config.shortDomain) {
          shortUrl = `https://${config.shortDomain}/r/${shortCode}`;
        } else {
          // Fallback to API Gateway domain
          const domainName = event.requestContext.domainName;
          const stage = event.requestContext.stage;
          shortUrl = `https://${domainName}/${stage}/r/${shortCode}`;
        }

        const response: CreateLinkResponse = {
          shortCode,
          shortUrl,
          longUrl: request.longUrl,
          createdAt: existingItem.Item.createdAt,
        };

        return {
          ...successResponse(response, 200),
          headers: { ...successResponse(response).headers, ...corsHeaders },
        };
      }
    }

    // For forceNew or when no existing item found, generate new random code if needed
    if (!request.alias && !request.forceNew) {
      // Check if the deterministic code is already taken by a different URL
      const existingItem = await docClient.send(
        new GetCommand({
          TableName: LINKS_TABLE,
          Key: { shortCode },
        })
      );

      if (existingItem.Item) {
        // Generate a new random code
        shortCode = generateShortCode(7);
        
        // Retry logic for collision (rare)
        let retries = 0;
        while (retries < 5) {
          const check = await docClient.send(
            new GetCommand({
              TableName: LINKS_TABLE,
              Key: { shortCode },
            })
          );
          if (!check.Item) break;
          shortCode = generateShortCode(7);
          retries++;
        }
      }
    }

    // Create the link with conditional expression to prevent overwrites
    const now = new Date().toISOString();
    const item = {
      shortCode,
      longUrl: request.longUrl,
      createdAt: now,
      owner: request.owner || 'anonymous',
      totalClicks: 0,
    };

    try {
      await docClient.send(
        new PutCommand({
          TableName: LINKS_TABLE,
          Item: item,
          ConditionExpression: 'attribute_not_exists(shortCode)',
        })
      );
    } catch (error: any) {
      if (error.name === 'ConditionalCheckFailedException') {
        // Handle race condition - code was created between our check and create
        if (request.alias) {
          logger.warn('Alias conflict during creation', { alias: request.alias });
          metrics.addMetric('AliasConflict', MetricUnits.Count, 1);
          return {
            statusCode: 409,
            headers: {
              'Content-Type': 'application/problem+json',
              ...corsHeaders,
            },
            body: JSON.stringify({
              type: 'https://example.com/problems/alias-conflict',
              title: 'AliasConflict',
              detail: 'Alias already in use',
              alias: request.alias,
            }),
          };
        } else {
          // For random codes, generate a new one and retry once
          shortCode = generateShortCode(7);
          item.shortCode = shortCode;
          
          await docClient.send(
            new PutCommand({
              TableName: LINKS_TABLE,
              Item: item,
              ConditionExpression: 'attribute_not_exists(shortCode)',
            })
          );
        }
      } else {
        throw error;
      }
    }

    logger.info('Created short URL', { shortCode, longUrl: request.longUrl });
    metrics.addMetric('LinkCreated', MetricUnits.Count, 1);

    // Build short URL with fallback logic
    let shortUrl: string;
    if (config.shortDomain) {
      shortUrl = `https://${config.shortDomain}/r/${shortCode}`;
    } else {
      // Fallback to API Gateway domain
      const domainName = event.requestContext.domainName;
      const stage = event.requestContext.stage;
      shortUrl = `https://${domainName}/${stage}/r/${shortCode}`;
    }

    const response: CreateLinkResponse = {
      shortCode,
      shortUrl,
      longUrl: request.longUrl,
      createdAt: now,
    };

    return {
      ...successResponse(response, 201),
      headers: { ...successResponse(response, 201).headers, ...corsHeaders },
    };
  } catch (error) {
    logger.error('Error creating short URL', error as Error);
    metrics.addMetric('Error', MetricUnits.Count, 1);

    return {
      ...Errors.internalError('Failed to create short URL'),
      headers: { ...Errors.internalError('').headers, ...corsHeaders },
    };
  } finally {
    metrics.publishStoredMetrics();
  }
};

