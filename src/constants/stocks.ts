export interface StockSuggestion {
    symbol: string;
    name: string;
}

export const VALID_STOCKS: StockSuggestion[] = [
    { symbol: '^NSEI', name: 'NIFTY 50' },
    { symbol: '^BSESN', name: 'SENSEX' },
    { symbol: 'AAPL', name: 'Apple Inc.' },
    { symbol: 'MSFT', name: 'Microsoft Corp' },
    { symbol: 'GOOGL', name: 'Alphabet Inc' },
    { symbol: 'AMZN', name: 'Amazon' },
    { symbol: 'TSLA', name: 'Tesla Inc' },
    { symbol: 'META', name: 'Meta Platforms' },
    { symbol: 'NVDA', name: 'NVIDIA Corp' },
    { symbol: 'NFLX', name: 'Netflix' },
    { symbol: 'RELIANCE.NS', name: 'Reliance Industries' },
    { symbol: 'TCS.NS', name: 'Tata Consultancy Services' },
    { symbol: 'INFY.NS', name: 'Infosys' },
    { symbol: 'HDFCBANK.NS', name: 'HDFC Bank' },
    { symbol: 'ICICIBANK.NS', name: 'ICICI Bank' },
    { symbol: 'HINDUNILVR.NS', name: 'Hindustan Unilever' },
    { symbol: 'ITC.NS', name: 'ITC Limited' },
    { symbol: 'SBIN.NS', name: 'State Bank of India' },
    { symbol: 'BHARTIARTL.NS', name: 'Bharti Airtel' },
    { symbol: 'KOTAKBANK.NS', name: 'Kotak Mahindra Bank' },
    { symbol: 'LT.NS', name: 'Larsen & Toubro' },
    { symbol: 'BAJFINANCE.NS', name: 'Bajaj Finance' },
    { symbol: 'TATAMOTORS.NS', name: 'Tata Motors' },
    { symbol: 'ADANIENT.NS', name: 'Adani Enterprises' },
    { symbol: 'WIPRO.NS', name: 'Wipro Limited' },
    { symbol: 'AXISBANK.NS', name: 'Axis Bank' },
    { symbol: 'TITAN.NS', name: 'Titan Company' },
    { symbol: 'ULTRACEMCO.NS', name: 'UltraTech Cement' },
    { symbol: 'SUNPHARMA.NS', name: 'Sun Pharmaceutical' },
    { symbol: 'ONGC.NS', name: 'Oil & Natural Gas Corp' },
    { symbol: 'NTPC.NS', name: 'NTPC Limited' },
    { symbol: 'M&M.NS', name: 'Mahindra & Mahindra' },
    { symbol: 'ZOMATO.NS', name: 'Zomato Limited' },
    { symbol: 'BHEL.NS', name: 'Bharat Heavy Electricals' },
    { symbol: 'PNB.NS', name: 'Punjab National Bank' },
    { symbol: 'IRFC.NS', name: 'Indian Railway Finance' }
];

export const isValidSymbol = (symbol: string): boolean => {
    return VALID_STOCKS.some(s => s.symbol === symbol.toUpperCase());
};
