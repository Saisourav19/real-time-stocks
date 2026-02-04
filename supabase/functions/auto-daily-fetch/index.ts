// @ts-nocheck - Deno environment types
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Indian market symbols to track
const INDIAN_MARKET_SYMBOLS = [
  '^NSEI', // NIFTY 50
  '^BSESN', // SENSEX
  'RELIANCE.NS',
  'TCS.NS', 
  'INFY.NS',
  'HDFCBANK.NS',
  'ICICIBANK.NS',
  'HINDUNILVR.NS',
  'SBIN.NS',
  'BHARTIARTL.NS'
];

// Fetch live market data from Yahoo Finance
async function fetchMarketData(symbol: string): Promise<any> {
  try {
    const urls = [
      `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`
    ];

    for (const url of urls) {
      try {
        const response = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'application/json',
            'Accept-Language': 'en-US,en;q=0.9',
            'Cache-Control': 'no-cache',
            'Pragma': 'no-cache'
          },
          signal: AbortSignal.timeout(10000)
        });

        if (response.ok) {
          const data = await response.json();
          const result = data.chart?.result?.[0];
          
          if (result) {
            const meta = result.meta;
            const quotes = result.indicators?.quote?.[0];
            
            if (meta && quotes && quotes.close && quotes.close.length > 0) {
              const currentPrice = meta.regularMarketPrice || quotes.close[quotes.close.length - 1];
              const previousClose = meta.previousClose || quotes.close[quotes.close.length - 2];
              const change = currentPrice - previousClose;
              const changePercent = (change / previousClose) * 100;
              
              return {
                symbol,
                price: currentPrice,
                change: change,
                changePercent: changePercent,
                volume: meta.regularMarketVolume || 0,
                marketCap: meta.marketCap || 0,
                timestamp: new Date().toISOString(),
                dayHigh: meta.regularMarketDayHigh || currentPrice,
                dayLow: meta.regularMarketDayLow || currentPrice,
                open: meta.regularMarketOpen || currentPrice
              };
            }
          }
        }
      } catch (error) {
        console.log(`Failed with URL ${url}:`, error instanceof Error ? error.message : String(error));
        continue;
      }
    }
    
    console.error(`No valid data received for ${symbol}`);
    return null;
  } catch (error) {
    console.error(`Error fetching market data for ${symbol}:`, error);
    return null;
  }
}

// Fetch news for Indian markets
async function fetchIndianMarketNews(supabase: any): Promise<number> {
  let totalNewArticles = 0;
  
  try {
    // Fetch news for major Indian stocks
    for (const symbol of INDIAN_MARKET_SYMBOLS.slice(0, 5)) { // Limit to avoid rate limiting
      try {
        const { data, error } = await supabase.functions.invoke('fetch-stock-news', {
          body: { symbol, forceRefresh: true }
        });
        
        if (!error && data) {
          totalNewArticles += (data.new || 0);
          console.log(`Fetched ${data.new || 0} new articles for ${symbol}`);
        }
        
        // Small delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 2000));
      } catch (error) {
        console.error(`Error fetching news for ${symbol}:`, error);
      }
    }
  } catch (error) {
    console.error('Error in fetchIndianMarketNews:', error);
  }
  
  return totalNewArticles;
}

// Store market data in database
async function storeMarketData(supabase: any, marketData: any[]): Promise<void> {
  try {
    // Clean old data (keep only last 7 days)
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    
    await supabase
      .from('market_data')
      .delete()
      .lt('timestamp', weekAgo.toISOString());

    // Insert new data
    const { error } = await supabase
      .from('market_data')
      .upsert(marketData, { onConflict: 'symbol,timestamp' });

    if (error) {
      console.error('Error storing market data:', error);
    } else {
      console.log(`Stored ${marketData.length} market data records`);
    }
  } catch (error) {
    console.error('Error in storeMarketData:', error);
  }
}

// Update sentiment factors with latest data
async function updateSentimentFactors(supabase: any): Promise<void> {
  try {
    const { data, error } = await supabase.functions.invoke('sentiment-factors', {
      body: { symbol: 'NIFTY', forceRefresh: true }
    });
    
    if (error) {
      console.error('Error updating sentiment factors:', error);
    } else {
      console.log('Sentiment factors updated successfully');
    }
  } catch (error) {
    console.error('Error in updateSentimentFactors:', error);
  }
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    console.log('Starting daily automated data fetch...');
    
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // 1. Fetch live market data for all symbols
    console.log('Fetching live market data...');
    const marketPromises = INDIAN_MARKET_SYMBOLS.map(symbol => fetchMarketData(symbol));
    const marketResults = await Promise.allSettled(marketPromises);
    
    const successfulMarketData = marketResults
      .filter((result): result is PromiseFulfilledResult<any> => result.status === 'fulfilled' && result.value !== null)
      .map(result => result.value);
    
    console.log(`Successfully fetched data for ${successfulMarketData.length}/${INDIAN_MARKET_SYMBOLS.length} symbols`);

    // 2. Store market data
    if (successfulMarketData.length > 0) {
      await storeMarketData(supabase, successfulMarketData);
    }

    // 3. Fetch latest news
    console.log('Fetching latest market news...');
    const newsCount = await fetchIndianMarketNews(supabase);
    console.log(`Fetched ${newsCount} new articles`);

    // 4. Update sentiment analysis
    console.log('Updating sentiment factors...');
    await updateSentimentFactors(supabase);

    // 5. Log completion
    const summary = {
      timestamp: new Date().toISOString(),
      marketDataFetched: successfulMarketData.length,
      newsArticlesFetched: newsCount,
      symbolsProcessed: INDIAN_MARKET_SYMBOLS,
      status: 'completed'
    };

    // Store execution log
    await supabase
      .from('automation_logs')
      .insert([{
        type: 'daily_fetch',
        data: summary,
        created_at: new Date().toISOString()
      }]);

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Daily automated fetch completed successfully',
        data: summary
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in daily automated fetch:', error);
    
    return new Response(
      JSON.stringify({
        success: false,
        error: String(error)
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});
