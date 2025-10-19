import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';

export class DataStack extends cdk.Stack {
  public readonly linksTable: dynamodb.Table;
  public readonly clicksTable: dynamodb.Table;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Links table - stores short URL mappings
    this.linksTable = new dynamodb.Table(this, 'LinksTable', {
      tableName: 'Links',
      partitionKey: {
        name: 'shortCode',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecovery: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
    });

    // GSI for querying by creation date
    this.linksTable.addGlobalSecondaryIndex({
      indexName: 'GSI1',
      partitionKey: {
        name: 'owner',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'createdAt',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Clicks table - stores click analytics
    this.clicksTable = new dynamodb.Table(this, 'ClicksTable', {
      tableName: 'Clicks',
      partitionKey: {
        name: 'pk', // shortCode#yyyy-mm-dd
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'sk', // requestId
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecovery: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      timeToLiveAttribute: 'ttl',
    });

    // Outputs
    new cdk.CfnOutput(this, 'LinksTableName', {
      value: this.linksTable.tableName,
      description: 'Links DynamoDB Table Name',
      exportName: 'LinksTableName',
    });

    new cdk.CfnOutput(this, 'ClicksTableName', {
      value: this.clicksTable.tableName,
      description: 'Clicks DynamoDB Table Name',
      exportName: 'ClicksTableName',
    });
  }
}



