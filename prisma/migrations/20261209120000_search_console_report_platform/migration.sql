-- Keep Search Console report generation and usage distinct from Google Ads.
ALTER TYPE "Platform" ADD VALUE IF NOT EXISTS 'SEARCH_CONSOLE';
