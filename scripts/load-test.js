// k6 Load Test Script for URL Shortener
// Run with: k6 run scripts/load-test.js

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

const errorRate = new Rate('errors');

// Configuration
const BASE_URL = __ENV.BASE_URL || 'https://your-cloudfront-domain.cloudfront.net';
const API_KEY = __ENV.API_KEY || 'your-api-key';

// Test configuration
export const options = {
  stages: [
    { duration: '30s', target: 10 }, // Ramp up to 10 users
    { duration: '1m', target: 10 },  // Stay at 10 users for 1 minute
    { duration: '30s', target: 50 }, // Ramp up to 50 users
    { duration: '2m', target: 50 },  // Stay at 50 users for 2 minutes
    { duration: '30s', target: 0 },  // Ramp down to 0 users
  ],
  thresholds: {
    'http_req_duration': ['p(95)<500'], // 95% of requests should be below 500ms
    'http_req_failed': ['rate<0.01'],   // Error rate should be less than 1%
    'errors': ['rate<0.01'],
  },
};

// Sample short codes to test (seed these first)
const shortCodes = ['github', 'google', 'aws', 'reddit', 'hn'];

export default function () {
  // Test 1: Create a short URL (10% of requests)
  if (Math.random() < 0.1) {
    const createPayload = JSON.stringify({
      longUrl: `https://example.com/${Date.now()}`,
    });

    const createParams = {
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': API_KEY,
      },
    };

    const createRes = http.post(`${BASE_URL}/links`, createPayload, createParams);
    
    const createCheck = check(createRes, {
      'create status is 201': (r) => r.status === 201,
      'create has shortCode': (r) => {
        try {
          return JSON.parse(r.body).shortCode !== undefined;
        } catch {
          return false;
        }
      },
    });
    
    errorRate.add(!createCheck);
  }

  // Test 2: Resolve a redirect (80% of requests)
  if (Math.random() < 0.8) {
    const randomCode = shortCodes[Math.floor(Math.random() * shortCodes.length)];
    const redirectRes = http.get(`${BASE_URL}/r/${randomCode}`, {
      redirects: 0, // Don't follow redirects
    });
    
    const redirectCheck = check(redirectRes, {
      'redirect status is 301': (r) => r.status === 301,
      'redirect has Location header': (r) => r.headers['Location'] !== undefined,
    });
    
    errorRate.add(!redirectCheck);
  }

  // Test 3: Get analytics (10% of requests)
  if (Math.random() < 0.1) {
    const randomCode = shortCodes[Math.floor(Math.random() * shortCodes.length)];
    const analyticsRes = http.get(
      `${BASE_URL}/links/${randomCode}/analytics?from=2024-01-01&to=2024-12-31`,
      {
        headers: {
          'X-Api-Key': API_KEY,
        },
      }
    );
    
    const analyticsCheck = check(analyticsRes, {
      'analytics status is 200 or 404': (r) => r.status === 200 || r.status === 404,
    });
    
    errorRate.add(!analyticsCheck);
  }

  sleep(1);
}

export function handleSummary(data) {
  return {
    'stdout': textSummary(data, { indent: ' ', enableColors: true }),
  };
}

function textSummary(data, options) {
  // Simple summary function
  const indent = options.indent || '';
  const { metrics } = data;
  
  let summary = '\n' + indent + '=== Load Test Summary ===\n\n';
  
  if (metrics.http_req_duration) {
    summary += indent + `HTTP Request Duration:\n`;
    summary += indent + `  avg: ${metrics.http_req_duration.values.avg.toFixed(2)}ms\n`;
    summary += indent + `  p95: ${metrics.http_req_duration.values['p(95)'].toFixed(2)}ms\n`;
    summary += indent + `  max: ${metrics.http_req_duration.values.max.toFixed(2)}ms\n\n`;
  }
  
  if (metrics.http_reqs) {
    summary += indent + `Total Requests: ${metrics.http_reqs.values.count}\n`;
    summary += indent + `Request Rate: ${metrics.http_reqs.values.rate.toFixed(2)}/s\n\n`;
  }
  
  if (metrics.http_req_failed) {
    const failRate = (metrics.http_req_failed.values.rate * 100).toFixed(2);
    summary += indent + `Failed Requests: ${failRate}%\n\n`;
  }
  
  return summary;
}



