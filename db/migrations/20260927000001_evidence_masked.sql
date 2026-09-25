-- Screenshots are stored only masked (every image and every detected staff name blacked out by the
-- engine, and checked again by the API). The database enforces it too, so no code path can store an
-- unmasked screenshot for the staff evidence endpoint to serve.
ALTER TABLE app.evidence ADD CONSTRAINT evidence_screenshots_masked
  CHECK (kind <> 'screenshot' OR (masked AND content IS NOT NULL AND content_type = 'image/png'));
