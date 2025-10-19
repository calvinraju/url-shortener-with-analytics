import * as cdk from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as actions from 'aws-cdk-lib/aws-cloudwatch-actions';
import { Construct } from 'constructs';

export interface MonitoringStackProps extends cdk.StackProps {
  createShortUrlFunction: lambda.Function;
  resolveRedirectFunction: lambda.Function;
  getAnalyticsFunction: lambda.Function;
  restApi: apigateway.RestApi;
  linksTable: dynamodb.Table;
  clicksTable: dynamodb.Table;
}

export class MonitoringStack extends cdk.Stack {
  public readonly dashboard: cloudwatch.Dashboard;
  public readonly alarmTopic: sns.Topic;

  constructor(scope: Construct, id: string, props: MonitoringStackProps) {
    super(scope, id, props);

    const {
      createShortUrlFunction,
      resolveRedirectFunction,
      getAnalyticsFunction,
      restApi,
      linksTable,
      clicksTable,
    } = props;

    // SNS topic for alarms
    this.alarmTopic = new sns.Topic(this, 'AlarmTopic', {
      topicName: 'UrlShortenerAlarms',
      displayName: 'URL Shortener Alarms',
    });

    // CloudWatch Dashboard
    this.dashboard = new cloudwatch.Dashboard(this, 'Dashboard', {
      dashboardName: 'UrlShortener',
    });

    // Lambda Metrics
    const createInvocations = createShortUrlFunction.metricInvocations({
      period: cdk.Duration.minutes(5),
    });
    const createErrors = createShortUrlFunction.metricErrors({ period: cdk.Duration.minutes(5) });
    const createDuration = createShortUrlFunction.metricDuration({
      period: cdk.Duration.minutes(5),
    });

    const redirectInvocations = resolveRedirectFunction.metricInvocations({
      period: cdk.Duration.minutes(5),
    });
    const redirectErrors = resolveRedirectFunction.metricErrors({
      period: cdk.Duration.minutes(5),
    });
    const redirectDuration = resolveRedirectFunction.metricDuration({
      period: cdk.Duration.minutes(5),
    });

    const analyticsInvocations = getAnalyticsFunction.metricInvocations({
      period: cdk.Duration.minutes(5),
    });
    const analyticsErrors = getAnalyticsFunction.metricErrors({
      period: cdk.Duration.minutes(5),
    });
    const analyticsDuration = getAnalyticsFunction.metricDuration({
      period: cdk.Duration.minutes(5),
    });

    // API Gateway Metrics
    const api4xx = new cloudwatch.Metric({
      namespace: 'AWS/ApiGateway',
      metricName: '4XXError',
      dimensionsMap: {
        ApiName: restApi.restApiName,
      },
      statistic: 'Sum',
      period: cdk.Duration.minutes(5),
    });

    const api5xx = new cloudwatch.Metric({
      namespace: 'AWS/ApiGateway',
      metricName: '5XXError',
      dimensionsMap: {
        ApiName: restApi.restApiName,
      },
      statistic: 'Sum',
      period: cdk.Duration.minutes(5),
    });

    const apiLatency = new cloudwatch.Metric({
      namespace: 'AWS/ApiGateway',
      metricName: 'Latency',
      dimensionsMap: {
        ApiName: restApi.restApiName,
      },
      statistic: 'Average',
      period: cdk.Duration.minutes(5),
    });

    const apiCount = new cloudwatch.Metric({
      namespace: 'AWS/ApiGateway',
      metricName: 'Count',
      dimensionsMap: {
        ApiName: restApi.restApiName,
      },
      statistic: 'Sum',
      period: cdk.Duration.minutes(5),
    });

    // DynamoDB Metrics
    const linksReadCapacity = linksTable.metricConsumedReadCapacityUnits();
    const linksWriteCapacity = linksTable.metricConsumedWriteCapacityUnits();
    const clicksWriteCapacity = clicksTable.metricConsumedWriteCapacityUnits();

    // Custom Metrics from Powertools
    const linkCreatedMetric = new cloudwatch.Metric({
      namespace: 'UrlShortener',
      metricName: 'LinkCreated',
      statistic: 'Sum',
      period: cdk.Duration.minutes(5),
    });

    const redirectSuccessMetric = new cloudwatch.Metric({
      namespace: 'UrlShortener',
      metricName: 'RedirectSuccess',
      statistic: 'Sum',
      period: cdk.Duration.minutes(5),
    });

    // Dashboard widgets
    this.dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'Lambda Invocations',
        left: [createInvocations, redirectInvocations, analyticsInvocations],
        width: 12,
      }),
      new cloudwatch.GraphWidget({
        title: 'Lambda Errors',
        left: [createErrors, redirectErrors, analyticsErrors],
        width: 12,
      })
    );

    this.dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'Lambda Duration (ms)',
        left: [
          createDuration.with({ statistic: 'p50' }),
          redirectDuration.with({ statistic: 'p50' }),
          analyticsDuration.with({ statistic: 'p50' }),
        ],
        right: [
          createDuration.with({ statistic: 'p95' }),
          redirectDuration.with({ statistic: 'p95' }),
          analyticsDuration.with({ statistic: 'p95' }),
        ],
        width: 24,
      })
    );

    this.dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'API Gateway Requests',
        left: [apiCount],
        width: 12,
      }),
      new cloudwatch.GraphWidget({
        title: 'API Gateway Errors',
        left: [api4xx, api5xx],
        width: 12,
      })
    );

    this.dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'API Gateway Latency',
        left: [apiLatency],
        width: 12,
      }),
      new cloudwatch.GraphWidget({
        title: 'Business Metrics',
        left: [linkCreatedMetric, redirectSuccessMetric],
        width: 12,
      })
    );

    this.dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'DynamoDB Capacity',
        left: [linksReadCapacity, linksWriteCapacity, clicksWriteCapacity],
        width: 24,
      })
    );

    // Alarms
    // Lambda Errors
    const createErrorAlarm = new cloudwatch.Alarm(this, 'CreateErrorAlarm', {
      alarmName: 'UrlShortener-CreateShortUrl-Errors',
      metric: createErrors,
      threshold: 0,
      evaluationPeriods: 1,
      datapointsToAlarm: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    createErrorAlarm.addAlarmAction(new actions.SnsAction(this.alarmTopic));

    const redirectErrorAlarm = new cloudwatch.Alarm(this, 'RedirectErrorAlarm', {
      alarmName: 'UrlShortener-ResolveRedirect-Errors',
      metric: redirectErrors,
      threshold: 10,
      evaluationPeriods: 2,
      datapointsToAlarm: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    redirectErrorAlarm.addAlarmAction(new actions.SnsAction(this.alarmTopic));

    // Lambda Duration (p95 > 500ms)
    const createDurationAlarm = new cloudwatch.Alarm(this, 'CreateDurationAlarm', {
      alarmName: 'UrlShortener-CreateShortUrl-HighLatency',
      metric: createDuration.with({ statistic: 'p95' }),
      threshold: 500,
      evaluationPeriods: 3,
      datapointsToAlarm: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    createDurationAlarm.addAlarmAction(new actions.SnsAction(this.alarmTopic));

    const redirectDurationAlarm = new cloudwatch.Alarm(this, 'RedirectDurationAlarm', {
      alarmName: 'UrlShortener-ResolveRedirect-HighLatency',
      metric: redirectDuration.with({ statistic: 'p95' }),
      threshold: 500,
      evaluationPeriods: 3,
      datapointsToAlarm: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    redirectDurationAlarm.addAlarmAction(new actions.SnsAction(this.alarmTopic));

    // API Gateway 5xx errors > 1%
    const api5xxAlarm = new cloudwatch.Alarm(this, 'Api5xxAlarm', {
      alarmName: 'UrlShortener-Api-5xxErrors',
      metric: new cloudwatch.MathExpression({
        expression: '(m1/m2)*100',
        usingMetrics: {
          m1: api5xx,
          m2: apiCount,
        },
        period: cdk.Duration.minutes(5),
      }),
      threshold: 1,
      evaluationPeriods: 2,
      datapointsToAlarm: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    api5xxAlarm.addAlarmAction(new actions.SnsAction(this.alarmTopic));

    // Outputs
    new cdk.CfnOutput(this, 'DashboardUrl', {
      value: `https://console.aws.amazon.com/cloudwatch/home?region=${this.region}#dashboards:name=${this.dashboard.dashboardName}`,
      description: 'CloudWatch Dashboard URL',
    });

    new cdk.CfnOutput(this, 'AlarmTopicArn', {
      value: this.alarmTopic.topicArn,
      description: 'SNS Topic ARN for Alarms',
      exportName: 'AlarmTopicArn',
    });
  }
}



