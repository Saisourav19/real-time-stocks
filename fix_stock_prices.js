import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envConfig = dotenv.parse(fs.readFileSync(path.resolve(__dirname, '.env')));
for (const k in envConfig) process.env[k] = envConfig[k];

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY; // Use Service Role Key to bypass RLS

const supabase = createClient(supabaseUrl, supabaseKey);

const symbols = [
    'TCS.NS', 'RELIANCE.NS', 'INFY.NS', 'HDFCBANK.NS', 'ICICIBANK.NS',
    'AAPL', 'GOOGL', 'MSFT', 'TSLA'
];

async function fetchPrice(symbol) {
    try {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`;
        const resp = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
        const data = await resp.json();
        const quote = data.chart?.result?.[0]?.meta;
        if (quote && quote.regularMarketPrice) {
            const price = quote.regularMarketPrice;
            const prevClose = quote.previousClose || quote.chartPreviousClose;
            const changePercent = prevClose ? ((price - prevClose) / prevClose) * 100 : 0;
            return { price, changePercent, currency: quote.currency };
        }
    } catch (e) {
        console.error(`Error for ${symbol}:`, e.message);
    }
    return null;
}

async function fixPrices() {
    console.log("=== FIXING LIVE PRICES FOR WATCHLIST ===");
    for (const symbol of symbols) {
        const data = await fetchPrice(symbol);
        if (data) {
            console.log(`Updating ${symbol}: ${data.price} (${data.changePercent}%)`);
            const { error } = await supabase.from('price_snapshots').insert({
                id: crypto.randomUUID(),
                symbol,
                price: data.price,
                change_percent: data.changePercent,
                currency: data.currency,
                timestamp: new Date().toISOString()
            });
            if (error) console.error(`Failed to update ${symbol}:`, error.message);
        }
        await new Promise(r => setTimeout(r, 500));
    }
    console.log("Done!");
}

fixPrices();
