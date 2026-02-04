import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface FactorData {
  name: string;
  score: number;
  impact: string;
  articles: number;
}

// Fetch market data from Yahoo Finance (keeping this as it provides good real-time data)
async function fetchMarketData(symbol: string): Promise<{ price: number; change: number; changePercent: number } | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`;

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(8000)
    });

    if (!response.ok) return null;

    const data = await response.json();
    const quote = data.chart?.result?.[0]?.meta;
    const prices = data.chart?.result?.[0]?.indicators?.quote?.[0]?.close;

    if (quote && prices && prices.length > 1) {
      const currentPrice = quote.regularMarketPrice || prices[prices.length - 1];
      const previousClose = quote.previousClose || prices[prices.length - 2];
      const change = previousClose ? currentPrice - previousClose : 0;
      const changePercent = previousClose ? (change / previousClose) * 100 : 0;

      return { price: currentPrice, change, changePercent };
    }

    return null;
  } catch (error) {
    console.error(`Error fetching market data for ${symbol}:`, error);
    return null;
  }
}

async function getAIAnalysis(
  symbol: string,
  marketData: any,
  articles: any[]
): Promise<FactorData[]> {
  const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");

  // Default structure if AI fails
  const defaultFactors = [
    { name: 'Global Markets', score: 50, impact: 'Waiting for analysis...', articles: 0 },
    { name: 'Industry Trends', score: 50, impact: 'Waiting for analysis...', articles: 0 },
    { name: 'Economic Indicators', score: 50, impact: 'Waiting for analysis...', articles: 0 },
    { name: 'Social Media', score: 50, impact: 'Waiting for analysis...', articles: 0 },
    { name: 'Analyst Views', score: 50, impact: 'Waiting for analysis...', articles: 0 },
    { name: 'Foreign Investment', score: 50, impact: 'Waiting for analysis...', articles: 0 },
    { name: 'Corporate Earnings', score: 50, impact: 'Waiting for analysis...', articles: 0 }
  ];

  if (!OPENAI_API_KEY) {
    console.warn("No OpenAI key found in environment secrets");
    return defaultFactors.map(f => ({
      ...f,
      impact: 'OpenAI API key missing. Please add it to Supabase Secrets.'
    }));
  }

  try {
    // Increase article context to 20 for better mapping
    const articleSummaries = articles.slice(0, 20).map(a => `- ${a.title}`).join('\n');
    const marketSummary = JSON.stringify(marketData, null, 2);

    const prompt = `Analyze the sentiment factors for the Indian Stock Market based on this data:
    
    Market Data:
    ${marketSummary}
    
    Recent News Headings:
    ${articleSummaries}

    Task: Distribute these news articles and market data points across these 7 categories. 
    Calculate a score (0-100), write a 1-sentence impact summary, and count how many of the provided articles specifically relate to each category.

    Return a JSON object with a "factors" key containing an array of these 7 factors:
    1. Global Markets (Influence from US/Global cues)
    2. Industry Trends (Sector specific news)
    3. Economic Indicators (GDP, Inflation, Interest rates)
    4. Social Media (Retail investor sentiment)
    5. Analyst Views (Brokerage ratings, targets)
    6. Foreign Investment (FII/DII activity)
    7. Corporate Earnings (Results, guidance)

    Schema:
    {
      "factors": [
        { "name": "Global Markets", "score": 65, "impact": "Positive cues from US markets", "articles": 3 },
        ...
      ]
    }`;

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: "You are a financial analyst providing structured sentiment data." },
          { role: "user", content: prompt }
        ],
        temperature: 0.1,
        response_format: { type: "json_object" }
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("OpenAI API error:", response.status, errorText);
      return defaultFactors.map(f => ({ ...f, impact: `AI Error: ${response.status}` }));
    }

    const data = await response.json();
    const content = data.choices[0].message.content;
    const parsed = JSON.parse(content);

    // Robust parsing for factors array
    const factors = parsed.factors || (Array.isArray(parsed) ? parsed : null);

    if (!factors) {
      console.error("AI returned invalid JSON structure:", content);
      return defaultFactors;
    }

    return factors.map((f: any) => ({
      name: f.name || 'Unknown',
      score: Math.max(0, Math.min(100, Number(f.score) || 50)),
      impact: f.impact || 'No analysis available',
      articles: Number(f.articles) || 0
    }));

  } catch (error) {
    console.error("AI Analysis failed:", error);
    return defaultFactors.map(f => ({ ...f, impact: 'Unexpected analysis error' }));
  }
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { symbol } = await req.json();
    // Updated: Now using OpenAI API key from Supabase secrets
    console.log(`Analyzing sentiment factors for ${symbol}...`);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // 1. Fetch Real Market Data
    const [nifty, sensex, global] = await Promise.all([
      fetchMarketData('^NSEI'),
      fetchMarketData('^BSESN'),
      fetchMarketData('^GSPC') // S&P 500
    ]);

    // 2. Fetch Real News from DB - Get ALL articles for overall market sentiment
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    let { data: articles, error: fetchError } = await supabase
      .from('articles')
      .select('title, summary, sentiment_label, published')
      .gte('published', twentyFourHoursAgo)
      .order('published', { ascending: false })
      .limit(50);

    // Auto-fetch if data is stale or insufficient (less than 5 recent articles)
    if (!articles || articles.length < 5) {
      console.log('Insufficient fresh news found. Triggering auto-fetch for market indices...');

      const marketSymbols = ['^NSEI', '^BSESN', 'RELIANCE.NS', 'HDFCBANK.NS'];

      await Promise.all(marketSymbols.map(async (sym) => {
        try {
          console.log(`Invoking fetch-stock-news for ${sym}...`);
          await supabase.functions.invoke('fetch-stock-news', {
            body: { symbol: sym }
          });
        } catch (e) {
          console.error(`Failed to auto-fetch news for ${sym}:`, e);
        }
      }));

      // Re-fetch articles after update
      const { data: refreshedArticles } = await supabase
        .from('articles')
        .select('title, summary, sentiment_label, published')
        .gte('published', twentyFourHoursAgo)
        .order('published', { ascending: false })
        .limit(50);

      articles = refreshedArticles || [];
    }

    if (!articles || articles.length === 0) {
      // Fallback to older articles if absolutely nothing new found (prevent crash)
      const { data: oldArticles } = await supabase
        .from('articles')
        .select('title, summary, sentiment_label')
        .order('published', { ascending: false })
        .limit(20);
      articles = oldArticles || [];
    }

    // 3. AI Analysis
    const factors = await getAIAnalysis(
      'Indian Market', // Using generic market name instead of specific symbol
      { nifty, sensex, global },
      articles || []
    );

    console.log('Factors generated:', factors.length);

    // Calculate averages
    const totalArticles = factors.reduce((sum, f) => sum + Math.max(f.articles, 1), 0);
    const weightedScore = factors.reduce((sum, f) => sum + (f.score * Math.max(f.articles, 1)), 0);
    const averageScore = Math.round(weightedScore / totalArticles) || 50;

    const overallSentiment = averageScore > 58 ? 'Bullish' : averageScore < 45 ? 'Bearish' : 'Neutral';

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          factors,
          overall: {
            score: averageScore,
            sentiment: overallSentiment,
            totalArticles: (articles?.length || 0)
          },
          lastUpdated: new Date().toISOString()
        }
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
