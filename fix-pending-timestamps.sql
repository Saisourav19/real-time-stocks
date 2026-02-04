-- Fix missing created_at timestamps for pending predictions
UPDATE prediction_history 
SET created_at = NOW() 
WHERE created_at IS NULL;
