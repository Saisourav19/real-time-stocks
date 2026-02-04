import { useState, useEffect, useRef } from "react";
import { Search, Loader2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

interface StockSearchProps {
    onSearch: (symbol: string) => void;
    placeholder?: string;
    className?: string;
    loading?: boolean;
    value?: string;
    onChange?: (value: string) => void;
}

import { VALID_STOCKS, isValidSymbol, type StockSuggestion } from "@/constants/stocks";


export const StockSearch = ({ onSearch, placeholder, className, loading: externalLoading, value: externalValue, onChange }: StockSearchProps) => {
    const [query, setQuery] = useState(externalValue || "");
    const [suggestions, setSuggestions] = useState<StockSuggestion[]>([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [internalLoading, setInternalLoading] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    const isLoading = internalLoading || externalLoading;

    useEffect(() => {
        if (externalValue !== undefined) {
            setQuery(externalValue);
        }
    }, [externalValue]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setShowSuggestions(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    useEffect(() => {
        if (query.length < 1) {
            setSuggestions([]);
            return;
        }

        const fetchSuggestions = async () => {
            setInternalLoading(true);
            const upperQuery = query.toUpperCase();

            // Filter static suggestions with prioritization
            const staticMatches = VALID_STOCKS.filter(s => {
                const symbolMatch = s.symbol.startsWith(upperQuery);
                const nameStartsWithMatch = s.name.toUpperCase().startsWith(upperQuery);
                // Only allow 'includes' match for names if query is > 1 char
                const nameIncludesMatch = query.length > 1 && s.name.toUpperCase().includes(upperQuery);

                return symbolMatch || nameStartsWithMatch || nameIncludesMatch;
            }).sort((a, b) => {
                // Boost exact symbol matches and 'starts with' matches
                const aSymbolStarts = a.symbol.startsWith(upperQuery) ? 2 : 0;
                const bSymbolStarts = b.symbol.startsWith(upperQuery) ? 2 : 0;
                const aNameStarts = a.name.toUpperCase().startsWith(upperQuery) ? 1 : 0;
                const bNameStarts = b.name.toUpperCase().startsWith(upperQuery) ? 1 : 0;

                return (bSymbolStarts + bNameStarts) - (aSymbolStarts + aNameStarts);
            });

            try {
                // Use price_snapshots which is confirmed to exist and contains tracked symbols
                const { data: dbMatches, error } = await supabase
                    .from('price_snapshots')
                    .select('symbol, metadata')
                    .ilike('symbol', `${upperQuery}%`)
                    .limit(10);

                if (!error && dbMatches) {
                    // Combine and deduplicate, only keeping valid symbols
                    const combined = [...staticMatches];
                    dbMatches.forEach(dbm => {
                        if (isValidSymbol(dbm.symbol) && !combined.some(c => c.symbol === dbm.symbol)) {
                            combined.push({
                                symbol: dbm.symbol,
                                name: (dbm.metadata as any)?.name || dbm.symbol
                            });
                        }
                    });

                    // Re-sort the combined list
                    combined.sort((a, b) => {
                        const aSymbolStarts = a.symbol.startsWith(upperQuery) ? 2 : 0;
                        const bSymbolStarts = b.symbol.startsWith(upperQuery) ? 2 : 0;
                        const aNameStarts = a.name.toUpperCase().startsWith(upperQuery) ? 1 : 0;
                        const bNameStarts = b.name.toUpperCase().startsWith(upperQuery) ? 1 : 0;
                        return (bSymbolStarts + bNameStarts) - (aSymbolStarts + aNameStarts);
                    });

                    setSuggestions(combined.slice(0, 10));
                } else {
                    setSuggestions(staticMatches.slice(0, 10));
                }
            } catch (err) {
                setSuggestions(staticMatches.slice(0, 10));
            } finally {
                setInternalLoading(false);
            }
        };

        const timer = setTimeout(fetchSuggestions, 200);
        return () => clearTimeout(timer);
    }, [query]);

    const handleSelect = (symbol: string) => {
        setQuery(symbol);
        setShowSuggestions(false);
        onSearch(symbol);
    };

    return (
        <div className={cn("relative w-full", className)} ref={containerRef}>
            <div className="relative group flex gap-2">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground group-focus-within:text-primary transition-colors" />
                    <Input
                        value={query}
                        onChange={(e) => {
                            const val = e.target.value;
                            setQuery(val);
                            setShowSuggestions(true);
                            if (onChange) onChange(val);
                        }}
                        onFocus={() => setShowSuggestions(true)}
                        placeholder={placeholder || "Search stocks..."}
                        className="pl-10 h-12 text-lg glass-input border-muted-foreground/20 focus:border-primary/50 transition-all"
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                setShowSuggestions(false);
                                onSearch(query);
                            }
                        }}
                    />
                    {query && (
                        <button
                            onClick={() => {
                                setQuery("");
                                setSuggestions([]);
                            }}
                            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-muted transition-colors text-muted-foreground"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    )}
                </div>
                <Button
                    onClick={() => {
                        setShowSuggestions(false);
                        onSearch(query);
                    }}
                    className="h-12 px-6 gradient-primary text-white shadow-lg hover:shadow-primary/20 transition-all font-semibold"
                >
                    {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Search"}
                </Button>
            </div>

            {showSuggestions && (query.length > 0 || suggestions.length > 0) && (
                <Card className="absolute top-full left-0 right-0 mt-2 z-50 overflow-hidden glass-strong border-primary/20 shadow-2xl animate-in fade-in slide-in-from-top-2 duration-200">
                    <div className="max-h-[300px] overflow-y-auto py-2">
                        {suggestions.length > 0 ? (
                            suggestions.map((suggestion) => (
                                <button
                                    key={suggestion.symbol}
                                    className="w-full text-left px-4 py-3 hover:bg-primary/10 transition-colors flex items-center justify-between group"
                                    onClick={() => handleSelect(suggestion.symbol)}
                                >
                                    <div className="flex flex-col">
                                        <span className="font-bold text-foreground group-hover:text-primary transition-colors">
                                            {suggestion.symbol}
                                        </span>
                                        <span className="text-xs text-muted-foreground truncate max-w-[200px]">
                                            {suggestion.name}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <span className="text-[10px] bg-primary/20 text-primary px-1.5 py-0.5 rounded font-medium">
                                            Select
                                        </span>
                                    </div>
                                </button>
                            ))
                        ) : query.length > 0 ? (
                            <div className="px-4 py-3 text-sm text-muted-foreground">
                                No matching stocks found for "{query}"
                            </div>
                        ) : null}
                    </div>
                </Card>
            )}
        </div>
    );
};
