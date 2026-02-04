-- Fix pending predictions that have null created_at dates
-- This script updates all predictions with null created_at to have a proper timestamp

UPDATE prediction_history 
SET created_at = COALESCE(
  created_at, 
  CASE 
    WHEN id IS NOT NULL THEN NOW() - INTERVAL '1 hour' * ROW_NUMBER() OVER (ORDER BY id DESC)
    ELSE NOW()
  END
)
WHERE created_at IS NULL;

-- Verify the fix
SELECT 
  id, 
  symbol, 
  prediction, 
  created_at,
  was_accurate,
  CASE 
    WHEN created_at IS NULL THEN 'STILL NULL'
    WHEN created_at < NOW() - INTERVAL '12 hours' THEN 'READY FOR VERIFICATION'
    ELSE 'RECENT'
  END as status
FROM prediction_history 
ORDER BY created_at DESC NULLS LAST
LIMIT 20;
