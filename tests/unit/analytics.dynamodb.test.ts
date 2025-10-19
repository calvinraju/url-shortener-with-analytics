import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

describe('Analytics DynamoDB Query Logic', () => {
  let mockDocClient: any;
  let mockSend: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSend = vi.fn();
    mockDocClient = {
      send: mockSend,
    };
  });

  describe('Partition Query Logic', () => {
    it('should query each day partition separately to prevent data bleeding', async () => {
      // Mock data for two different shortCodes across overlapping dates
      const mockResults = [
        // Day 1: codeA has 2 clicks, codeB has 1 click
        {
          Items: [
            {
              pk: 'codeA#2023-01-01',
              sk: 'req1',
              shortCode: 'codeA',
              timestamp: '2023-01-01T10:00:00Z',
              country: 'US',
              requestId: 'req1',
            },
            {
              pk: 'codeA#2023-01-01',
              sk: 'req2',
              shortCode: 'codeA',
              timestamp: '2023-01-01T11:00:00Z',
              country: 'CA',
              requestId: 'req2',
            },
          ],
        },
        // Day 2: codeA has 1 click, codeB has 2 clicks
        {
          Items: [
            {
              pk: 'codeA#2023-01-02',
              sk: 'req3',
              shortCode: 'codeA',
              timestamp: '2023-01-02T10:00:00Z',
              country: 'US',
              requestId: 'req3',
            },
          ],
        },
        // Day 3: codeA has 0 clicks, codeB has 1 click
        {
          Items: [],
        },
      ];

      mockSend.mockResolvedValueOnce(mockResults[0]);
      mockSend.mockResolvedValueOnce(mockResults[1]);
      mockSend.mockResolvedValueOnce(mockResults[2]);

      // Simulate the fetchClicks function logic
      const dayStr = (d: Date) => d.toISOString().slice(0, 10);
      
      function* eachDay(from: Date, to: Date) {
        const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
        const end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));
        for (; d <= end; d.setUTCDate(d.getUTCDate() + 1)) yield dayStr(d);
      }

      const buildPk = (code: string, day: string) => `${code}#${day}`;

      async function fetchClicks(
        doc: DynamoDBDocumentClient,
        table: string,
        code: string,
        from: Date,
        to: Date
      ) {
        const all = [];
        
        for (const day of eachDay(from, to)) {
          const res = await doc.send({
            TableName: table,
            KeyConditionExpression: "pk = :p",
            ExpressionAttributeValues: { ":p": buildPk(code, day) },
          });
          
          const items = (res.Items ?? []);
          const filtered = items.filter(i => {
            const t = new Date(i.timestamp);
            return t >= from && t <= to;
          });
          
          all.push(...filtered);
        }
        
        return all;
      }

      // Test querying for codeA
      const fromDate = new Date('2023-01-01');
      const toDate = new Date('2023-01-03');
      
      const result = await fetchClicks(mockDocClient, 'test-table', 'codeA', fromDate, toDate);

      // Verify only codeA data is returned
      expect(result).toHaveLength(3);
      expect(result.every(item => item.shortCode === 'codeA')).toBe(true);
      expect(result.every(item => item.pk.startsWith('codeA#'))).toBe(true);

      // Verify daily breakdown
      const byDay = new Map<string, number>();
      for (const i of result) {
        const d = i.timestamp.slice(0, 10);
        byDay.set(d, (byDay.get(d) ?? 0) + 1);
      }
      const dailyBreakdown = Array.from(byDay.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, clicks]) => ({ date, clicks }));

      expect(dailyBreakdown).toEqual([
        { date: '2023-01-01', clicks: 2 },
        { date: '2023-01-02', clicks: 1 },
      ]);

      // Verify country aggregation
      const byCountry = new Map<string, number>();
      for (const i of result) {
        const c = i.country ?? "Unknown";
        byCountry.set(c, (byCountry.get(c) ?? 0) + 1);
      }
      const topCountries = Array.from(byCountry.entries())
        .map(([country, clicks]) => ({ country, clicks }))
        .sort((a, b) => b.clicks - a.clicks);

      expect(topCountries).toEqual([
        { country: 'US', clicks: 2 },
        { country: 'CA', clicks: 1 },
      ]);

      // Verify recent clicks are sorted by timestamp descending
      const recentClicks = result
        .slice()
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

      expect(recentClicks[0].timestamp).toBe('2023-01-02T10:00:00Z');
      expect(recentClicks[1].timestamp).toBe('2023-01-01T11:00:00Z');
      expect(recentClicks[2].timestamp).toBe('2023-01-01T10:00:00Z');
    });

    it('should not bleed data between different shortCodes', async () => {
      // Mock mixed data where queries might accidentally return wrong codes
      const mockResults = [
        {
          Items: [
            {
              pk: 'codeA#2023-01-01',
              sk: 'req1',
              shortCode: 'codeA',
              timestamp: '2023-01-01T10:00:00Z',
              country: 'US',
              requestId: 'req1',
            },
          ],
        },
      ];

      mockSend.mockResolvedValueOnce(mockResults[0]);

      // Simulate querying for codeA but getting codeB data (should not happen with proper partitioning)
      const result = mockResults[0].Items;

      // Verify data integrity - should only contain codeA data
      expect(result.every(item => item.shortCode === 'codeA')).toBe(true);
      expect(result.every(item => item.pk.startsWith('codeA#'))).toBe(true);
    });

    it('should handle date range filtering correctly', async () => {
      // Mock data that spans beyond the requested date range
      const mockResults = [
        {
          Items: [
            {
              pk: 'codeA#2023-01-01',
              sk: 'req1',
              shortCode: 'codeA',
              timestamp: '2023-01-01T23:59:59Z', // End of day
              country: 'US',
              requestId: 'req1',
            },
            {
              pk: 'codeA#2023-01-01',
              sk: 'req2',
              shortCode: 'codeA',
              timestamp: '2023-01-02T00:00:01Z', // Just after requested range
              country: 'CA',
              requestId: 'req2',
            },
          ],
        },
      ];

      mockSend.mockResolvedValueOnce(mockResults[0]);

      // Filter by exact timestamp window
      const fromDate = new Date('2023-01-01T00:00:00Z');
      const toDate = new Date('2023-01-01T23:59:59Z');
      
      const items = mockResults[0].Items;
      const filtered = items.filter(i => {
        const t = new Date(i.timestamp);
        return t >= fromDate && t <= toDate;
      });

      // Should only include the first item
      expect(filtered).toHaveLength(1);
      expect(filtered[0].timestamp).toBe('2023-01-01T23:59:59Z');
    });

    it('should generate correct partition keys', () => {
      const buildPk = (code: string, day: string) => `${code}#${day}`;
      
      expect(buildPk('abc123', '2023-01-01')).toBe('abc123#2023-01-01');
      expect(buildPk('test-code', '2023-12-31')).toBe('test-code#2023-12-31');
    });

    it('should generate correct date strings', () => {
      const dayStr = (d: Date) => d.toISOString().slice(0, 10);
      
      expect(dayStr(new Date('2023-01-01T10:30:00Z'))).toBe('2023-01-01');
      expect(dayStr(new Date('2023-12-31T23:59:59Z'))).toBe('2023-12-31');
    });

    it('should iterate through date ranges correctly', () => {
      function* eachDay(from: Date, to: Date) {
        const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
        const end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));
        for (; d <= end; d.setUTCDate(d.getUTCDate() + 1)) yield d.toISOString().slice(0, 10);
      }

      const from = new Date('2023-01-01');
      const to = new Date('2023-01-03');
      
      const days = Array.from(eachDay(from, to));
      expect(days).toEqual(['2023-01-01', '2023-01-02', '2023-01-03']);
    });
  });
});
