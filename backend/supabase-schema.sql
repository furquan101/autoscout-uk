-- Supabase schema for AutoScout
-- Run this in Supabase SQL Editor

-- Car images table (migrated from SQLite)
CREATE TABLE IF NOT EXISTS car_images (
  id BIGSERIAL PRIMARY KEY,
  car_name TEXT UNIQUE NOT NULL,
  image_url TEXT,  -- URL to image in Supabase Storage
  image_format TEXT NOT NULL,
  source TEXT NOT NULL,
  source_url TEXT,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  file_size INTEGER NOT NULL,
  scraped_at TIMESTAMPTZ DEFAULT NOW(),
  quality_score REAL NOT NULL
);

-- Index for fast car name lookups
CREATE INDEX IF NOT EXISTS idx_car_name ON car_images(car_name);

-- Enable Row Level Security (RLS)
ALTER TABLE car_images ENABLE ROW LEVEL SECURITY;

-- Policy: Allow public read access
CREATE POLICY "Allow public read access" ON car_images
  FOR SELECT
  USING (true);

-- Policy: Allow authenticated writes (for your backend)
CREATE POLICY "Allow authenticated writes" ON car_images
  FOR ALL
  USING (auth.role() = 'authenticated');

-- Create storage bucket for car images
INSERT INTO storage.buckets (id, name, public)
VALUES ('car-images', 'car-images', true)
ON CONFLICT (id) DO NOTHING;

-- Allow public read access to car images bucket
CREATE POLICY "Public Access"
ON storage.objects FOR SELECT
USING (bucket_id = 'car-images');

-- Allow authenticated uploads
CREATE POLICY "Authenticated uploads"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'car-images' AND auth.role() = 'authenticated');
