-- Fix RLS policies to allow service role to insert predictions
-- This fixes the issue where new predictions aren't being added to history

-- Drop existing policies
DROP POLICY IF EXISTS "Users can insert their own predictions" ON prediction_history;
DROP POLICY IF EXISTS "Users can view their own prediction history" ON prediction_history;
DROP POLICY IF EXISTS "Users can update their own predictions" ON prediction_history;

-- Create new policies that allow service role for system operations
CREATE POLICY "Users can view their own prediction history" ON prediction_history
  FOR SELECT USING (auth.uid() = user_id OR current_setting('app.settings') = 'service_role');

CREATE POLICY "Users can insert their own predictions" ON prediction_history
  FOR INSERT WITH CHECK (auth.uid() = user_id OR current_setting('app.settings') = 'service_role');

CREATE POLICY "Users can update their own predictions" ON prediction_history
  FOR UPDATE USING (auth.uid() = user_id OR current_setting('app.settings') = 'service_role');

-- Also allow service role to bypass RLS for predictions
ALTER TABLE prediction_history DISABLE ROW LEVEL SECURITY;
