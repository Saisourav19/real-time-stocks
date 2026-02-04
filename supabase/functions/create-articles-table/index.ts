// @ts-nocheck - Deno environment types
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    console.log('Creating articles table...');

    // Create articles table using SQL
    const { error } = await supabase.rpc('exec_sql', {
      sql: `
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

        CREATE INDEX IF NOT EXISTS idx_articles_symbol ON articles(symbol);
        CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(published);
        CREATE INDEX IF NOT EXISTS idx_articles_symbol_published ON articles(symbol, published);

        ALTER TABLE articles ENABLE ROW LEVEL SECURITY;

        CREATE POLICY IF NOT EXISTS "Allow public read access to articles" ON articles
          FOR SELECT USING (true);

        CREATE POLICY IF NOT EXISTS "Allow service role full access to articles" ON articles
          FOR ALL USING (auth.role() = 'service_role');
      `
    });

    if (error) {
      console.error('Error creating table:', error);
      return new Response(
        JSON.stringify({ success: false, error: error.message }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Articles table created successfully'
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error:', error);
    return new Response(
      JSON.stringify({ success: false, error: String(error) }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});
