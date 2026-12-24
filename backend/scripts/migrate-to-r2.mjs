import { createClient } from '@supabase/supabase-js';
import { PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { S3Client } from '@aws-sdk/client-s3';
import 'dotenv/config';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
);

const r2 = new S3Client({
  region: 'auto',
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

const R2_BUCKET = process.env.R2_BUCKET || 'autoscout-car-images';

async function existsInR2(key) {
  try {
    await r2.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key: key }));
    return true;
  } catch { return false; }
}

async function migrate() {
  console.log('📋 Listing files in Supabase Storage...');
  const { data: files, error } = await supabase.storage
    .from('car-images')
    .list('', { limit: 2000 });

  if (error) throw error;
  console.log(`Found ${files.length} files\n`);

  let copied = 0, skipped = 0, failed = 0;

  for (const file of files) {
    const key = file.name;
    if (await existsInR2(key)) { skipped++; continue; }

    const { data, error: dlErr } = await supabase.storage
      .from('car-images').download(key);

    if (dlErr) {
      console.error(`❌ ${key}: ${dlErr.message}`);
      failed++;
      continue;
    }

    const buffer = Buffer.from(await data.arrayBuffer());
    await r2.send(new PutObjectCommand({
      Bucket: R2_BUCKET,
      Key: key,
      Body: buffer,
      ContentType: 'image/webp',
      CacheControl: 'public, max-age=31536000, immutable',
    }));

    copied++;
    if (copied % 25 === 0) console.log(`  ✓ ${copied}/${files.length - skipped} copied…`);
    await new Promise(r => setTimeout(r, 50));
  }

  console.log(`\n✅ Done — copied: ${copied}, skipped (already in R2): ${skipped}, failed: ${failed}`);
  if (failed > 0) console.log('Re-run the script to retry failed files.');
}

migrate().catch(err => { console.error(err); process.exit(1); });
