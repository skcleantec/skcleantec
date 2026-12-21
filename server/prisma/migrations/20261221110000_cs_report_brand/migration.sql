-- C/S 브랜드별 링크 — 고객이 들어온 브랜드를 남긴다
ALTER TABLE "cs_reports" ADD COLUMN IF NOT EXISTS "operating_company_id" TEXT;
CREATE INDEX IF NOT EXISTS "cs_reports_operating_company_id_idx" ON "cs_reports"("operating_company_id");
DO $$ BEGIN
  ALTER TABLE "cs_reports" ADD CONSTRAINT "cs_reports_operating_company_id_fkey" FOREIGN KEY ("operating_company_id") REFERENCES "operating_companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
