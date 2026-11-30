-- Subject-based Test Batch posting and registration.
-- Additive migration: preserve existing Test Batch tests and registrations.
-- Run against the testbatch-apk Railway database before deploying the new API.

ALTER TABLE public.test_batch_tests
  ALTER COLUMN test_series_id DROP NOT NULL,
  ALTER COLUMN test_date DROP NOT NULL,
  ALTER COLUMN writing_date DROP NOT NULL;

ALTER TABLE public.test_batch_tests
  ADD COLUMN IF NOT EXISTS class_name VARCHAR(20),
  ADD COLUMN IF NOT EXISTS board VARCHAR(50),
  ADD COLUMN IF NOT EXISTS test_date_from DATE,
  ADD COLUMN IF NOT EXISTS test_date_to DATE,
  ADD COLUMN IF NOT EXISTS duration_hours NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS subject_based_flow BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS
  uq_test_batch_tests_test_code_case_insensitive
ON public.test_batch_tests (LOWER(TRIM(test_code)));

CREATE INDEX IF NOT EXISTS
  idx_test_batch_tests_subject_class_board
ON public.test_batch_tests (subject_name, class_name, board)
WHERE subject_based_flow = TRUE;

CREATE TABLE IF NOT EXISTS public.test_batch_test_registrations (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  roll_no VARCHAR(50) NOT NULL,
  test_code VARCHAR(100) NOT NULL
    REFERENCES public.test_batch_tests(test_code) ON DELETE CASCADE,
  test_date DATE NOT NULL,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_test_batch_subject_registration_test
    UNIQUE (roll_no, test_code),
  CONSTRAINT uq_test_batch_subject_registration_day
    UNIQUE (roll_no, test_date)
);

CREATE INDEX IF NOT EXISTS
  idx_test_batch_subject_registrations_test_code
ON public.test_batch_test_registrations (test_code);

CREATE INDEX IF NOT EXISTS
  idx_test_batch_subject_registrations_roll_no
ON public.test_batch_test_registrations (roll_no);

CREATE INDEX IF NOT EXISTS
  idx_test_batch_subject_registrations_test_date
ON public.test_batch_test_registrations (test_date);
