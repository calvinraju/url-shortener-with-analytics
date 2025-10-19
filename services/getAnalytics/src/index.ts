import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { Logger } from '@aws-lambda-powertools/logger';
import { Tracer } from '@aws-lambda-powertools/tracer';
import { Metrics, MetricUnits } from '@aws-lambda-powertools/metrics';
import {
  validateDateRange,
  getDateRange,
  successResponse,
  Errors,
  loadConfig,
  getCorsHeaders,
} from '@urlsa/lib';

// Robust environment variable reading with fallbacks
const LINKS_TABLE = process.env.LINKS_TABLE ?? process.env.TABLE_NAME!;
const CLICKS_TABLE = process.env.CLICKS_TABLE_NAME ?? process.env.CLICKS_TABLE!;

const logger = new Logger({ serviceName: 'getAnalytics' });
const tracer = new Tracer({ serviceName: 'getAnalytics' });
const metrics = new Metrics({ namespace: 'UrlShortener', serviceName: 'getAnalytics' });

const client = tracer.captureAWSv3Client(new DynamoDBClient({}));
const docClient = DynamoDBDocumentClient.from(client);

// Helper functions for date handling and partition queries
const dayStr = (d: Date) => d.toISOString().slice(0, 10);

function* eachDay(from: Date, to: Date) {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));
  for (; d <= end; d.setUTCDate(d.getUTCDate() + 1)) yield dayStr(d);
}

// Day key builder that matches the writer (resolveRedirect)
const dayKey = (code: string, day: string) => `${code}#${day}`;

type ClickItem = {
  pk: string;
  sk: string;
  shortCode: string;
  timestamp: string;
  country?: string;
  userAgent?: string;
  ip?: string;
  requestId: string;
};

async function fetchClicks(
  doc: DynamoDBDocumentClient,
  table: string,
  code: string,
  from: Date,
  to: Date
): Promise<{ items: ClickItem[], totalCount: number, dailyCounts: Map<string, number> }> {
  const all: ClickItem[] = [];
  let totalCount = 0;
  const dailyCounts = new Map<string, number>();
  
  // For each day between `from` and `to`, build dayKey
  for (const day of eachDay(from, to)) {
    const dayKey = `${code}#${day}`;
    logger.info('Querying dayKey', { dayKey });
    
    let ExclusiveStartKey: Record<string, any> | undefined = undefined;
    let dayCount = 0;
    
    // Query with partition only (no sort key conditions)
    do {
      const res: any = await doc.send(new QueryCommand({
        TableName: table,
        KeyConditionExpression: "pk = :p",
        ExpressionAttributeValues: { ":p": dayKey },
        ProjectionExpression: "shortCode, #ts, country, userAgent, ip, requestId",
        ExpressionAttributeNames: { "#ts": "timestamp" },
        ConsistentRead: true,
        ExclusiveStartKey,
      }));
      
      const items = (res.Items ?? []) as any[];
      dayCount += items.length;
      
      all.push(...items as ClickItem[]);
      ExclusiveStartKey = res.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    
    totalCount += dayCount;
    if (dayCount > 0) {
      dailyCounts.set(day, dayCount);
    }
    
    logger.info('Fetched itemsCount', { itemsCount: dayCount, dayKey });
  }
  
  return { items: all, totalCount, dailyCounts };
}

export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const config = loadConfig();
  const corsHeaders = getCorsHeaders(
    event.headers.origin || event.headers.Origin,
    config.allowedOrigins
  );

  try {
    // Defensive extraction of code from multiple sources
    const code =
      event.pathParameters?.code ??
      event.path?.split('/').filter(p => p).slice(-2)[0] ?? // Get segment before 'analytics'
      event.queryStringParameters?.code ??
      null;

    if (!code) {
      logger.warn('Short code missing from request', {
        pathParameters: event.pathParameters,
        path: event.path
      });
      metrics.addMetric('InvalidRequest', MetricUnits.Count, 1);
      return {
        ...Errors.badRequest('Short code is required'),
        headers: { ...Errors.badRequest('').headers, ...corsHeaders },
      };
    }

    const shortCode = code;

    // Handle OPTIONS for CORS
    if (event.httpMethod === 'OPTIONS') {
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: '',
      };
    }

    // Get date range from query parameters
    const from = event.queryStringParameters?.from;
    const to = event.queryStringParameters?.to;

    let dateRange = getDateRange(from, to);

    // Validate date range if provided
    if (from && to) {
      const validation = validateDateRange(from, to);
      if (!validation.valid) {
        metrics.addMetric('ValidationError', MetricUnits.Count, 1);
        return {
          ...Errors.badRequest(validation.error || 'Invalid date range'),
          headers: { ...Errors.badRequest('').headers, ...corsHeaders },
        };
      }
      dateRange = { from, to };
    }

    const fromDate = new Date(dateRange.from);
    const toDate = new Date(dateRange.to);

    logger.info('Getting analytics', { 
      shortCode, 
      from: fromDate.toISOString(), 
      to: toDate.toISOString(), 
      partitions: Array.from(eachDay(fromDate, toDate)) 
    });
    metrics.addMetric('AnalyticsRequest', MetricUnits.Count, 1);

    // Get the link metadata
    const linkResult = await docClient.send(
      new GetCommand({
        TableName: LINKS_TABLE,
        Key: { shortCode },
      })
    );

    if (!linkResult.Item) {
      logger.warn('Short code not found', { shortCode });
      metrics.addMetric('NotFound', MetricUnits.Count, 1);
      return {
        ...Errors.notFound('Short URL not found'),
        headers: { ...Errors.notFound('').headers, ...corsHeaders },
      };
    }

    // Fetch clicks using proper partition queries
    const { items: allItems, totalCount, dailyCounts } = await fetchClicks(docClient, CLICKS_TABLE, shortCode, fromDate, toDate);

    // Aggregate results across all days
    // totalClicks = sum of res.Count across days
    const totalClicks = totalCount;

    // dailyBreakdown = array of { date: day, clicks: res.Count } for days with clicks > 0
    const dailyBreakdown = Array.from(dailyCounts.entries())
      .map(([date, clicks]) => ({ date, clicks }))
      .sort((a, b) => a.date.localeCompare(b.date));

    // topCountries = count by country across all items, return top N (e.g., 5)
    const byCountry = new Map<string, number>();
    for (const item of allItems) {
      const c = item.country ?? "Unknown";
      byCountry.set(c, (byCountry.get(c) ?? 0) + 1);
    }
    const topCountries = Array.from(byCountry.entries())
      .map(([country, clicks]) => ({ country, clicks }))
      .sort((a, b) => b.clicks - a.clicks)
      .slice(0, 5);

    // recentClicks = last 10 items sorted in memory by item.timestamp (descending)
    const recentClicks = allItems
      .slice()
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 10);

    logger.info('Analytics retrieved', { shortCode, totalClicks, dailyBreakdown: dailyBreakdown.length });
    metrics.addMetric('AnalyticsSuccess', MetricUnits.Count, 1);

    const response = {
      shortCode,
      longUrl: linkResult.Item.longUrl,
      createdAt: linkResult.Item.createdAt,
      dateRange,
      totalClicks,
      dailyBreakdown,
      topCountries,
      recentClicks,
    };

    return {
      ...successResponse(response),
      headers: { ...successResponse(response).headers, ...corsHeaders },
    };
  } catch (error) {
    logger.error('Error getting analytics', error as Error);
    metrics.addMetric('Error', MetricUnits.Count, 1);
    return {
      ...Errors.internalError('Failed to get analytics'),
      headers: { ...Errors.internalError('').headers, ...corsHeaders },
    };
  } finally {
    metrics.publishStoredMetrics();
  }
};

