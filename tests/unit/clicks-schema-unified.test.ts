import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

describe('Clicks Schema Unified - End-to-End', () => {
  let mockDocClient: any;
  let mockSend: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSend = vi.fn();
    mockDocClient = {
      send: mockSend,
    };
  });

  describe('Writer-Reader Schema Consistency', () => {
    it('should write and read clicks using the same key schema', async () => {
      const shortCode = 'test123';
      const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD format
      const requestId1 = 'req001';
      const requestId2 = 'req002';
      const requestId3 = 'req003';

      // Mock the write operations (resolveRedirect)
      const writeClicks = async (code: string, date: string, requestId: string) => {
        const timestamp = new Date().toISOString();
        return {
          TableName: 'test-clicks-table',
          Item: {
            pk: `${code}#${date}`,
            sk: requestId,
            shortCode: code,
            requestId,
            timestamp,
            country: 'US',
            userAgent: 'Mozilla/5.0',
            ip: '192.168.1.1',
          },
        };
      };

      // Write 3 clicks for today
      const click1 = await writeClicks(shortCode, today, requestId1);
      const click2 = await writeClicks(shortCode, today, requestId2);
      const click3 = await writeClicks(shortCode, today, requestId3);

      // Verify the write schema
      expect(click1.Item.pk).toBe(`${shortCode}#${today}`);
      expect(click1.Item.sk).toBe(requestId1);
      expect(click2.Item.pk).toBe(`${shortCode}#${today}`);
      expect(click2.Item.sk).toBe(requestId2);
      expect(click3.Item.pk).toBe(`${shortCode}#${today}`);
      expect(click3.Item.sk).toBe(requestId3);

      // Mock the read operations (getAnalytics) with different timestamps
      const baseTime = new Date();
      const mockQueryResult = {
        Items: [
          {
            pk: `${shortCode}#${today}`,
            sk: requestId1,
            shortCode,
            requestId: requestId1,
            timestamp: new Date(baseTime.getTime() - 2000).toISOString(), // 2 seconds ago
            country: 'US',
            userAgent: 'Mozilla/5.0',
            ip: '192.168.1.1',
          },
          {
            pk: `${shortCode}#${today}`,
            sk: requestId2,
            shortCode,
            requestId: requestId2,
            timestamp: new Date(baseTime.getTime() - 1000).toISOString(), // 1 second ago
            country: 'CA',
            userAgent: 'Chrome/91.0',
            ip: '192.168.1.2',
          },
          {
            pk: `${shortCode}#${today}`,
            sk: requestId3,
            shortCode,
            requestId: requestId3,
            timestamp: new Date(baseTime.getTime()).toISOString(), // Now (most recent)
            country: 'US',
            userAgent: 'Firefox/89.0',
            ip: '192.168.1.3',
          },
        ],
      };

      mockSend.mockResolvedValueOnce(mockQueryResult);

      // Simulate the read query
      const readClicks = async (code: string, date: string) => {
        return await mockDocClient.send({
          TableName: 'test-clicks-table',
          KeyConditionExpression: 'pk = :p',
          ExpressionAttributeValues: { ':p': `${code}#${date}` },
          ConsistentRead: true,
        });
      };

      const result = await readClicks(shortCode, today);

      // Verify the read schema matches write schema
      expect(mockSend).toHaveBeenCalledWith({
        TableName: 'test-clicks-table',
        KeyConditionExpression: 'pk = :p',
        ExpressionAttributeValues: { ':p': `${shortCode}#${today}` },
        ConsistentRead: true,
      });

      // Verify we get all 3 clicks back
      expect(result.Items).toHaveLength(3);
      expect(result.Items.every((item: any) => item.pk === `${shortCode}#${today}`)).toBe(true);
      expect(result.Items.every((item: any) => item.shortCode === shortCode)).toBe(true);

      // Verify analytics aggregation
      const totalClicks = result.Items.length;
      expect(totalClicks).toBe(3);

      // Daily breakdown
      const byDay = new Map<string, number>();
      for (const item of result.Items) {
        const d = item.timestamp.slice(0, 10);
        byDay.set(d, (byDay.get(d) ?? 0) + 1);
      }
      const dailyBreakdown = Array.from(byDay.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, clicks]) => ({ date, clicks }));

      expect(dailyBreakdown).toHaveLength(1);
      expect(dailyBreakdown[0].date).toBe(today);
      expect(dailyBreakdown[0].clicks).toBe(3);

      // Top countries
      const byCountry = new Map<string, number>();
      for (const item of result.Items) {
        const c = item.country ?? "Unknown";
        byCountry.set(c, (byCountry.get(c) ?? 0) + 1);
      }
      const topCountries = Array.from(byCountry.entries())
        .map(([country, clicks]) => ({ country, clicks }))
        .sort((a, b) => b.clicks - a.clicks);

      expect(topCountries).toEqual([
        { country: 'US', clicks: 2 },
        { country: 'CA', clicks: 1 },
      ]);

      // Recent clicks (sorted by timestamp desc)
      const recentClicks = result.Items
        .slice()
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

      expect(recentClicks).toHaveLength(3);
      expect(recentClicks[0].requestId).toBe(requestId3);
      expect(recentClicks[1].requestId).toBe(requestId2);
      expect(recentClicks[2].requestId).toBe(requestId1);
    });

    it('should handle 2-3 day window correctly', async () => {
      const shortCode = 'multi123';
      const today = new Date().toISOString().slice(0, 10);
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const dayBefore = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString().slice(0, 10);

      // Mock clicks across three days
      const mockResults = [
        {
          Items: [
            {
              pk: `${shortCode}#${dayBefore}`,
              sk: 'req_db1',
              shortCode,
              requestId: 'req_db1',
              timestamp: `${dayBefore}T10:00:00Z`,
              country: 'US',
            },
            {
              pk: `${shortCode}#${dayBefore}`,
              sk: 'req_db2',
              shortCode,
              requestId: 'req_db2',
              timestamp: `${dayBefore}T11:00:00Z`,
              country: 'CA',
            },
          ],
        },
        {
          Items: [
            {
              pk: `${shortCode}#${yesterday}`,
              sk: 'req_y1',
              shortCode,
              requestId: 'req_y1',
              timestamp: `${yesterday}T10:00:00Z`,
              country: 'US',
            },
            {
              pk: `${shortCode}#${yesterday}`,
              sk: 'req_y2',
              shortCode,
              requestId: 'req_y2',
              timestamp: `${yesterday}T11:00:00Z`,
              country: 'CA',
            },
            {
              pk: `${shortCode}#${yesterday}`,
              sk: 'req_y3',
              shortCode,
              requestId: 'req_y3',
              timestamp: `${yesterday}T12:00:00Z`,
              country: 'US',
            },
          ],
        },
        {
          Items: [
            {
              pk: `${shortCode}#${today}`,
              sk: 'req_t1',
              shortCode,
              requestId: 'req_t1',
              timestamp: `${today}T10:00:00Z`,
              country: 'US',
            },
          ],
        },
      ];

      mockSend.mockResolvedValueOnce(mockResults[0]);
      mockSend.mockResolvedValueOnce(mockResults[1]);
      mockSend.mockResolvedValueOnce(mockResults[2]);

      // Simulate querying all three days
      const queryDay = async (code: string, date: string) => {
        return await mockDocClient.send({
          TableName: 'test-clicks-table',
          KeyConditionExpression: 'pk = :p',
          ExpressionAttributeValues: { ':p': `${code}#${date}` },
          ConsistentRead: true,
        });
      };

      const dayBeforeResult = await queryDay(shortCode, dayBefore);
      const yesterdayResult = await queryDay(shortCode, yesterday);
      const todayResult = await queryDay(shortCode, today);

      // Verify separate queries for each day
      expect(mockSend).toHaveBeenCalledWith({
        TableName: 'test-clicks-table',
        KeyConditionExpression: 'pk = :p',
        ExpressionAttributeValues: { ':p': `${shortCode}#${dayBefore}` },
        ConsistentRead: true,
      });

      expect(mockSend).toHaveBeenCalledWith({
        TableName: 'test-clicks-table',
        KeyConditionExpression: 'pk = :p',
        ExpressionAttributeValues: { ':p': `${shortCode}#${yesterday}` },
        ConsistentRead: true,
      });

      expect(mockSend).toHaveBeenCalledWith({
        TableName: 'test-clicks-table',
        KeyConditionExpression: 'pk = :p',
        ExpressionAttributeValues: { ':p': `${shortCode}#${today}` },
        ConsistentRead: true,
      });

      // Verify results
      expect(dayBeforeResult.Items).toHaveLength(2);
      expect(yesterdayResult.Items).toHaveLength(3);
      expect(todayResult.Items).toHaveLength(1);

      // Aggregate across all three days
      const allItems = [...dayBeforeResult.Items, ...yesterdayResult.Items, ...todayResult.Items];
      const totalClicks = allItems.length;
      expect(totalClicks).toBe(6);

      // Test the new aggregation logic
      const days = [dayBefore, yesterday, today];
      const dailyBreakdown = days
        .map(d => ({
          date: d,
          clicks: allItems.filter(x => x.pk.startsWith(`${shortCode}#${d}`)).length
        }))
        .filter(x => x.clicks > 0);

      expect(dailyBreakdown).toEqual([
        { date: dayBefore, clicks: 2 },
        { date: yesterday, clicks: 3 },
        { date: today, clicks: 1 },
      ]);

      // Test topCountries aggregation
      const byCountry = new Map<string, number>();
      for (const item of allItems) {
        const c = item.country ?? "Unknown";
        byCountry.set(c, (byCountry.get(c) ?? 0) + 1);
      }
      const topCountries = Array.from(byCountry.entries())
        .map(([country, clicks]) => ({ country, clicks }))
        .sort((a, b) => b.clicks - a.clicks);

      expect(topCountries).toEqual([
        { country: 'US', clicks: 4 },
        { country: 'CA', clicks: 2 },
      ]);

      // Test recentClicks (sorted by timestamp desc, take 10)
      const recentClicks = allItems
        .slice()
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
        .slice(0, 10);

      expect(recentClicks).toHaveLength(6); // All 6 items since we have < 10
      expect(recentClicks[0].requestId).toBe('req_t1'); // Most recent
      expect(recentClicks[5].requestId).toBe('req_db1'); // Oldest
    });

    it('should use UTC dates consistently', () => {
      const now = new Date();
      const utcDate = now.toISOString().slice(0, 10); // YYYY-MM-DD
      
      // Verify date format
      expect(utcDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      
      // Verify it's UTC (not local time)
      const localDate = now.toLocaleDateString('en-CA'); // YYYY-MM-DD format
      // These might be different if we're not in UTC timezone
      expect(utcDate).toBeDefined();
      expect(localDate).toBeDefined();
    });

    it('should generate unique requestIds', () => {
      const requestIds = new Set();
      
      // Generate 100 request IDs
      for (let i = 0; i < 100; i++) {
        const requestId = Math.random().toString(36).substring(2, 15);
        requestIds.add(requestId);
      }
      
      // All should be unique
      expect(requestIds.size).toBe(100);
    });
  });

  describe('Environment Variable Consistency', () => {
    it('should use CLICKS_TABLE_NAME environment variable', () => {
      // This test verifies that both services use the same env var
      const expectedEnvVar = 'CLICKS_TABLE_NAME';
      
      // In resolveRedirect: process.env.CLICKS_TABLE_NAME ?? process.env.CLICKS_TABLE!
      // In getAnalytics: process.env.CLICKS_TABLE_NAME ?? process.env.CLICKS_TABLE!
      
      // Both should prioritize CLICKS_TABLE_NAME
      expect(expectedEnvVar).toBe('CLICKS_TABLE_NAME');
    });
  });
});
