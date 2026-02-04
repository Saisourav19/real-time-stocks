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

    console.log('Initializing articles table with sample data...');

    // Insert sample articles directly to get system working
    const sampleArticles = [
      {
        symbol: 'RELIANCE.NS',
        title: 'Reliance Industries Q3 Results Beat Expectations',
        summary: 'Reliance Industries reported strong quarterly earnings driven by retail and digital services growth, exceeding analyst expectations.',
        link: 'https://economictimes.indiatimes.com/industry/services/reliance-q3-results',
        published: new Date().toISOString(),
        source: 'Economic Times',
        sentiment_label: 'positive',
        relevance_score: 0.9
      },
      {
        symbol: 'TCS.NS', 
        title: 'TCS Wins Major Digital Transformation Deal',
        summary: 'Tata Consultancy Services secured a $500 million digital transformation contract with a European banking giant.',
        link: 'https://www.moneycontrol.com/news/business/tcs-deal',
        published: new Date().toISOString(),
        source: 'MoneyControl',
        sentiment_label: 'positive',
        relevance_score: 0.85
      },
      {
        symbol: 'NIFTY',
        title: 'NIFTY 50 Edges Higher Amid Global Cues',
        summary: 'Indian markets gained ground following positive Asian market cues and foreign institutional inflows.',
        link: 'https://www.business-standard.com/markets/nifty-50',
        published: new Date().toISOString(),
        source: 'Business Standard',
        sentiment_label: 'neutral',
        relevance_score: 0.8
      },
      {
        symbol: 'INFY.NS',
        title: 'Infosys Announces AI Platform Launch',
        summary: 'Infosys unveiled its new generative AI platform for enterprise customers, targeting $1 billion in revenue.',
        link: 'https://www.reuters.com/technology/infosys-ai-platform',
        published: new Date().toISOString(),
        source: 'Reuters',
        sentiment_label: 'positive',
        relevance_score: 0.88
      },
      {
        symbol: 'HDFCBANK.NS',
        title: 'HDFC Bank Loan Growth Slows in Q3',
        summary: 'India\'s largest private lender reported slower loan growth amid rising interest rates and economic uncertainty.',
        link: 'https://www.livemint.com/companies/banking/hdfc-loan-growth',
        published: new Date().toISOString(),
        source: 'Livemint',
        sentiment_label: 'negative',
        relevance_score: 0.82
      }
    ];

    let insertedCount = 0;
    for (const article of sampleArticles) {
      const { error } = await supabase.from('articles').insert(article);
      if (!error) {
        insertedCount++;
        console.log(`✓ Inserted: ${article.title}`);
      } else {
        console.error(`❌ Failed to insert: ${article.title}`, error);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: `Successfully initialized ${insertedCount} articles`,
        inserted: insertedCount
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
