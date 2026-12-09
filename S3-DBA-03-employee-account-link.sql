-- S3-DBA-03: Link a HOPE ERP login profile to its HR employee record.
-- Review first. Run only after confirming this is the intended production schema.
-- This targets public.employees (the HR table), NOT the legacy instructor employee table.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS employee_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_employee_id_fkey'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_employee_id_fkey
      FOREIGN KEY (employee_id)
      REFERENCES public.employees(id)
      ON DELETE SET NULL;
  END IF;
END $$;

-- A single HR employee may be linked to at most one login account.
CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_employee_id
  ON public.profiles(employee_id)
  WHERE employee_id IS NOT NULL;

COMMENT ON COLUMN public.profiles.employee_id IS
  'Optional link from this Supabase login profile to its HR employee record in public.employees.';

-- Validation: should return zero rows after the migration.
SELECT employee_id, COUNT(*) AS linked_accounts
FROM public.profiles
WHERE employee_id IS NOT NULL
GROUP BY employee_id
HAVING COUNT(*) > 1;

-- Review existing account links (employee_id will initially be NULL).
SELECT id, first_name, last_name, email, role, employee_id
FROM public.profiles
ORDER BY first_name, last_name;
