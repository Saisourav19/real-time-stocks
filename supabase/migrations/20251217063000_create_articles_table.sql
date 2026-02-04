-- Create articles table for storing news articles
CREATE TABLE IF NOT EXISTS articles (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  symbol TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  link TEXT,
  published TIMESTAMP WITH TIME ZONE,
  source TEXT,
  sentiment_pos DECIMAL(8,5),
  sentiment_neu DECIMAL(8,5),
  sentiment_neg DECIMAL(8,5),
  sentiment_compound DECIMAL(8,5),
  sentiment_label TEXT,
  relevance_score DECIMAL(3,2) DEFAULT 0.5,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_articles_symbol ON articles(symbol);
CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(published);
CREATE INDEX IF NOT EXISTS idx_articles_symbol_published ON articles(symbol, published);
CREATE INDEX IF NOT EXISTS idx_articles_created_at ON articles(created_at);

-- Enable RLS (Row Level Security)
ALTER TABLE articles ENABLE ROW LEVEL SECURITY;

-- Create policies for public access (read-only)
CREATE POLICY "Allow public read access to articles" ON articles
  FOR SELECT USING (true);

-- Create policies for service role (full access)
CREATE POLICY "Allow service role full access to articles" ON articles
  FOR ALL USING (auth.role() = 'service_role');
