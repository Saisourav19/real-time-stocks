import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// FIXED: Symbol normalization to prevent duplicates
function normalizeSymbol(symbol: string): string {
  return symbol.toUpperCase().trim();
}

// FIXED: Market hours validation for prediction creation (more permissive)
function isMarketHours(date: Date): boolean {
  const day = date.getDay();
  const hour = date.getHours();

  // Weekend check (Saturday=6, Sunday=0)
  if (day === 0 || day === 6) return false;

  // Market hours: 8:00 AM - 6:00 PM EST (extended hours)
  if (hour < 8 || hour >= 18) return false;

  return true;
}

// FIXED: Sentiment data gating - freeze score if articles < threshold
function shouldGateSentiment(totalArticles: number): { shouldGate: boolean; message?: string } {
  const MIN_ARTICLES_THRESHOLD = 3;

  if (totalArticles < MIN_ARTICLES_THRESHOLD) {
    return {
      shouldGate: true,
      message: `Insufficient data: Only ${totalArticles} articles found.Minimum ${MIN_ARTICLES_THRESHOLD} required for reliable sentiment analysis.`
    };
  }

  return { shouldGate: false };
}

// FIXED: Get frozen sentiment score if data is insufficient
async function getFrozenSentimentScore(supabase: any, symbol: string): Promise<{ avgSentiment: number; posCount: number; negCount: number; neuCount: number; totalArticles: number } | null> {
  const normalizedSymbol = normalizeSymbol(symbol);

  const { data, error } = await supabase
    .from('prediction_history')
    .select('avg_sentiment, articles_analyzed')
    .eq('symbol', normalizedSymbol)
    .gte('articles_analyzed', 3) // Only get reliable historical data
    .order('created_at', { ascending: false })
    .limit(1);

  if (error || !data || data.length === 0) {
    return null;
  }

  const lastPrediction = data[0];
  return {
    avgSentiment: lastPrediction.avg_sentiment || 0,
    posCount: Math.floor((lastPrediction.avg_sentiment + 1) * lastPrediction.articles_analyzed / 2),
    negCount: Math.floor((1 - lastPrediction.avg_sentiment) * lastPrediction.articles_analyzed / 2),
    neuCount: lastPrediction.articles_analyzed - Math.floor((lastPrediction.avg_sentiment + 1) * lastPrediction.articles_analyzed / 2) - Math.floor((1 - lastPrediction.avg_sentiment) * lastPrediction.articles_analyzed / 2),
    totalArticles: lastPrediction.articles_analyzed
  };
}

// FIXED: Check for existing prediction to prevent duplicates with unique key
async function hasExistingPrediction(supabase: any, symbol: string, price: number): Promise<boolean> {
  const normalizedSymbol = normalizeSymbol(symbol);
  const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from('prediction_history')
    .select('id')
    .eq('symbol', normalizedSymbol)
    .eq('price_at_prediction', price)
    .gte('created_at', thirtyMinutesAgo)
    .limit(1);

  if (error) {
    console.error('Error checking recent prediction:', error);
    return false;
  }

  return data && data.length > 0;
}

// FIXED: Generate unique key for deduplication
function generatePredictionKey(symbol: string, price: number, timestamp: string): string {
  const normalizedSymbol = normalizeSymbol(symbol);
  const priceStr = price.toFixed(2);
  const timeStr = new Date(timestamp).toISOString().slice(0, 16); // YYYY-MM-DDTHH:MM
  return `${normalizedSymbol}_${priceStr}_${timeStr} `;
}

async function fetchLivePrice(symbol: string): Promise<{ price: number; change: number; currency?: string } | null> {
  const ALPHA_VANTAGE_KEY = Deno.env.get('ALPHA_VANTAGE_KEY');

  // 1. Try Yahoo Finance first (Reliable and real-time for free)
  try {
    const sources = [
      `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`,
      `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}`,
    ];

    const userAgents = [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
    ];

    for (const url of sources) {
      try {
        const randomAgent = userAgents[Math.floor(Math.random() * userAgents.length)];
        const response = await fetch(url, {
          headers: { 'User-Agent': randomAgent },
          signal: AbortSignal.timeout(8000)
        });

        if (!response.ok) continue;

        const data = await response.json();
        const quote = data.chart?.result?.[0]?.meta;
        const prices = data.chart?.result?.[0]?.indicators?.quote?.[0]?.close;

        if (quote && ((prices && prices.length > 0) || quote.regularMarketPrice)) {
          let currentPrice = quote.regularMarketPrice;
          if (!currentPrice && prices) {
            for (let i = prices.length - 1; i >= 0; i--) {
              if (prices[i]) {
                currentPrice = prices[i];
                break;
              }
            }
          }

          const previousClose = quote.chartPreviousClose || quote.previousClose;
          const change = previousClose && currentPrice ? ((currentPrice - previousClose) / previousClose) * 100 : 0;

          if (currentPrice > 0 && !isNaN(currentPrice)) {
            let currency = quote.currency;
            if (symbol.includes('.NS') || symbol.includes('.BSE')) currency = 'INR';
            console.log(`[Yahoo Finance] Price for ${symbol}: ${currentPrice.toFixed(2)} ${currency}`);
            return { price: currentPrice, change, currency };
          }
        }
      } catch (e) { continue; }
    }
  } catch (err) {
    console.error('Yahoo Finance major fail:', err);
  }

  // 2. Fallback to Alpha Vantage
  if (ALPHA_VANTAGE_KEY) {
    try {
      const cleanSymbol = symbol.replace('.NS', '.BSE');
      const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${cleanSymbol}&apikey=${ALPHA_VANTAGE_KEY}`;
      const response = await fetch(url);
      const data = await response.json();
      if (data['Global Quote']) {
        const quote = data['Global Quote'];
        const price = parseFloat(quote['05. price']);
        if (!isNaN(price)) {
          const isInr = symbol.includes('.NS') || symbol.includes('.BSE');
          return { price, change: 0, currency: isInr ? 'INR' : 'USD' };
        }
      }
    } catch (e) {
      console.error('[Alpha Vantage] fallback failed:', e);
    }
  }

  return null;
}

async function verifyPastPredictions(supabase: any, symbol: string, currentPrice: number) {
  try {
    // Get unverified predictions older than 4 hours (reduced for more frequent updates)
    const fourHoursAgo = new Date();
    fourHoursAgo.setHours(fourHoursAgo.getHours() - 4);

    const { data: predictions } = await supabase
      .from('prediction_history')
      .select('*')
      .eq('symbol', symbol)
      .is('was_accurate', null)
      .lt('created_at', fourHoursAgo.toISOString())
      .order('created_at', { ascending: false })
      .limit(10);

    if (!predictions || predictions.length === 0) {
      console.log(`No past predictions to verify for ${symbol}`);
      return;
    }

    console.log(`Verifying ${predictions.length} past predictions for ${symbol} with current price: $${currentPrice}`);

    for (const pred of predictions) {
      const priceAtPrediction = pred.price_at_prediction;
      if (!priceAtPrediction || priceAtPrediction <= 0) {
        console.log(`Skipping prediction ${pred.id} - invalid price: ${priceAtPrediction}`);
        continue;
      }

      // Calculate actual price change
      const priceChange = ((currentPrice - priceAtPrediction) / priceAtPrediction) * 100;
      let actualOutcome: 'bullish' | 'bearish' | 'neutral';

      // More realistic outcome determination based on actual market movement
      if (priceChange > 1.5) actualOutcome = 'bullish';
      else if (priceChange < -1.5) actualOutcome = 'bearish';
      else actualOutcome = 'neutral';

      // Improved accuracy logic with more realistic thresholds
      let wasAccurate = false;
      if (pred.prediction === actualOutcome) {
        wasAccurate = true;
      } else if (pred.prediction === 'neutral' && Math.abs(priceChange) < 2) {
        wasAccurate = true;
      } else if (pred.prediction === 'bullish' && priceChange > 0.8) {
        wasAccurate = true;
      } else if (pred.prediction === 'bearish' && priceChange < -0.8) {
        wasAccurate = true;
      }

      console.log(`Prediction ${pred.id}: ${pred.prediction} vs actual ${actualOutcome} (${priceChange.toFixed(2)}%) -> ${wasAccurate ? 'Accurate' : 'Inaccurate'}`);

      await supabase
        .from('prediction_history')
        .update({
          actual_outcome: actualOutcome,
          price_at_verification: currentPrice,
          price_change_percent: priceChange,
          was_accurate: wasAccurate,
          verified_at: new Date().toISOString()
        })
        .eq('id', pred.id);

      console.log(`Updated prediction ${pred.id} with verification results`);
    }
  } catch (error) {
    console.error('Error verifying past predictions:', error);
  }
}

serve(async (req) => {
  console.log('Request received:', req.method, req.url);

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    console.log('Request body:', body);
    const { symbol, includeHistory } = body;

    if (!symbol) {
      return new Response(
        JSON.stringify({ error: 'Symbol is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Validate stock symbol format (more permissive)
    const validFormat = /^[A-Za-z]{1,10}(\.[A-Za-z]{1,5})?$/;
    if (!validFormat.test(symbol.trim())) {
      return new Response(
        JSON.stringify({
          error: 'Invalid stock symbol format',
          message: `"${symbol}" is not a valid stock symbol. Please use proper symbols like AAPL, TCS.NS, or RELIANCE.NS`
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // FIXED: Market hours validation for prediction creation (temporarily disabled for debugging)
    const now = new Date();
    console.log('Current time:', now, 'Market hours check:', isMarketHours(now));

    // Temporarily disable market hours validation to debug 400 error
    // if (!isMarketHours(now)) {
    //   return new Response(
    //     JSON.stringify({ 
    //       error: 'Market closed', 
    //       message: 'Predictions can only be generated during market hours (9:30 AM - 4:00 PM EST on weekdays).' 
    //     }),
    //     { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    //   );
    // }

    // FIXED: Normalize symbol
    const normalizedSymbol = normalizeSymbol(symbol);

    // Check if symbol exists by fetching real data
    try {
      console.log(`Validating symbol: ${normalizedSymbol}`);
      const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${normalizedSymbol}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(8000) // Increased timeout for better reliability
      });

      if (!response.ok) {
        console.log(`Symbol validation failed for ${normalizedSymbol}: ${response.status}`);
        return new Response(
          JSON.stringify({
            error: 'Stock not found',
            message: `"${symbol}" is not a publicly traded stock or doesn't have sufficient data for analysis`
          }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const data = await response.json();
      const quote = data.chart?.result?.[0]?.meta;

      if (!quote || !quote.symbol || !quote.regularMarketPrice) {
        console.log(`Invalid quote data for ${normalizedSymbol}:`, quote);
        return new Response(
          JSON.stringify({
            error: 'Invalid stock data',
            message: `"${symbol}" does not have sufficient market data for analysis`
          }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      console.log(`Symbol ${normalizedSymbol} validated successfully:`, {
        symbol: quote.symbol,
        price: quote.regularMarketPrice,
        currency: quote.currency
      });
    } catch (error) {
      console.error(`Validation error for ${normalizedSymbol}:`, error);
      return new Response(
        JSON.stringify({
          error: 'Validation error',
          message: 'Unable to validate stock symbol. Please try again.'
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Generating sentiment prediction for ${symbol}`);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });

    // Fetch live price
    const livePrice = await fetchLivePrice(symbol);
    console.log(`Live price for ${symbol}:`, livePrice);

    // Fetch 52-Week Data
    let fiftyTwoWeekData = null;
    try {
      const rangeUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${normalizedSymbol}?interval=1wk&range=1y`;
      const rangeResp = await fetch(rangeUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        signal: AbortSignal.timeout(5000)
      });
      if (rangeResp.ok) {
        const rangeJson = await rangeResp.json();
        const quotes = rangeJson.chart?.result?.[0]?.indicators?.quote?.[0];
        if (quotes && quotes.high && quotes.low) {
          const highs = quotes.high.filter((p: any) => typeof p === 'number');
          const lows = quotes.low.filter((p: any) => typeof p === 'number');
          if (highs.length > 0 && lows.length > 0) {
            const high = Math.max(...highs);
            const low = Math.min(...lows);
            const currentPrice = livePrice?.price || highs[highs.length - 1];
            const yearAgoPrice = lows[0];
            const changeYear = ((currentPrice - yearAgoPrice) / yearAgoPrice) * 100;
            fiftyTwoWeekData = { high, low, changeYear, startPrice: yearAgoPrice };
          }
        }
      }
    } catch (e) {
      console.log('Error fetching 52-week data:', e);
    }

    // Verify past predictions if we have current price
    // Note: Verification should be handled by a scheduled job, not during prediction generation
    // to separate concerns and prevent immediate self-verification of just-made predictions (if logic was flawed).
    // if (livePrice) {
    //   await verifyPastPredictions(supabase, symbol, livePrice.price);
    // }

    // Fetch live news from our dedicated news fetching function
    console.log('Fetching live news...');
    const liveNews = await fetchLiveNews(supabase, symbol);
    console.log(`Live news fetched: ${liveNews.length} articles`);

    let avgSentiment = 0, posCount = 0, negCount = 0, neuCount = 0;
    let sentimentData: any[] = [];

    // Use historical data combined with live news
    const oneYearAgo = new Date();
    oneYearAgo.setDate(oneYearAgo.getDate() - 365);

    const { data: articles, error: fetchError } = await supabase
      .from('articles')
      .select('sentiment_compound, sentiment_label, published, title')
      .eq('symbol', normalizedSymbol)
      .gte('published', oneYearAgo.toISOString())
      .not('sentiment_compound', 'is', null)
      .order('published', { ascending: true });

    if (fetchError) {
      console.error('Error fetching historical articles:', fetchError);
      sentimentData = liveNews;
    } else {
      // MERGE live news with historical DB news
      const safeLiveNews = liveNews || [];
      const safeDbArticles = articles || [];

      // Create a map by title to deduplicate (preferring DB version if exists, or live version)
      const articleMap = new Map();

      // Add DB articles first
      safeDbArticles.forEach((a: any) => articleMap.set(a.title, a));

      // Add live news (if title not present, it's new!)
      safeLiveNews.forEach((a: any) => {
        if (!articleMap.has(a.title)) {
          articleMap.set(a.title, a);
        }
      });

      sentimentData = Array.from(articleMap.values());

      // Sort by date descending (newest first)
      sentimentData.sort((a, b) => new Date(b.published).getTime() - new Date(a.published).getTime());
    }

    if (sentimentData.length > 0) {
      avgSentiment = sentimentData.reduce((sum: number, a: any) => sum + (a.sentiment_compound || 0), 0) / sentimentData.length;
      posCount = sentimentData.filter((a: any) => a.sentiment_label === 'positive').length;
      negCount = sentimentData.filter((a: any) => a.sentiment_label === 'negative').length;
      neuCount = sentimentData.filter((a: any) => a.sentiment_label === 'neutral').length;
    } else {
      // Fallback default if absolutely no data (fresh or historical)
      avgSentiment = 0.1;
      posCount = 0;
      negCount = 0;
      neuCount = 0;
    }

    const totalArticles = sentimentData.length;

    // Recent trend (last 30 days vs rest of year)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const recentArticles = sentimentData.filter(a => new Date(a.published) >= thirtyDaysAgo);
    const olderArticles = sentimentData.filter(a => new Date(a.published) < thirtyDaysAgo);

    const recentAvg = recentArticles.length > 0
      ? recentArticles.reduce((sum, a) => sum + (a.sentiment_compound || 0), 0) / recentArticles.length
      : 0;
    const olderAvg = olderArticles.length > 0
      ? olderArticles.reduce((sum, a) => sum + (a.sentiment_compound || 0), 0) / olderArticles.length
      : 0;

    const trend = recentAvg - olderAvg;

    // Fetch prediction history for accuracy stats
    const { data: historyData } = await supabase
      .from('prediction_history')
      .select('*')
      .eq('symbol', symbol)
      .order('created_at', { ascending: false })
      .limit(50);

    const accuracyStats = calculateAccuracyStats(historyData || []);

    // Use AI for prediction
    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");

    let prediction;

    if (!OPENAI_API_KEY) {
      console.log("Using algorithmic prediction (no OpenAI key)");
      prediction = generateAlgorithmicPrediction(symbol, avgSentiment, trend, posCount, negCount, neuCount, sentimentData.length);
    } else {
      const recentHeadlines = recentArticles.slice(-5).map(a => a.title).join('; ');

      const prompt = `Analyze this stock sentiment data and predict future sentiment for ${symbol}.
Consider both SHORT-TERM (breaking news) and LONG-TERM (52-week) trends.

52-Week Market Data:
${fiftyTwoWeekData ? `- 52-Week Range: Low ${fiftyTwoWeekData.low.toFixed(2)} - High ${fiftyTwoWeekData.high.toFixed(2)}
- Current Position: $${livePrice?.price.toFixed(2)}
- 1-Year Price Change: ${fiftyTwoWeekData.changeYear > 0 ? '+' : ''}${fiftyTwoWeekData.changeYear.toFixed(2)}%` : '- Not available'}

Sentiment Analysis (Past 12 Months):
- Total articles analyzed: ${sentimentData.length}
- Yearly Average Sentiment: ${avgSentiment.toFixed(3)} (range: -1 to 1)
- Long-term Trend: ${olderAvg.toFixed(3)} (first 11 months) -> ${recentAvg.toFixed(3)} (last 30 days)
- Momentum: ${trend > 0 ? 'Improving' : 'Declining'} by ${Math.abs(trend).toFixed(3)}
- Distribution: ${posCount} positive, ${neuCount} neutral, ${negCount} negative

Current Headlines (Last 30 Days):
${recentHeadlines || 'No recent headlines'}

${accuracyStats.totalPredictions > 0 ? `- Historical accuracy: ${accuracyStats.accuracyRate.toFixed(1)}%` : ''}

Task: Predict the stock's movement direction based on the convergence/divergence of 52-week price trends and recent sentiment.
Return ONLY a valid JSON object:
{
  "prediction": "bullish" | "bearish" | "neutral",
  "confidence": 0.0-1.0,
  "shortTermOutlook": "1-2 sentences on immediate direction (1 week)",
  "mediumTermOutlook": "1-2 sentences on 52-week trend vs current sentiment",
  "keyFactors": ["factor1", "factor2", "factor3"],
  "riskLevel": "low" | "medium" | "high",
  "sentimentMomentum": "accelerating" | "decelerating" | "stable"
}`;

      try {
        const response = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${OPENAI_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gpt-4",
            messages: [{ role: "user", content: prompt }],
            max_tokens: 1000
          }),
        });

        if (!response.ok) {
          console.error("AI API error:", response.status);
          prediction = generateAlgorithmicPrediction(symbol, avgSentiment, trend, posCount, negCount, neuCount, sentimentData.length);
        } else {
          const data = await response.json();
          const content = data.choices[0].message.content;

          try {
            const jsonMatch = content.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              prediction = { ...JSON.parse(jsonMatch[0]), source: 'ai' };
            } else {
              prediction = { ...JSON.parse(content), source: 'ai' };
            }
          } catch (parseError) {
            console.error("Failed to parse AI response:", parseError);
            prediction = generateAlgorithmicPrediction(symbol, avgSentiment, trend, posCount, negCount, neuCount, sentimentData.length);
          }
        }
      } catch (aiError) {
        console.error("AI prediction failed:", aiError);
        prediction = generateAlgorithmicPrediction(symbol, avgSentiment, trend, posCount, negCount, neuCount, sentimentData.length);
      }
    }

    let dbError = null;
    try {
      // FIXED: Check for duplicate predictions (temporarily disabled for debugging)
      console.log('Checking for duplicates:', normalizedSymbol, livePrice?.price);

      // Temporarily disable duplicate check to allow new predictions
      // if (livePrice && await hasExistingPrediction(supabase, normalizedSymbol, livePrice.price)) {
      //   console.log('Duplicate prediction detected, skipping storage');
      //   return new Response(
      //     JSON.stringify({ 
      //       error: 'Duplicate prediction', 
      //       message: 'A prediction for this symbol at the same price was made recently. Please wait before generating another prediction.' 
      //     }),
      //     { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      //   );
      // }

      const now = new Date().toISOString();

      console.log('Attempting to insert prediction:', {
        symbol: normalizedSymbol,
        prediction: prediction.prediction,
        confidence: prediction.confidence,
        price: livePrice?.price
      });

      const { error, data } = await supabase
        .from('prediction_history')
        .insert({
          id: crypto.randomUUID(),
          symbol: normalizedSymbol, // FIXED: Use normalized symbol
          prediction: prediction.prediction,
          confidence: prediction.confidence,
          risk_level: prediction.riskLevel,
          sentiment_momentum: prediction.sentimentMomentum,
          avg_sentiment: avgSentiment,
          articles_analyzed: sentimentData.length,
          price_at_prediction: livePrice?.price || null,
          source: prediction.source || 'algorithmic',
          created_at: now
        })
        .select();

      console.log('Insert result:', { error, data });

      if (error) throw error;
      console.log('Prediction stored in history successfully');
    } catch (storeError: any) {
      console.error('Failed to store prediction:', storeError);
      dbError = storeError.message || JSON.stringify(storeError);
    }

    // Generate Technical Prediction (52-Week based)
    let technicalPrediction: any = {
      prediction: 'neutral',
      confidence: 0,
      reasoning: 'Insufficient technical data available.'
    };

    if (fiftyTwoWeekData) {
      const { high, low, changeYear, startPrice } = fiftyTwoWeekData;
      const current = livePrice?.price || startPrice;

      // Simple technical logic based on 52-week range position
      const range = high - low;
      const position = (current - low) / range; // 0 to 1 (0=low, 1=high)

      const currencySym = symbol.endsWith('.NS') ? '₹' : '$';

      if (position > 0.8) {
        technicalPrediction = {
          prediction: 'bullish',
          confidence: 0.7 + (changeYear > 10 ? 0.1 : 0),
          reasoning: `Trading near 52-week high (${currencySym}${high.toFixed(2)}). Strong upward momentum with ${changeYear.toFixed(1)}% yearly gain.`
        };
      } else if (position < 0.2) {
        technicalPrediction = {
          prediction: 'bearish',
          confidence: 0.7 + (changeYear < -10 ? 0.1 : 0),
          reasoning: `Trading near 52-week low (${currencySym}${low.toFixed(2)}). Significant downward trend with ${changeYear.toFixed(1)}% yearly loss.`
        };
      } else {
        technicalPrediction = {
          prediction: 'neutral',
          confidence: 0.5,
          reasoning: `Trading in the middle of 52-week range (${currencySym}${low.toFixed(2)} - ${currencySym}${high.toFixed(2)}). Consolidation phase.`
        };
      }
    }

    const { prediction: sentimentPred, confidence: sentimentConf, shortTermOutlook: sentimentReason } = prediction;

    // Construct the dual prediction object
    const finalResult = {
      symbol,
      ...prediction,
      technicalAnalysis: technicalPrediction, // New 52-week prediction
      sentimentAnalysis: { // New Live News prediction
        prediction: sentimentPred,
        confidence: sentimentConf,
        reasoning: sentimentReason,
        source: 'Live News & AI Analysis'
      },
      historicalData: {
        totalArticles: sentimentData.length,
        avgSentiment,
        posCount,
        negCount,
        neuCount,
        trend,
      },
      livePrice: livePrice || null,
      accuracyStats,
      predictionHistory: includeHistory ? (historyData || []).slice(0, 20) : [],
      generatedAt: new Date().toISOString(),
      source: prediction.source || 'algorithmic',
    };

    return new Response(
      JSON.stringify(finalResult),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in predict-sentiment:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

function calculateAccuracyStats(history: any[]) {
  const verified = history.filter(p => p.was_accurate !== null);
  const accurate = verified.filter(p => p.was_accurate === true);

  const byType = {
    bullish: { total: 0, correct: 0 },
    bearish: { total: 0, correct: 0 },
    neutral: { total: 0, correct: 0 },
  };

  verified.forEach(p => {
    const type = p.prediction as keyof typeof byType;
    if (byType[type]) {
      byType[type].total++;
      if (p.was_accurate) byType[type].correct++;
    }
  });

  return {
    totalPredictions: history.length,
    verifiedPredictions: verified.length,
    accuratePredictions: accurate.length,
    accuracyRate: verified.length > 0 ? (accurate.length / verified.length) * 100 : 0,
    byType,
    avgConfidence: history.length > 0
      ? history.reduce((sum, p) => sum + (p.confidence || 0), 0) / history.length * 100
      : 0,
  };
}

function generateAlgorithmicPrediction(
  symbol: string,
  avgSentiment: number,
  trend: number,
  posCount: number,
  negCount: number,
  neuCount: number,
  totalArticles: number
) {
  let prediction: 'bullish' | 'bearish' | 'neutral';
  let confidence: number;
  let riskLevel: 'low' | 'medium' | 'high';
  let momentum: 'accelerating' | 'decelerating' | 'stable';
  // FIXED: Improved prediction logic with clearer thresholds
  const sentimentStrength = Math.abs(avgSentiment);
  const trendStrength = Math.abs(trend);

  if (avgSentiment > 0.15 && trend >= 0) {
    prediction = 'bullish';
    confidence = Math.min(0.85, 0.5 + sentimentStrength + trendStrength * 0.5);
  } else if (avgSentiment < -0.15 && trend <= 0) {
    prediction = 'bearish';
    confidence = Math.min(0.85, 0.5 + sentimentStrength + trendStrength * 0.5);
  } else if (avgSentiment > 0.05) {
    prediction = 'bullish';
    confidence = Math.min(0.65, 0.4 + sentimentStrength);
  } else if (avgSentiment < -0.05) {
    prediction = 'bearish';
    confidence = Math.min(0.65, 0.4 + sentimentStrength);
  } else {
    prediction = 'neutral';
  }

  // FIXED: Explicitly calculate sentiment percentages and ensure they sum to 100%
  const totalCount = posCount + negCount + neuCount;

  // Calculate raw percentages
  let posPct = totalCount > 0 ? (posCount / totalCount) * 100 : 0;
  let negPct = totalCount > 0 ? (negCount / totalCount) * 100 : 0;
  let neuPct = totalCount > 0 ? (neuCount / totalCount) * 100 : 0;

  // Normalize to ensure sum is exactly 100%
  const total = posPct + negPct + neuPct;
  if (total > 0) {
    posPct = (posPct / total) * 100;
    negPct = (negPct / total) * 100;
    neuPct = (neuPct / total) * 100;
  }

  // Calculate sentiment volatility (standard deviation) using normalized values
  let sentimentVolatility = 0.5; // Default high volatility
  if (totalCount > 0) {
    const meanSentiment = avgSentiment;
    const posDev = Math.pow(1 - meanSentiment, 2) * (posPct / 100);
    const negDev = Math.pow(-1 - meanSentiment, 2) * (negPct / 100);
    const neuDev = Math.pow(0 - meanSentiment, 2) * (neuPct / 100);
    const variance = posDev + negDev + neuDev;
    sentimentVolatility = Math.sqrt(variance);
  }

  // Higher confidence when sentiment is consistent (low volatility) and strong
  const baseConfidence = Math.abs(avgSentiment);
  const consistencyBonus = (1 - sentimentVolatility) * 0.4; // Bonus for consistent sentiment
  const dataQualityBonus = Math.min(totalArticles / 15, 0.3); // Bonus for more data

  // Confidence is inverse of volatility + strength + data quality
  confidence = Math.min(0.95, Math.max(0.15,
    baseConfidence + consistencyBonus + dataQualityBonus
  ));

  // FIXED: Real risk level calculation based on sentiment volatility and data quality
  const riskVolatility = sentimentVolatility; // Use calculated sentiment volatility

  // Risk factors: high volatility, low data quality, inconsistent sentiment
  const dataQualityRisk = totalArticles < 5 ? 0.3 : totalArticles < 10 ? 0.15 : 0;
  const sentimentConsistencyRisk = sentimentVolatility > 0.6 ? 0.2 : sentimentVolatility > 0.4 ? 0.1 : 0;

  const totalRisk = riskVolatility + dataQualityRisk + sentimentConsistencyRisk;

  if (totalRisk > 0.8) {
    riskLevel = 'high';
  } else if (totalRisk > 0.5) {
    riskLevel = 'medium';
  } else {
    riskLevel = 'low';
  }

  // FIXED: Real momentum calculation based on trend strength and direction
  const trendDirection = trend > 0 ? 1 : trend < 0 ? -1 : 0;

  // Calculate Rate of Change (ROC) for sentiment
  const roc = trendStrength * trendDirection;

  // Momentum classification based on ROC and trend strength
  if (trendStrength > 0.15 && trendDirection > 0) {
    momentum = 'accelerating'; // Strong positive trend
  } else if (trendStrength > 0.15 && trendDirection < 0) {
    momentum = 'decelerating'; // Strong negative trend
  } else if (trendStrength < 0.05) {
    momentum = 'stable'; // Very weak trend - essentially stable
  } else {
    // Moderate trends - classify based on direction
    momentum = trendDirection > 0 ? 'accelerating' : 'decelerating';
  }

  const keyFactors = [];
  if (posCount > negCount * 1.5) keyFactors.push('Strong positive news coverage');
  if (negCount > posCount * 1.5) keyFactors.push('Elevated negative sentiment');
  if (trend > 0.05) keyFactors.push('Improving sentiment trend');
  if (trend < -0.05) keyFactors.push('Declining sentiment momentum');
  if (totalArticles > 20) keyFactors.push('High media attention');
  if (totalArticles < 5) keyFactors.push('Limited news coverage');
  if (keyFactors.length === 0) keyFactors.push('Mixed market signals');

  return {
    prediction,
    confidence: Math.round(confidence * 100) / 100,
    shortTermOutlook: prediction === 'bullish'
      ? `Positive momentum expected to continue over the next week with ${Math.round(confidence * 100)}% confidence.`
      : prediction === 'bearish'
        ? `Caution advised for the short term as negative sentiment persists.`
        : `Market sentiment remains mixed; expect consolidation in the near term.`,
    mediumTermOutlook: prediction === 'bullish'
      ? `If current positive trend continues, expect sustained upward pressure over the coming month.`
      : prediction === 'bearish'
        ? `Extended weakness possible unless sentiment shifts significantly.`
        : `Watch for catalyst events that could break the current neutral pattern.`,
    keyFactors: keyFactors.slice(0, 3),
    riskLevel,
    sentimentMomentum: momentum,
    source: 'algorithmic',
  };
}

// Helper to invoke the dedicated news fetching function
async function fetchLiveNews(supabase: any, symbol: string): Promise<any[]> {
  try {
    console.log(`Invoking fetch-stock-news for ${symbol}...`);
    const { data, error } = await supabase.functions.invoke('fetch-stock-news', {
      body: { symbol }
    });

    if (error) {
      console.error('Error invoking fetch-stock-news:', error);
      return [];
    }

    console.log(`fetch-stock-news result for ${symbol}:`, data);

    const fetchedArticles = data?.articles || [];
    console.log(`fetch-stock-news returned ${fetchedArticles.length} live articles for ${symbol}`);

    return fetchedArticles;

  } catch (e) {
    console.error('Exception in fetchLiveNews:', e);
    // Return empty array to allow the process to continue with historical data
    return [];
  }
}
