/* eslint-disable @typescript-eslint/no-explicit-any */
declare type Fetcher = any;
declare type D1Database = any;
declare type R2Bucket = any;

declare module "cloudflare:workers" {
  export const env: {
    DB: D1Database;
    BUCKET: R2Bucket;
    IMAGES?: any;
    ANTHROPIC_API_KEY?: string;
    NEWS_AGENT_MODEL?: string;
    NEWS_AGENT_ENABLED?: string;
    NEWS_AGENT_MAX_PER_HOUR?: string;
    INSTAGRAM_ACCESS_TOKEN?: string;
    INSTAGRAM_BUSINESS_ID?: string;
    YOUTUBE_API_KEY?: string;
    SERPER_API_KEY?: string;
  };
}
