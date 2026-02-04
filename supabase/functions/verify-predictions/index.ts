import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function fetchLivePrice(symbol: string): Promise<{ price: number; change: number } | null> {
  const ALPHA_VANTAGE_KEY = Deno.env.get('ALPHA_VANTAGE_KEY');

  if (ALPHA_VANTAGE_KEY) {
    try {
      console.log(`Verifying ${symbol} with Alpha Vantage...`);
      const cleanSymbol = symbol.replace('.NS', '.BSE');
      const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${cleanSymbol}&apikey=${ALPHA_VANTAGE_KEY}`;

      const response = await fetch(url);
      const data = await response.json();

      if (data['Global Quote']) {
        const quote = data['Global Quote'];
        const price = parseFloat(quote['05. price']);
        const changeStr = quote['10. change percent']?.replace('%', '');
        const change = parseFloat(changeStr);

        if (!isNaN(price) && !isNaN(change)) {
          console.log(`AV Price for ${symbol}: ${price} (${change}%)`);
          return { price, change };
        }
      }
    } catch (e) {
      console.error('Alpha Vantage verification failed:', e);
    }
  }

  try {
    // Fallback to Yahoo with more robust options
    const sources = [
      `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`,
      `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}`, // No params backup
    ];

    const userAgents = [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:89.0) Gecko/20100101 Firefox/89.0'
    ];

    for (const url of sources) {
      try {
        const randomAgent = userAgents[Math.floor(Math.random() * userAgents.length)];
        const response = await fetch(url, {
          headers: {
            'User-Agent': randomAgent,
            'Accept': 'application/json',
          },
          signal: AbortSignal.timeout(8000)
        });

        if (!response.ok) continue;

        const data = await response.json();
        const quote = data.chart?.result?.[0]?.meta;
        const prices = data.chart?.result?.[0]?.indicators?.quote?.[0]?.close;

        if (quote && ((prices && prices.length > 0) || quote.regularMarketPrice)) {
          // Robust price extraction
          let currentPrice = quote.regularMarketPrice;

          if (!currentPrice && prices) {
            // Find last valid price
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
            console.log(`Yahoo Price fetched for ${symbol}: ${currentPrice} (${change > 0 ? '+' : ''}${change.toFixed(2)}%)`);
            return { price: currentPrice, change };
          }
        }
      } catch (sourceError: any) {
        console.log(`Failed to fetch from ${url}:`, sourceError.message);
        continue;
      }
    }

    return null;
  } catch (error) {
    console.error('Error fetching live price:', error);
    return null;
  }
}

// FIXED: Market hours validation and T+1 evaluation window at market close
// Helper to get time in specific timezone
function getExchangeTime(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false
  });

  const parts = formatter.formatToParts(date);
  const partMap = Object.fromEntries(parts.map(p => [p.type, p.value]));

  return {
    year: parseInt(partMap.year),
    month: parseInt(partMap.month),
    day: parseInt(partMap.day),
    hour: parseInt(partMap.hour),
    minute: parseInt(partMap.minute),
    dayOfWeek: date.toLocaleDateString('en-US', { timeZone, weekday: 'long' })
  };
}

function isExchangeClosed(symbol: string, date: Date): boolean {
  if (symbol.includes('.NS') || symbol.includes('.BSE')) {
    // Indian Markets (NSE/BSE) - 9:15 AM to 3:30 PM IST
    const ist = getExchangeTime(date, 'Asia/Kolkata');
    console.log(`Checking IST time: ${ist.hour}:${ist.minute} (${ist.dayOfWeek})`);

    if (ist.dayOfWeek === 'Saturday' || ist.dayOfWeek === 'Sunday') return true;
    if (ist.hour > 15 || (ist.hour === 15 && ist.minute >= 30)) return true;
    if (ist.hour < 9 || (ist.hour === 9 && ist.minute < 15)) return true;
    return false;
  } else {
    // US Markets (NYSE/NASDAQ) - 9:30 AM to 4:00 PM EST
    const est = getExchangeTime(date, 'America/New_York');
    console.log(`Checking EST time: ${est.hour}:${est.minute} (${est.dayOfWeek})`);

    if (est.dayOfWeek === 'Saturday' || est.dayOfWeek === 'Sunday') return true;
    if (est.hour >= 16) return true;
    if (est.hour < 9 || (est.hour === 9 && est.minute < 30)) return true;
    return false;
  }
}

function shouldVerifyPrediction(prediction: any): boolean {
  if (!prediction.created_at) return false;

  const now = new Date();
  const createdDate = new Date(prediction.created_at);

  // Calculate age in hours
  const hoursSinceCreation = (now.getTime() - createdDate.getTime()) / (1000 * 60 * 60);

  // Rule 1: Must be at least 1 hour old to prevent instant glitches (or just leave at 0 if we trust market status)
  if (hoursSinceCreation < 0.5) return false;

  // Rule 2: If it's a different day, it's always ready for verification (assuming one market close passed)
  // Actually, simplified rule: Is the exchange CURRENTLY closed?
  const closed = isExchangeClosed(prediction.symbol, now);

  console.log(`Prediction ${prediction.id} for ${prediction.symbol}: Market closed? ${closed}`);
  return closed;
}
async function verifyPrediction(prediction: any, currentPrice: number) {
  const priceAtPrediction = prediction.price_at_prediction;
  if (!priceAtPrediction || priceAtPrediction <= 0) {
    console.log(`Skipping prediction ${prediction.id} - invalid price at prediction: ${priceAtPrediction}`);
    return null;
  }

  const priceChange = ((currentPrice - priceAtPrediction) / priceAtPrediction) * 100;
  let actualOutcome: 'bullish' | 'bearish' | 'neutral';

  // FIXED: Very tight neutral band to ±0.25% for strict validation
  // Bullish: > +0.25% change
  // Bearish: < -0.25% change  
  // Neutral: between -0.25% and +0.25%
  const NEUTRAL_BAND = 0.25;

  if (priceChange > NEUTRAL_BAND) {
    actualOutcome = 'bullish';
  } else if (priceChange < -NEUTRAL_BAND) {
    actualOutcome = 'bearish';
  } else {
    actualOutcome = 'neutral';
  }

  // FIXED: Strict accuracy rules - exact match required
  // Bullish → Neutral = Incorrect (no more bias)
  // Bearish → Neutral = Incorrect
  // Neutral → Bullish/Bearish = Incorrect
  // Only exact matches count as accurate
  const wasAccurate = prediction.prediction === actualOutcome;

  return {
    actual_outcome: actualOutcome,
    price_at_verification: currentPrice,
    price_change_percent: priceChange,
    was_accurate: wasAccurate,
    verified_at: new Date().toISOString()
  };
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log('Starting prediction verification job...');

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Check for force flag in request body
    let forceVerify = false;
    try {
      const body = await req.json();
      forceVerify = body.force === true;
    } catch {
      // Body might be empty, which is fine
    }

    let query = supabase
      .from('prediction_history')
      .select('*')
      .is('was_accurate', null)
      .order('created_at', { ascending: false })
      .limit(100);

    // FIXED: Apply T+1 evaluation window (reduced to 1h to allow same-day verification after close)
    if (!forceVerify) {
      const oneHourAgo = new Date();
      oneHourAgo.setHours(oneHourAgo.getHours() - 1);
      query = query.or(`created_at.lt.${oneHourAgo.toISOString()},created_at.is.null`);
    }

    const { data: predictions, error } = await query;

    if (error) {
      console.error('Error fetching predictions:', error);
      throw error;
    }

    if (!predictions || predictions.length === 0) {
      console.log('No predictions to verify');
      return new Response(
        JSON.stringify({ success: true, message: 'No predictions to verify', verified: 0 }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Found ${predictions.length} predictions to verify`);

    let verifiedCount = 0;
    let errorCount = 0;

    // Group predictions by symbol to minimize API calls
    const symbolGroups = predictions.reduce((groups: Record<string, any[]>, pred: any) => {
      if (!groups[pred.symbol]) groups[pred.symbol] = [];
      groups[pred.symbol].push(pred);
      return groups;
    }, {} as Record<string, any[]>);

    for (const [symbol, symbolPredictions] of Object.entries(symbolGroups)) {
      try {
        const predictions = symbolPredictions as any[];
        console.log(`Verifying ${predictions.length} predictions for ${symbol}`);

        const livePrice = await fetchLivePrice(symbol);
        if (!livePrice) {
          console.log(`Failed to fetch price for ${symbol}, skipping ${predictions.length} predictions`);
          errorCount += predictions.length;
          continue;
        }

        // Verify each prediction for this symbol
        for (const prediction of predictions) {
          try {
            // Fix missing created_at if null
            if (!prediction.created_at) {
              console.log(`Fixing missing created_at for prediction ${prediction.id}`);
              const now = new Date().toISOString();
              await supabase.from('prediction_history').update({ created_at: now }).eq('id', prediction.id);
              prediction.created_at = now;
            }

            // FIXED: Check T+1 window and market hours
            if (!forceVerify && !shouldVerifyPrediction(prediction)) {
              console.log(`Skipping prediction ${prediction.id} - not ready for verification (T+1 window or market hours)`);
              continue;
            }
            const verification = await verifyPrediction(prediction, livePrice.price);
            if (verification) {
              await supabase
                .from('prediction_history')
                .update(verification)
                .eq('id', prediction.id);

              // FIXED: Track accuracy by prediction type
              await supabase.rpc('update_accuracy_by_type', {
                p_prediction_type: prediction.prediction,
                p_was_accurate: verification.was_accurate
              });

              // FIXED: Track confidence calibration
              if (prediction.confidence) {
                await supabase.rpc('update_confidence_calibration', {
                  p_confidence: prediction.confidence,
                  p_was_accurate: verification.was_accurate
                });
              }

              verifiedCount++;
              console.log(`Verified prediction ${prediction.id}: ${prediction.prediction} -> ${verification.actual_outcome} (${verification.was_accurate ? 'ACCURATE' : 'INACCURATE'})`);
            }
          } catch (predError) {
            console.error(`Error verifying prediction ${prediction.id}:`, predError);
            errorCount++;
          }
        }

        // Add delay between symbols to avoid rate limiting
        if (Object.keys(symbolGroups).indexOf(symbol) < Object.keys(symbolGroups).length - 1) {
          await new Promise(resolve => setTimeout(resolve, 2000)); // Increased delay slightly
        }
      } catch (symbolError: any) {
        console.error(`Error processing symbol ${symbol}:`, symbolError);
        const predictions = symbolPredictions as any[];
        errorCount += predictions.length;
      }
    }

    console.log(`Verification complete: ${verifiedCount} verified, ${errorCount} errors`);

    return new Response(
      JSON.stringify({
        success: true,
        message: `Verified ${verifiedCount} predictions`,
        verified: verifiedCount,
        errors: errorCount,
        total: predictions.length
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in verification job:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
