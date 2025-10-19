#!/usr/bin/env node
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const tableName = process.env.TABLE_NAME || 'Links';

const sampleLinks = [
  { shortCode: 'github', longUrl: 'https://github.com', owner: 'admin' },
  { shortCode: 'google', longUrl: 'https://google.com', owner: 'admin' },
  { shortCode: 'aws', longUrl: 'https://aws.amazon.com', owner: 'admin' },
  { shortCode: 'reddit', longUrl: 'https://reddit.com', owner: 'admin' },
  { shortCode: 'hn', longUrl: 'https://news.ycombinator.com', owner: 'admin' },
  { shortCode: 'mdn', longUrl: 'https://developer.mozilla.org', owner: 'admin' },
  { shortCode: 'npm', longUrl: 'https://npmjs.com', owner: 'admin' },
  { shortCode: 'stackoverflow', longUrl: 'https://stackoverflow.com', owner: 'admin' },
  { shortCode: 'youtube', longUrl: 'https://youtube.com', owner: 'admin' },
  { shortCode: 'twitter', longUrl: 'https://twitter.com', owner: 'admin' },
];

async function seed() {
  console.log(`Seeding ${sampleLinks.length} links to table ${tableName}...`);

  for (const link of sampleLinks) {
    const item = {
      ...link,
      createdAt: new Date().toISOString(),
      totalClicks: 0,
    };

    try {
      await docClient.send(
        new PutCommand({
          TableName: tableName,
          Item: item,
        })
      );
      console.log(`✓ Seeded: ${link.shortCode} -> ${link.longUrl}`);
    } catch (error) {
      console.error(`✗ Failed to seed ${link.shortCode}:`, error);
    }
  }

  console.log('Seeding complete!');
}

seed().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});



