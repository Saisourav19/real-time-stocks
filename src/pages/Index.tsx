import { useState } from "react";
import { StockWatchlist } from "@/components/stock/StockWatchlist";
import { StockDetail } from "@/components/stock/StockDetail";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Search, Plus, TrendingUp, BarChart3, Sparkles, ArrowRight } from "lucide-react";
import { StockSearch } from "@/components/stock/StockSearch";
import { useToast } from "@/hooks/use-toast";
import { isValidSymbol } from "@/constants/stocks";

const POPULAR_SYMBOLS = [
  { symbol: 'AAPL', name: 'Apple' },
  { symbol: 'GOOGL', name: 'Google' },
  { symbol: 'MSFT', name: 'Microsoft' },
  { symbol: 'TSLA', name: 'Tesla' },
  { symbol: 'RELIANCE.NS', name: 'Reliance' },
  { symbol: 'TCS.NS', name: 'TCS' },
];

const Index = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const [watchedSymbols, setWatchedSymbols] = useState<string[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const { toast } = useToast();

  // Validate stock symbol format and existence
  const isValidStockSymbol = (symbol: string): boolean => {
    return isValidSymbol(symbol);
  };

  const handleAddSymbol = (symbol: string) => {
    const sym = symbol.trim().toUpperCase();

    if (!sym) {
      toast({
        title: "Error",
        description: "Please enter a stock symbol",
        variant: "destructive",
      });
      return;
    }

    // Validate stock symbol format and existence against database
    if (!isValidStockSymbol(sym)) {
      toast({
        title: "Invalid Stock",
        description: `"${sym}" is not found in our supported stock list. Please choose a real stock like AAPL, RELIANCE.NS, or TCS.NS.`,
        variant: "destructive",
      });
      return;
    }

    if (watchedSymbols.includes(sym)) {
      setSelectedSymbol(sym);
      toast({
        title: "Already watching",
        description: `${sym} is already in your watchlist`,
      });
      return;
    }

    setWatchedSymbols([...watchedSymbols, sym]);
    setSelectedSymbol(sym);
    setSearchQuery("");
    toast({
      title: "Stock Added",
      description: `${sym} has been added to your watchlist`,
    });

    toast({
      title: "Symbol added",
      description: `Now tracking ${sym}`,
    });
  };

  const handleRemoveSymbol = (symbol: string) => {
    setWatchedSymbols(watchedSymbols.filter((s) => s !== symbol));
    if (selectedSymbol === symbol) {
      setSelectedSymbol(null);
    }
  };

  const handleSelectSymbol = (symbol: string) => {
    setSelectedSymbol(symbol);
  };

  return (
    <div className="container mx-auto p-4 md:p-6">
      {/* Header Section */}
      <div className="mb-8">
        <div className="flex items-center gap-4 mb-6">
          <div className="h-14 w-14 rounded-2xl gradient-primary flex items-center justify-center glow">
            <BarChart3 className="h-7 w-7 text-white" />
          </div>
          <div>
            <h1 className="text-3xl md:text-4xl font-bold">Stock Watchlist & Analysis</h1>
            <p className="text-muted-foreground">Track stocks and analyze sentiment in real-time</p>
          </div>
        </div>

        {/* Search Card */}
        <Card className="hover-lift overflow-visible">
          <CardContent className="p-6">
            <StockSearch
              onSearch={handleAddSymbol}
              value={searchQuery}
              onChange={(val) => setSearchQuery(val)}
              placeholder="Enter stock symbol (e.g., AAPL, TCS.NS, RELIANCE.NS)"
            />

            {/* Popular Symbols */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">Popular:</span>
              {POPULAR_SYMBOLS.map((item) => (
                <Badge
                  key={item.symbol}
                  variant="outline"
                  className="cursor-pointer hover:bg-primary hover:text-primary-foreground transition-all duration-200"
                  onClick={() => handleAddSymbol(item.symbol)}
                >
                  {item.symbol}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Watchlist */}
        <div className="lg:col-span-1">
          <StockWatchlist
            symbols={watchedSymbols}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={handleSelectSymbol}
            onRemoveSymbol={handleRemoveSymbol}
          />
        </div>

        {/* Detail Panel */}
        <div className="lg:col-span-2">
          {selectedSymbol ? (
            <div className="animate-fade-in">
              <StockDetail symbol={selectedSymbol} />
            </div>
          ) : (
            <Card className="hover-lift h-full min-h-[500px]">
              <CardContent className="flex flex-col items-center justify-center h-full p-12 text-center">
                <div className="relative mb-6">
                  <div className="h-20 w-20 rounded-3xl bg-muted flex items-center justify-center">
                    <TrendingUp className="h-10 w-10 text-muted-foreground" />
                  </div>
                  <div className="absolute -bottom-2 -right-2 h-8 w-8 rounded-full gradient-primary flex items-center justify-center">
                    <Sparkles className="h-4 w-4 text-white" />
                  </div>
                </div>
                <h3 className="text-xl font-semibold mb-2">No Stock Selected</h3>
                <p className="text-muted-foreground mb-6 max-w-sm">
                  Add a stock to your watchlist or select one to view detailed sentiment analysis,
                  price data, and AI-powered predictions.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {POPULAR_SYMBOLS.slice(0, 3).map((item) => (
                    <Button
                      key={item.symbol}
                      variant="outline"
                      size="sm"
                      className="gap-2"
                      onClick={() => handleAddSymbol(item.symbol)}
                    >
                      {item.name}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};

export default Index;
