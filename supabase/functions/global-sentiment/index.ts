import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// RSS Feed Map
const RSS_SOURCES: Record<string, Array<{ name: string; url: string }>> = {
  'India': [
    { name: 'Economic Times', url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms' },
    { name: 'MoneyControl', url: 'https://www.moneycontrol.com/rss/marketreports.xml' },
    { name: 'Business Standard', url: 'https://www.business-standard.com/rss/markets-106.rss' }
  ],
  'US': [
    { name: 'Yahoo Finance', url: 'https://finance.yahoo.com/news/rssindex' },
    { name: 'MarketWatch', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories' }
  ],
  'Europe': [
    { name: 'CNBC Europe', url: 'https://www.cnbc.com/id/19794221/device/rss/rss.html' },
    { name: 'Euronews Business', url: 'https://www.euronews.com/rss?format=xml&level=theme&name=business' }
  ],
  'UK': [
    { name: 'BBC Business', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
    { name: 'Sky News Business', url: 'https://feeds.skynews.com/feeds/rss/business.xml' }
  ],
  'China': [
    { name: 'SCMP Business', url: 'https://www.scmp.com/rss/91/feed' },
    { name: 'CNBC Asia', url: 'https://www.cnbc.com/id/19789731/device/rss/rss.html' }
  ],
  'Japan': [
    { name: 'Nikkei Asia', url: 'https://asia.nikkei.com/rss/feed/nar' }
  ],
  'Australia': [
    { name: 'ABC Business', url: 'https://www.abc.net.au/news/feed/51892/rss.xml' }
  ],
  'Canada': [
    { name: 'Financial Post', url: 'https://financialpost.com/category/financial-post-top-stories/feed' }
  ],
  'Global': [
    { name: 'Reuters Business', url: 'https://www.reutersagency.com/feed/?best-topics=business-finance&post_type=best' },
    { name: 'Bloomberg', url: 'https://feeds.bloomberg.com/markets/news.rss' }
  ]
};

function analyzeSentiment(text: string): { score: number; label: string } {
  const positiveWords = [
    'rise', 'gain', 'up', 'surge', 'profit', 'growth', 'bullish', 'strong', 'positive',
    'rally', 'boost', 'improve', 'success', 'record', 'high', 'upgrade', 'buy', 'optimistic',
    'outperform', 'beat', 'momentum', 'breakthrough', 'expansion', 'recovery', 'soar', 'jump',
    'climb', 'rebound'
  ];
  const negativeWords = [
    'fall', 'loss', 'down', 'drop', 'decline', 'bearish', 'weak', 'negative', 'crash',
    'plunge', 'concern', 'worry', 'fear', 'miss', 'cut', 'downgrade', 'sell', 'risk',
    'slump', 'tumble', 'slide', 'sink', 'recession', 'crisis', 'warning', 'inflation', 'war'
  ];

  const lowerText = text.toLowerCase();
  let score = 0;

  positiveWords.forEach(word => {
    if (lowerText.includes(word)) score += 1;
  });

  negativeWords.forEach(word => {
    if (lowerText.includes(word)) score -= 1;
  });

  const label = score > 0 ? 'Positive' : score < 0 ? 'Negative' : 'Neutral';
  return { score, label };
}

async function fetchHeadlinesFromRSS(source: { name: string; url: string }, region: string): Promise<Array<{ headline: string; region: string; source: string; sentiment: string }>> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000); // 8s timeout

    const response = await fetch(source.url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        'Accept': 'application/rss+xml, application/xml, text/xml, */*'
      },
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      console.error(`Status ${response.status} fetching ${source.name}`);
      return [];
    }

    const xml = await response.text();
    const items: Array<{ headline: string; region: string; source: string; sentiment: string }> = [];

    // Simple regex to extract titles from RSS/XML
    // Match <item>...<title>...</title>...</item>
    const itemMatches = xml.match(/<item>([\s\S]*?)<\/item>/g) || xml.match(/<entry>([\s\S]*?)<\/entry>/g) || [];

    for (const itemXml of itemMatches.slice(0, 15)) { // Limit to 15 per source
      const titleMatch = itemXml.match(/<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/title>/);
      if (titleMatch && titleMatch[1]) {
        const headline = titleMatch[1].trim()
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'");

        if (headline.length > 10) {
          const sentiment = analyzeSentiment(headline);
          items.push({
            headline,
            region,
            source: source.name,
            sentiment: sentiment.label
          });
        }
      }
    }

    console.log(`${source.name} (${region}): Found ${items.length} headlines`);
    return items;

  } catch (error) {
    console.error(`Error fetching ${source.name}:`, error instanceof Error ? error.message : String(error));
    return [];
  }
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { region } = await req.json();
    console.log(`Fetching global sentiment${region ? ` for ${region}` : ' for all regions'}...`);

    const regionsToFetch = region ? [region] : Object.keys(RSS_SOURCES);
    const fetchPromises: Promise<any>[] = [];

    regionsToFetch.forEach(r => {
      const sources = RSS_SOURCES[r];
      if (sources) {
        sources.forEach(source => {
          fetchPromises.push(fetchHeadlinesFromRSS(source, r));
        });
      }
    });

    const results = await Promise.all(fetchPromises);
    const allHeadlines = results.flat();

    console.log(`Total headlines collected: ${allHeadlines.length}`);

    // Aggregate by region
    const regionStats: Record<string, { positive: number; neutral: number; negative: number; total: number }> = {};

    // Initialize stats for all requested regions
    regionsToFetch.forEach(r => {
      regionStats[r] = { positive: 0, neutral: 0, negative: 0, total: 0 };
    });

    allHeadlines.forEach(item => {
      if (!regionStats[item.region]) {
        regionStats[item.region] = { positive: 0, neutral: 0, negative: 0, total: 0 };
      }

      regionStats[item.region].total++;
      if (item.sentiment === 'Positive') regionStats[item.region].positive++;
      else if (item.sentiment === 'Negative') regionStats[item.region].negative++;
      else regionStats[item.region].neutral++;
    });

    // Calculate percentages
    const results_data = Object.entries(regionStats).map(([regionName, stats]) => {
      if (stats.total === 0) {
        return {
          region: regionName,
          positive: '0.0',
          neutral: '0.0',
          negative: '0.0',
          total: 0
        };
      }

      let posPct = (stats.positive / stats.total) * 100;
      let negPct = (stats.negative / stats.total) * 100;
      let neuPct = (stats.neutral / stats.total) * 100;

      // Normalize
      const total = posPct + neuPct + negPct;
      if (total > 0) {
        posPct = (posPct / total) * 100;
        negPct = (negPct / total) * 100;
        neuPct = (neuPct / total) * 100;
      }

      return {
        region: regionName,
        positive: posPct.toFixed(1),
        neutral: neuPct.toFixed(1),
        negative: negPct.toFixed(1),
        total: stats.total
      };
    });

    return new Response(
      JSON.stringify({
        success: true,
        data: results_data,
        headlines: allHeadlines,
        lastUpdated: new Date().toISOString()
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
