/**
 * Analytics data types and reducer functions
 */

export interface Click {
  shortCode: string;
  requestId: string;
  timestamp: string;
  country?: string;
  userAgent?: string;
  ip?: string;
}

export interface DailyStats {
  date: string;
  clicks: number;
}

export interface CountryStats {
  country: string;
  clicks: number;
}

export interface AnalyticsData {
  shortCode: string;
  totalClicks: number;
  dailyBreakdown: DailyStats[];
  topCountries: CountryStats[];
  recentClicks: Click[];
}

/**
 * Aggregate clicks into analytics data
 */
export function aggregateClicks(clicks: Click[], totalClicks: number): Omit<AnalyticsData, 'shortCode'> {
  // Daily breakdown
  const dailyMap = new Map<string, number>();
  clicks.forEach((click) => {
    const date = click.timestamp.split('T')[0];
    dailyMap.set(date, (dailyMap.get(date) || 0) + 1);
  });

  const dailyBreakdown: DailyStats[] = Array.from(dailyMap.entries())
    .map(([date, clicks]) => ({ date, clicks }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Country breakdown
  const countryMap = new Map<string, number>();
  clicks.forEach((click) => {
    if (click.country) {
      countryMap.set(click.country, (countryMap.get(click.country) || 0) + 1);
    }
  });

  const topCountries: CountryStats[] = Array.from(countryMap.entries())
    .map(([country, clicks]) => ({ country, clicks }))
    .sort((a, b) => b.clicks - a.clicks)
    .slice(0, 10);

  // Recent clicks (last 10)
  const recentClicks = clicks
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 10);

  return {
    totalClicks,
    dailyBreakdown,
    topCountries,
    recentClicks,
  };
}

/**
 * Format date to YYYY-MM-DD
 */
export function formatDate(date: Date): string {
  return date.toISOString().split('T')[0];
}

/**
 * Get date range for queries
 */
export function getDateRange(from?: string, to?: string): { from: string; to: string } {
  const toDate = to ? new Date(to) : new Date();
  const fromDate = from ? new Date(from) : new Date(toDate.getTime() - 30 * 24 * 60 * 60 * 1000);

  return {
    from: formatDate(fromDate),
    to: formatDate(toDate),
  };
}



