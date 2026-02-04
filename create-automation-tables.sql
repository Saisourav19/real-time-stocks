-- Create tables for automated data fetching system

-- Market data table for storing live prices
CREATE TABLE IF NOT EXISTS market_data (
  id SERIAL PRIMARY KEY,
  symbol TEXT NOT NULL,
  price DECIMAL(12, 4) NOT NULL,
  change DECIMAL(12, 4) NOT NULL,
  change_percent DECIMAL(8, 4) NOT NULL,
  volume BIGINT DEFAULT 0,
  market_cap BIGINT DEFAULT 0,
  day_high DECIMAL(12, 4),
  day_low DECIMAL(12, 4),
  open_price DECIMAL(12, 4),
  timestamp TIMESTAMP WITH TIME ZONE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(symbol, timestamp)
);

-- Automation logs table
CREATE TABLE IF NOT EXISTS automation_logs (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL, -- 'daily_fetch', 'hourly_update', 'manual_trigger'
  data JSONB,
  status TEXT DEFAULT 'completed', -- 'completed', 'failed', 'running'
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Update timestamps for better tracking
ALTER TABLE market_data 
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_market_data_symbol ON market_data(symbol);
CREATE INDEX IF NOT EXISTS idx_market_data_timestamp ON market_data(timestamp);
CREATE INDEX IF NOT EXISTS idx_market_data_symbol_timestamp ON market_data(symbol, timestamp);
CREATE INDEX IF NOT EXISTS idx_automation_logs_type ON automation_logs(type);
CREATE INDEX IF NOT EXISTS idx_automation_logs_created_at ON automation_logs(created_at);

-- Enable RLS (Row Level Security)
ALTER TABLE market_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE automation_logs ENABLE ROW LEVEL SECURITY;

-- Create policies for public access (read-only)
CREATE POLICY "Allow public read access to market data" ON market_data
  FOR SELECT USING (true);

CREATE POLICY "Allow public read access to automation logs" ON automation_logs
  FOR SELECT USING (true);

-- Create policies for service role (full access)
CREATE POLICY "Allow service role full access to market data" ON market_data
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "Allow service role full access to automation logs" ON automation_logs
  FOR ALL USING (auth.role() = 'service_role');

-- Function to automatically update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create trigger for automatic timestamp updates
CREATE TRIGGER update_market_data_updated_at 
    BEFORE UPDATE ON market_data 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();
