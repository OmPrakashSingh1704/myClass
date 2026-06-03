-- Roomier cap as a safety net. The roster downsizes images client-side to ~600px JPEG before
-- upload, so stored photos are typically well under this. 5 MiB covers the fallback path (e.g.
-- browsers that can't canvas-decode HEIC and therefore upload the original file).
update storage.buckets set file_size_limit = 5242880 where id = 'student-photos';
