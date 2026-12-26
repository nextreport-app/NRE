-- Keep monthly client reports distinct from individual providers and their reminder tasks.
ALTER TYPE "Platform" ADD VALUE IF NOT EXISTS 'UNIFIED';
