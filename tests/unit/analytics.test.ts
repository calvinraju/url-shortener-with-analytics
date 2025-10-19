import { describe, it, expect } from 'vitest';
import { aggregateClicks, formatDate, getDateRange, Click } from '@urlsa/lib';

describe('analytics', () => {
  describe('aggregateClicks', () => {
    it('should aggregate empty clicks', () => {
      const result = aggregateClicks([], 100);
      expect(result.totalClicks).toBe(100);
      expect(result.dailyBreakdown).toHaveLength(0);
      expect(result.topCountries).toHaveLength(0);
      expect(result.recentClicks).toHaveLength(0);
    });

    it('should create daily breakdown', () => {
      const clicks: Click[] = [
        {
          shortCode: 'abc',
          requestId: '1',
          timestamp: '2024-01-01T10:00:00Z',
          country: 'US',
        },
        {
          shortCode: 'abc',
          requestId: '2',
          timestamp: '2024-01-01T11:00:00Z',
          country: 'US',
        },
        {
          shortCode: 'abc',
          requestId: '3',
          timestamp: '2024-01-02T10:00:00Z',
          country: 'UK',
        },
      ];

      const result = aggregateClicks(clicks, 10);
      expect(result.dailyBreakdown).toHaveLength(2);
      expect(result.dailyBreakdown[0]).toEqual({ date: '2024-01-01', clicks: 2 });
      expect(result.dailyBreakdown[1]).toEqual({ date: '2024-01-02', clicks: 1 });
    });

    it('should aggregate country stats', () => {
      const clicks: Click[] = [
        { shortCode: 'abc', requestId: '1', timestamp: '2024-01-01T10:00:00Z', country: 'US' },
        { shortCode: 'abc', requestId: '2', timestamp: '2024-01-01T11:00:00Z', country: 'US' },
        { shortCode: 'abc', requestId: '3', timestamp: '2024-01-01T12:00:00Z', country: 'UK' },
        { shortCode: 'abc', requestId: '4', timestamp: '2024-01-01T13:00:00Z', country: 'CA' },
        { shortCode: 'abc', requestId: '5', timestamp: '2024-01-01T14:00:00Z', country: 'US' },
      ];

      const result = aggregateClicks(clicks, 5);
      expect(result.topCountries).toHaveLength(3);
      expect(result.topCountries[0]).toEqual({ country: 'US', clicks: 3 });
      expect(result.topCountries[1]).toEqual({ country: 'UK', clicks: 1 });
      expect(result.topCountries[2]).toEqual({ country: 'CA', clicks: 1 });
    });

    it('should limit top countries to 10', () => {
      const clicks: Click[] = Array.from({ length: 15 }, (_, i) => ({
        shortCode: 'abc',
        requestId: `${i}`,
        timestamp: '2024-01-01T10:00:00Z',
        country: `C${i}`,
      }));

      const result = aggregateClicks(clicks, 15);
      expect(result.topCountries.length).toBeLessThanOrEqual(10);
    });

    it('should return recent clicks (last 10)', () => {
      const clicks: Click[] = Array.from({ length: 20 }, (_, i) => ({
        shortCode: 'abc',
        requestId: `${i}`,
        timestamp: `2024-01-01T${String(i).padStart(2, '0')}:00:00Z`,
        country: 'US',
      }));

      const result = aggregateClicks(clicks, 20);
      expect(result.recentClicks).toHaveLength(10);
      // Should be sorted by timestamp descending
      expect(result.recentClicks[0].timestamp).toContain('19:00:00');
    });

    it('should handle clicks without country', () => {
      const clicks: Click[] = [
        { shortCode: 'abc', requestId: '1', timestamp: '2024-01-01T10:00:00Z' },
        { shortCode: 'abc', requestId: '2', timestamp: '2024-01-01T11:00:00Z', country: 'US' },
      ];

      const result = aggregateClicks(clicks, 2);
      expect(result.topCountries).toHaveLength(1);
      expect(result.topCountries[0].country).toBe('US');
    });
  });

  describe('formatDate', () => {
    it('should format dates as YYYY-MM-DD', () => {
      const date = new Date('2024-01-15T10:30:00Z');
      expect(formatDate(date)).toBe('2024-01-15');
    });

    it('should pad single digit months and days', () => {
      const date = new Date('2024-03-05T00:00:00Z');
      expect(formatDate(date)).toBe('2024-03-05');
    });
  });

  describe('getDateRange', () => {
    it('should return provided dates', () => {
      const result = getDateRange('2024-01-01', '2024-01-31');
      expect(result.from).toBe('2024-01-01');
      expect(result.to).toBe('2024-01-31');
    });

    it('should default to last 30 days if not provided', () => {
      const result = getDateRange();
      expect(result.from).toBeDefined();
      expect(result.to).toBeDefined();
      
      const from = new Date(result.from);
      const to = new Date(result.to);
      const diffDays = (to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24);
      
      expect(diffDays).toBeCloseTo(30, 0);
    });

    it('should use current date as to if not provided', () => {
      const result = getDateRange('2024-01-01');
      expect(result.from).toBe('2024-01-01');
      
      const today = new Date();
      const expectedTo = formatDate(today);
      expect(result.to).toBe(expectedTo);
    });
  });
});



